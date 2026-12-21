// supabase/functions/daily-snapshot/index.ts
//
// Runs once a day (Supabase Cron, 00:10 UTC). For every connected account it
// gets the day's PostPeer numbers through the SAME shared daily cache the
// dashboards use (analytics_cache, account:<id>:<date>) — so the dashboards
// reuse this fetch instead of paying again — and saves one row per video in
// post_daily_stats.
//
// It also turns any earlier daily cache copies into snapshots (backfill), so
// history starts from the first day the cache was saving, not from today.
//
// Only the schedule may call it: it requires the x-cron-secret header to match
// the SNAPSHOT_CRON_SECRET function secret.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { fetchAccountPosts, extraMetrics, listIntegrations, healthFields } from '../_shared/postpeer.ts'
import { brandTagsByUser, existingKeys, addTaggedVideos } from '../_shared/hashtag.ts'
import { waitingToPost, markFoundPosts } from '../_shared/smPosts.ts'

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function chunk<T>(arr: T[], n: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n))
  return out
}

async function pMap<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length)
  let cursor = 0
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (cursor < items.length) {
        const i = cursor++
        out[i] = await fn(items[i], i)
      }
    })
  )
  return out
}

// Same rule as the analytics functions.
function extractPostId(u: string | null) {
  if (!u) return ''
  const tiktokMatch = u.match(/\/(?:video|photo)\/(\d+)/)
  if (tiktokMatch) return tiktokMatch[1]
  const igMatch = u.match(/\/(p|reel)\/([A-Za-z0-9_-]+)/)
  if (igMatch) return igMatch[2]
  return u.split('?')[0].replace(/\/$/, '').toLowerCase()
}

// ── Per-account daily cache — identical to postpeer-get-(all-)analytics ──
async function getAccountAnalytics(db: any, account: any, today: string, POSTPEER_KEY: string) {
  const id = account.postpeer_account_id
  const KEY = `account:${id}:${today}`

  const { data: cached, error: readError } = await db
    .from('analytics_cache').select('payload').eq('cache_key', KEY).maybeSingle()
  if (readError) console.log(`[snapshot] cache READ failed for ${KEY}:`, readError.message)
  if (cached?.payload && cached.payload.__pending !== true) {
    console.log(`[token-audit] CACHE HIT — no PostPeer call for account ${id}`)
    return cached.payload
  }

  const { error: claimError } = await db.from('analytics_cache')
    .insert({ cache_key: KEY, payload: { __pending: true }, fetched_at: new Date().toISOString() })
  if (claimError) {
    for (let i = 0; i < 10; i++) {
      await new Promise(r => setTimeout(r, 300))
      const { data: retry } = await db.from('analytics_cache').select('payload').eq('cache_key', KEY).maybeSingle()
      if (retry?.payload && retry.payload.__pending !== true) return retry.payload
    }
    console.log(`[token-audit] Gave up waiting on concurrent fetch — account ${id}`)
  } else {
    console.log(`[token-audit] CACHE MISS — calling PostPeer for account ${id} (${account.platform})`)
  }

  // Sync the account's recent posts in PostPeer, then list them.
  const data: any = await fetchAccountPosts(id, account.platform, POSTPEER_KEY)

  if (data?.success) {
    const now = new Date().toISOString()
    const { error: saveError } = await db.from('analytics_cache').upsert([
      { cache_key: KEY, payload: data, fetched_at: now },
      { cache_key: `account:${id}:latest`, payload: data, fetched_at: now },
    ], { onConflict: 'cache_key' })
    if (saveError) console.log(`[token-audit] cache SAVE failed for ${KEY}:`, saveError.message)
    return data
  }

  // Failed (credits out, timeout…): release the claim. No snapshot is written
  // for a day without real numbers — gaps are better than wrong numbers.
  await db.from('analytics_cache').delete().eq('cache_key', KEY).eq('payload->>__pending', 'true')
  console.log(`[snapshot] PostPeer failed for ${id} (${account.platform}):`, JSON.stringify(data).slice(0, 300))
  return null
}

// One PostPeer payload → snapshot rows for a given day.
function rowsFrom(payload: any, account: any, day: string) {
  if (!payload?.success || !Array.isArray(payload.posts)) return []
  const rows: any[] = []
  for (const post of payload.posts) {
    const url = post.platforms?.[0]?.platformPostUrl ?? null
    const postId = extractPostId(url)
    if (!postId) continue
    const x = extraMetrics(post)
    rows.push({
      snapshot_date: day,
      platform: account.platform,
      post_id: postId,
      user_id: account.user_id,
      account_id: account.postpeer_account_id,
      url,
      views: post.aggregated?.views ?? null,
      likes: post.aggregated?.likes ?? null,
      comments: post.aggregated?.comments ?? null,
      shares: post.aggregated?.shares ?? null,
      reach: x.reach, saves: x.saves, avg_watch_time: x.avgWatchTime, skip_rate: x.skipRate,
      published_at: post.publishedAt ?? null,
    })
  }
  return rows
}

// Super Moms draft videos are kept only until review (supabase/sm_draft_videos.sql).
// The pages delete them right away; this nightly sweep catches anything missed:
// approved drafts, older versions, cancelled invitations, and uploads that never
// became a draft (older than a day). Never throws, so it can't stop the snapshot.
async function sweepDraftVideos(db: any) {
  try {
    const { data: rows, error } = await db.from('sm_drafts')
      .select('id, invitation_id, version, video_path, decision, invitation:sm_invitations(status)')
      .not('video_path', 'is', null)
    if (error) { console.log('[snapshot] draft sweep read failed:', error.message); return 0 }
    const invIds = [...new Set((rows || []).map((r: any) => r.invitation_id))]
    const latest = new Map<string, number>()
    if (invIds.length) {
      const { data: all } = await db.from('sm_drafts').select('invitation_id, version').in('invitation_id', invIds)
      for (const d of all || []) latest.set(d.invitation_id, Math.max(latest.get(d.invitation_id) || 0, d.version))
    }
    const done = (rows || []).filter((r: any) =>
      r.decision === 'approved' || r.version < (latest.get(r.invitation_id) || 0) || r.invitation?.status === 'cancelled')
    const kept = new Set((rows || []).map((r: any) => r.video_path))

    // Files in the folder that no draft points to (the upload finished but sending failed)
    const orphans: string[] = []
    const dayAgo = Date.now() - 864e5
    const bucket = db.storage.from('sm-drafts')
    const { data: users } = await bucket.list('', { limit: 1000 })
    for (const u of users || []) {
      const { data: invs } = await bucket.list(u.name, { limit: 1000 })
      for (const inv of invs || []) {
        const { data: files } = await bucket.list(`${u.name}/${inv.name}`, { limit: 1000 })
        for (const f of files || []) {
          const path = `${u.name}/${inv.name}/${f.name}`
          if (!kept.has(path) && f.created_at && new Date(f.created_at).getTime() < dayAgo) orphans.push(path)
        }
      }
    }

    const paths = [...done.map((r: any) => r.video_path), ...orphans]
    if (!paths.length) return 0
    const { error: rmError } = await bucket.remove(paths)
    if (rmError) { console.log('[snapshot] draft sweep delete failed:', rmError.message); return 0 }
    if (done.length) {
      await db.from('sm_drafts').update({ video_path: null, video_removed_at: new Date().toISOString() })
        .in('id', done.map((r: any) => r.id))
    }
    return paths.length
  } catch (e) {
    console.log('[snapshot] draft sweep failed:', (e as Error).message)
    return 0
  }
}

Deno.serve(async (req) => {
  const expected = Deno.env.get('SNAPSHOT_CRON_SECRET')
  if (!expected || req.headers.get('x-cron-secret') !== expected) {
    return json({ error: 'Unauthorized' }, 401)
  }

  const t0 = Date.now()
  const SECRET = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!)['default']
  const db = createClient(Deno.env.get('SUPABASE_URL')!, SECRET, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const POSTPEER_KEY = Deno.env.get('POSTPEER_API_KEY')!
  const today = new Date().toISOString().split('T')[0]
  // First, because it is quick: delete reviewed Super Moms draft videos.
  const draftVideosDeleted = await sweepDraftVideos(db)

  const { data: accounts, error: accountsError } = await db
    .from('social_accounts').select('user_id, platform, postpeer_account_id')
  if (accountsError) return json({ error: accountsError.message }, 500)
  const list = (accounts || []).filter((a: any) => a.postpeer_account_id)
  const byAccountId = new Map(list.map((a: any) => [String(a.postpeer_account_id), a]))

  // 0) Connection health (no credits), for every account — not just active
  //    creators. One call lists every account; any account not in that answer
  //    is asked for through its creator's own PostPeer profile instead.
  const seen = new Set<string>()
  const saveHealth = async (i: any) => {
    const id = String(i?.id ?? '')
    if (!byAccountId.has(id) || seen.has(id)) return
    seen.add(id)
    const { error } = await db.from('social_accounts').update(healthFields(i)).eq('postpeer_account_id', id)
    if (error) console.log('[health] save failed:', error.message)
  }
  for (const i of (await listIntegrations(POSTPEER_KEY)) || []) await saveHealth(i)
  const unseenUsers = [...new Set(list.filter((a: any) => !seen.has(String(a.postpeer_account_id))).map((a: any) => a.user_id))]
  if (unseenUsers.length) {
    const { data: profs } = await db.from('profiles').select('postpeer_profile_id').in('id', unseenUsers)
    await pMap((profs || []).filter((p: any) => p.postpeer_profile_id), 6, async (p: any) => {
      for (const i of (await listIntegrations(POSTPEER_KEY, p.postpeer_profile_id)) || []) await saveHealth(i)
    })
  }
  console.log(`[health] ${seen.size} of ${list.length} accounts checked`)

  // Every connected account is refreshed (not only recently active creators):
  // hashtag submissions need each account's latest videos every night.
  const toFetch = list
  console.log(`[snapshot] refreshing ${toFetch.length} accounts`)

  // 1) Today: one (shared, cached) fetch per active account → snapshot rows.
  let todayRows = 0, failed = 0
  const payloads = await pMap(toFetch, 3, (a: any) => getAccountAnalytics(db, a, today, POSTPEER_KEY))
  const rows: any[] = []
  toFetch.forEach((a: any, i: number) => {
    if (!payloads[i]) { failed++; return }
    rows.push(...rowsFrom(payloads[i], a, today))
  })
  // The same post can arrive from two accounts (one person, two Lumio logins on the same
  // Instagram/TikTok). A batch with a post twice is refused whole, so keep one copy.
  const unique = [...new Map(rows.map((r: any) => [`${r.platform}:${r.post_id}`, r])).values()]
  for (const part of chunk(unique, 500)) {
    const { error } = await db.from('post_daily_stats')
      .upsert(part, { onConflict: 'snapshot_date,platform,post_id' })
    if (error) console.log('[snapshot] save failed:', error.message)
    else todayRows += part.length
  }

  // Hashtag submissions: videos carrying the creator's brand hashtag become
  // submissions automatically (same 100 points as a link, never twice).
  let hashtagAdded = 0
  const tags = await brandTagsByUser(db, [...new Set(toFetch.map((a: any) => a.user_id))])
  const keysByUser = new Map<string, Set<string>>()
  for (let i = 0; i < toFetch.length; i++) {
    const a: any = toFetch[i], brand = tags.get(a.user_id)
    if (!brand || !payloads[i]?.posts?.length) continue
    if (!keysByUser.has(a.user_id)) keysByUser.set(a.user_id, await existingKeys(db, a.user_id))
    hashtagAdded += await addTaggedVideos(db, a.user_id, a.platform, payloads[i].posts, brand, keysByUser.get(a.user_id)!)
  }
  console.log(`[hashtag] ${hashtagAdded} tagged videos added`)

  // Super Moms: approved drafts posted with the campaign hashtag count as posted,
  // without the mom pasting the link (supabase/sm_hashtag_posts.sql).
  let campaignPostsFound = 0
  try {
    const waiting = await waitingToPost(db)
    for (let i = 0; i < toFetch.length; i++) {
      const a: any = toFetch[i], list = waiting.get(a.user_id)
      if (!list?.length || !payloads[i]?.posts?.length) continue
      campaignPostsFound += await markFoundPosts(db, list, a.platform, payloads[i].posts)
    }
  } catch (e) {
    console.log('[sm-post] nightly check failed:', (e as Error).message)
  }
  console.log(`[sm-post] ${campaignPostsFound} campaign posts found by hashtag`)

  // 2) Backfill: earlier daily cache copies (account:<id>:<YYYY-MM-DD>) that
  //    aren't snapshots yet. Never overwrites an existing day.
  let backfilled = 0
  // Only the last 3 days: reading every saved day ran past the time limit, so
  // this step never finished. (Older gaps: supabase/fill_missed_days.sql.)
  const since = new Date(Date.now() - 3 * 864e5).toISOString()
  const { data: cachedDays } = await db.from('analytics_cache')
    .select('cache_key, payload')
    .like('cache_key', 'account:%:____-__-__') // dated copies only (not :latest)
    .gte('fetched_at', since)
  for (const row of cachedDays || []) {
    const m = String(row.cache_key).match(/^account:(.+):(\d{4}-\d{2}-\d{2})$/)
    if (!m || m[2] === today) continue
    const account = byAccountId.get(m[1])
    if (!account) continue
    const back = rowsFrom(row.payload, account, m[2])
    for (const part of chunk(back, 500)) {
      const { error } = await db.from('post_daily_stats')
        .upsert(part, { onConflict: 'snapshot_date,platform,post_id', ignoreDuplicates: true })
      if (error) console.log('[snapshot] backfill save failed:', error.message)
      else backfilled += part.length
    }
  }

  const summary = { day: today, accounts: list.length, healthChecked: seen.size, hashtagVideosAdded: hashtagAdded, failedAccounts: failed, todayRows, backfilledRows: backfilled, draftVideosDeleted, campaignPostsFound, ms: Date.now() - t0 }
  console.log('[snapshot] done', JSON.stringify(summary))
  return json(summary)
})
