// supabase/functions/backfill-old-videos/index.ts
//
// ONE-OFF: give older submitted videos saved numbers.
//
// Some submitted videos dropped out of their account's latest-posts list
// before Lumio ever saved numbers for them, so they show no stats. For each
// such video this looks it up ONCE in PostPeer by its own ID (1 credit each)
// and saves the numbers in post_daily_stats. From then on the dashboards'
// fallback ("last saved numbers") shows them, at no further cost.
//
//   GET  ?dry=1   → lists the videos it would look up and the credit cost.
//                   Spends nothing.
//   POST          → looks them up and saves the numbers (at most MAX per run).
//
// Only a superadmin (signed-in token) or the service role may call it.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { fetchPostAnalytics } from '../_shared/postpeer.ts'

const MAX = 40   // safety cap on PostPeer credits per run

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}

// Same matching rules as the dashboards (postpeer-get-all-analytics).
function extractPostId(u: string | null) {
  if (!u) return ''
  const tiktokMatch = u.match(/\/(?:video|photo)\/(\d+)/)
  if (tiktokMatch) return tiktokMatch[1]
  const igMatch = u.match(/\/(p|reel)\/([A-Za-z0-9_-]+)/)
  if (igMatch) return igMatch[2]
  return ''
}

async function all(db: any, table: string, cols: string, filter?: (q: any) => any) {
  const out: any[] = []
  for (let from = 0; ; from += 1000) {
    let q = db.from(table).select(cols).range(from, from + 999)
    if (filter) q = filter(q)
    const { data, error } = await q
    if (error || !data || data.length === 0) break
    out.push(...data)
    if (data.length < 1000) break
  }
  return out
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  const SECRET = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!)['default']
  const URL_ = Deno.env.get('SUPABASE_URL')!
  const db = createClient(URL_, SECRET, { auth: { persistSession: false, autoRefreshToken: false } })

  // ── Who may run it: the service role, or a signed-in superadmin ──
  const bearer = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
  const serviceRole = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  let allowed = !!serviceRole && bearer === serviceRole
  if (!allowed && bearer) {
    const asCaller = createClient(URL_, SECRET, { global: { headers: { Authorization: `Bearer ${bearer}` } } })
    const { data: { user } } = await asCaller.auth.getUser()
    if (user) {
      const { data: me } = await db.from('profiles').select('role').eq('id', user.id).maybeSingle()
      allowed = me?.role === 'superadmin'
    }
  }
  if (!allowed) return json({ error: 'Only the superadmin can run this.' }, 403)

  const dry = new URL(req.url).searchParams.get('dry') === '1' || req.method === 'GET'

  // ── 1) Submitted videos by creators, with their video ID ──
  const mothers = new Map((await all(db, 'profiles', 'id, full_name', q => q.eq('role', 'mother'))).map((p: any) => [p.id, p.full_name]))
  const submitted = (await all(db, 'submitted_content', 'user_id, platform, video_url')).filter((s: any) => mothers.has(s.user_id))
  const resolved = new Map((await all(db, 'resolved_urls', 'raw_url, resolved_url')).map((r: any) => [r.raw_url, r.resolved_url]))

  // ── 2) What already has numbers: saved snapshots + each account's current list ──
  const saved = new Set((await all(db, 'post_daily_stats', 'post_id')).map((r: any) => r.post_id))
  const accounts = await all(db, 'social_accounts', 'user_id, platform, postpeer_account_id')
  const accountOf = new Map(accounts.map((a: any) => [`${a.user_id}|${a.platform}`, a.postpeer_account_id]))
  const live = new Set<string>()
  const latestKeys = accounts.filter((a: any) => a.postpeer_account_id).map((a: any) => `account:${a.postpeer_account_id}:latest`)
  for (let i = 0; i < latestKeys.length; i += 100) {
    const { data } = await db.from('analytics_cache').select('payload').in('cache_key', latestKeys.slice(i, i + 100))
    for (const row of data || []) for (const p of row.payload?.posts || []) live.add(extractPostId(p.platforms?.[0]?.platformPostUrl ?? null))
  }

  // ── 3) The ones with no numbers anywhere, whose creator has that platform connected ──
  const seen = new Set<string>()
  const targets: any[] = []
  const skipped = { unresolvedLink: 0, notConnected: 0 }
  for (const s of submitted) {
    const platform = String(s.platform || '').toLowerCase()
    const postId = extractPostId(resolved.get(s.video_url) || s.video_url)
    if (!postId) { skipped.unresolvedLink++; continue }
    if (saved.has(postId) || live.has(postId) || seen.has(postId)) continue
    seen.add(postId)
    const accountId = accountOf.get(`${s.user_id}|${platform}`)
    if (!accountId) { skipped.notConnected++; continue }
    // fullUrl: the resolved link (tiktok.com/@…/video/<id>) — the pages match
    // videos by the ID inside it, which a short vt.tiktok.com link doesn't have.
    targets.push({ userId: s.user_id, creator: mothers.get(s.user_id), platform, postId, accountId, url: s.video_url,
                   fullUrl: resolved.get(s.video_url) || s.video_url })
  }

  if (dry) {
    return json({
      dryRun: true,
      toLookUp: targets.length,
      creditsNeeded: Math.min(targets.length, MAX),
      cappedAt: MAX,
      skipped,
      videos: targets.map(t => ({ creator: t.creator, platform: t.platform, url: t.url })),
    })
  }

  // ── 4) Look each one up once and save its numbers ──
  const KEY = Deno.env.get('POSTPEER_API_KEY')!
  const today = new Date().toISOString().split('T')[0]
  const savedRows: any[] = []
  const failed: any[] = []
  for (const t of targets.slice(0, MAX)) {
    const r = await fetchPostAnalytics(t.accountId, t.platform, t.postId, KEY)
    if (!r.success) { failed.push({ creator: t.creator, url: t.url, reason: r.message }); continue }
    const p = r.post
    // An answer with no numbers at all means the video is deleted, private or
    // not on her account: don't save it (it would show as 0 views).
    const a = p.aggregated || {}
    if ([a.views, a.likes, a.comments, a.shares].every(v => v === null || v === undefined)) {
      failed.push({ creator: t.creator, url: t.url, reason: 'No numbers returned (deleted, private or not on her account)' })
      continue
    }
    savedRows.push({
      snapshot_date: today,
      platform: t.platform,
      post_id: t.postId,
      user_id: t.userId,
      account_id: t.accountId,
      url: p.platforms?.[0]?.platformPostUrl ?? t.fullUrl,
      views: p.aggregated?.views ?? null,
      likes: p.aggregated?.likes ?? null,
      comments: p.aggregated?.comments ?? null,
      shares: p.aggregated?.shares ?? null,
      published_at: p.publishedAt ?? null,
    })
  }
  if (savedRows.length) {
    const { error } = await db.from('post_daily_stats').upsert(savedRows, { onConflict: 'snapshot_date,platform,post_id' })
    if (error) return json({ error: 'Looked up, but saving failed: ' + error.message, looked: savedRows.length, failed }, 500)
  }
  console.log(`[backfill] saved ${savedRows.length}, failed ${failed.length}, remaining ${Math.max(0, targets.length - MAX)}`)
  return json({
    saved: savedRows.length,
    failed,
    remaining: Math.max(0, targets.length - MAX),
    videos: savedRows.map(r => ({ url: r.url, views: r.views, likes: r.likes })),
  })
})
