// supabase/functions/scan-my-videos/index.ts
//
// "Check my videos now" on the creator's dashboard / Content page: refreshes
// only her own connected accounts from PostPeer (≈1 credit each) and adds any
// video carrying her brand's hashtag as a submission (see _shared/hashtag.ts).
//
// Limited to once an hour per creator (timestamp kept in analytics_cache as
// scan:<userId>); a second press within the hour costs nothing and says when
// she can try again.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { fetchAccountPosts } from '../_shared/postpeer.ts'
import { brandTagsByUser, existingKeys, addTaggedVideos } from '../_shared/hashtag.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const WAIT_MS = 60 * 60 * 1000 // once an hour

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  const authHeader = req.headers.get('Authorization') ?? ''
  const SECRET = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!)['default']
  const asUser = createClient(Deno.env.get('SUPABASE_URL')!, SECRET, { global: { headers: { Authorization: authHeader } } })
  const db = createClient(Deno.env.get('SUPABASE_URL')!, SECRET, { auth: { persistSession: false, autoRefreshToken: false } })

  const { data: { user } } = await asUser.auth.getUser()
  if (!user) return json({ error: 'Unauthorized' }, 401)

  // Her brand must have a hashtag
  const brand = (await brandTagsByUser(db, [user.id])).get(user.id)
  if (!brand) return json({ found: 0, message: 'Your brand has no hashtag set yet.' })

  // Once an hour
  const SCAN_KEY = `scan:${user.id}`
  const { data: last } = await db.from('analytics_cache').select('payload').eq('cache_key', SCAN_KEY).maybeSingle()
  const lastAt = last?.payload?.at ? new Date(last.payload.at).getTime() : 0
  if (lastAt && Date.now() - lastAt < WAIT_MS) {
    return json({ found: 0, limited: true, checkedAt: new Date(lastAt).toISOString(), nextAt: new Date(lastAt + WAIT_MS).toISOString() })
  }
  const nowIso = new Date().toISOString()
  await db.from('analytics_cache').upsert({ cache_key: SCAN_KEY, payload: { at: nowIso }, fetched_at: nowIso }, { onConflict: 'cache_key' })

  const { data: accounts } = await db.from('social_accounts').select('platform, postpeer_account_id').eq('user_id', user.id)
  const list = (accounts || []).filter((a: any) => a.postpeer_account_id)
  if (!list.length) return json({ found: 0, checkedAt: nowIso, message: 'Connect TikTok or Instagram first.' })

  const KEY = Deno.env.get('POSTPEER_API_KEY')!
  const today = nowIso.slice(0, 10)
  const keys = await existingKeys(db, user.id)
  let found = 0, failed = 0
  for (const a of list) {
    const data: any = await fetchAccountPosts(a.postpeer_account_id, a.platform, KEY)
    if (!data?.success) { failed++; console.log('[scan] PostPeer failed:', a.platform, JSON.stringify(data).slice(0, 200)); continue }
    // keep the shared caches fresh so her dashboard shows the new video's numbers
    await db.from('analytics_cache').upsert([
      { cache_key: `account:${a.postpeer_account_id}:${today}`, payload: data, fetched_at: nowIso },
      { cache_key: `account:${a.postpeer_account_id}:latest`, payload: data, fetched_at: nowIso },
    ], { onConflict: 'cache_key' })
    found += await addTaggedVideos(db, user.id, a.platform, data.posts || [], brand, keys)
  }
  // her own dashboard result for today is rebuilt on next load
  await db.from('analytics_cache').delete().eq('cache_key', `user:${user.id}:${today}`)
  // new videos: admins' Creators page for today is rebuilt on next load (account data is cached, so no extra credits)
  if (found > 0) await db.from('analytics_cache').delete().like('cache_key', `admin:all:%:${today}`)
  // nothing could be checked (PostPeer down / credits out): let her retry
  if (failed === list.length) {
    await db.from('analytics_cache').delete().eq('cache_key', SCAN_KEY)
    return json({ found: 0, failed, error: 'We could not reach TikTok/Instagram just now. Please try again later.' })
  }

  console.log(`[scan] ${user.id}: ${found} added, ${failed} of ${list.length} accounts failed`)
  return json({ found, failed, checkedAt: nowIso, nextAt: new Date(Date.now() + WAIT_MS).toISOString() })
})
