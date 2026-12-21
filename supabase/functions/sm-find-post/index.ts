// supabase/functions/sm-find-post/index.ts
//
// Super Moms "I've posted it, check now": refreshes only this mom's connected
// accounts from PostPeer (≈1 credit each) and, if a video carries the hashtag
// of a campaign whose draft is approved, marks it posted (see _shared/smPosts.ts).
// The nightly job does the same for everyone; this just saves her the wait.
//
// Limited to once every 15 minutes per mom (timestamp in analytics_cache as
// smpost:<userId>); pressing again sooner costs nothing and says when to retry.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { fetchAccountPosts } from '../_shared/postpeer.ts'
import { waitingToPost, markFoundPosts } from '../_shared/smPosts.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const WAIT_MS = 15 * 60 * 1000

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

  const waiting = (await waitingToPost(db, [user.id])).get(user.id) || []
  if (!waiting.length) return json({ found: 0, message: 'You have no approved video waiting to be posted.' })

  // Once every 15 minutes
  const KEY_NAME = `smpost:${user.id}`
  const { data: last } = await db.from('analytics_cache').select('payload').eq('cache_key', KEY_NAME).maybeSingle()
  const lastAt = last?.payload?.at ? new Date(last.payload.at).getTime() : 0
  if (lastAt && Date.now() - lastAt < WAIT_MS) {
    return json({ found: 0, limited: true, nextAt: new Date(lastAt + WAIT_MS).toISOString() })
  }
  const nowIso = new Date().toISOString()
  await db.from('analytics_cache').upsert({ cache_key: KEY_NAME, payload: { at: nowIso }, fetched_at: nowIso }, { onConflict: 'cache_key' })

  const { data: accounts } = await db.from('social_accounts').select('platform, postpeer_account_id').eq('user_id', user.id)
  const list = (accounts || []).filter((a: any) => a.postpeer_account_id)
  if (!list.length) return json({ found: 0, message: 'Connect your Instagram or TikTok to Lumio first, or paste the link to your post.' })

  const PP_KEY = Deno.env.get('POSTPEER_API_KEY')!
  const today = nowIso.slice(0, 10)
  let found = 0, failed = 0
  for (const a of list) {
    const data: any = await fetchAccountPosts(a.postpeer_account_id, a.platform, PP_KEY)
    if (!data?.success) { failed++; console.log('[sm-find-post] PostPeer failed:', a.platform, JSON.stringify(data).slice(0, 200)); continue }
    // keep the shared caches fresh, as "Check my videos now" does
    await db.from('analytics_cache').upsert([
      { cache_key: `account:${a.postpeer_account_id}:${today}`, payload: data, fetched_at: nowIso },
      { cache_key: `account:${a.postpeer_account_id}:latest`, payload: data, fetched_at: nowIso },
    ], { onConflict: 'cache_key' })
    found += await markFoundPosts(db, waiting, a.platform, data.posts || [])
  }

  // nothing could be checked (PostPeer down / credits out): let her try again straight away
  if (failed === list.length) {
    await db.from('analytics_cache').delete().eq('cache_key', KEY_NAME)
    return json({ found: 0, failed, error: 'We could not reach Instagram/TikTok just now. Please try again later, or paste the link to your post.' })
  }

  console.log(`[sm-find-post] ${user.id}: ${found} found, ${failed} of ${list.length} accounts failed`)
  return json({ found, failed, nextAt: new Date(Date.now() + WAIT_MS).toISOString() })
})
