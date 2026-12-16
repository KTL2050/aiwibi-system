// supabase/functions/_shared/postpeer.ts
//
// PostPeer (since mid-November 2026): an account's post list needs two steps —
// sync its recent posts into PostPeer, then list analytics for the account.
// The old one-step call (`source=platform` without a postId) is now refused:
// "source=platform is supported only with postId. Sync external posts, then
// list analytics by accountId."
//
// The list keeps the same shape as before (posts[].platforms[0].platformPostUrl,
// posts[].publishedAt, posts[].aggregated.views …), so callers don't change.

const API = 'https://api.postpeer.dev/v1'

async function call(url: string, init: RequestInit) {
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(30000) })
    return await res.json()
  } catch (e) {
    return { success: false, message: String(e) }
  }
}

/** Sync the account's recent posts into PostPeer, then list them with live metrics. */
export async function fetchAccountPosts(accountId: string, platform: string, key: string) {
  const headers = { 'x-access-key': key, 'Content-Type': 'application/json' }

  // 1) Sync recent posts (PostPeer pulls up to 50 and stores them; existing ones update).
  const syncOnce = () => call(`${API}/posts/sync-external`, {
    method: 'POST', headers, body: JSON.stringify({ accountId }),
  })
  let sync = await syncOnce()
  // rate limited ("retry in 26 seconds"): wait as told, then try once more
  const wait = Number(String(sync?.message ?? '').match(/retry in (\d+) second/i)?.[1])
  if (!sync?.success && wait) {
    await new Promise(r => setTimeout(r, Math.min(wait, 60) * 1000 + 500))
    sync = await syncOnce()
  }
  if (!sync?.success) return { success: false, step: 'sync', message: sync?.message ?? null }

  // 2) List the account's stored posts with live metrics: last 12 months, up to 100.
  //    Synced posts stay stored, so this list grows past 50 over time.
  const from = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10)
  const list = await call(
    `${API}/analytics/?accountId=${encodeURIComponent(accountId)}&platform=${encodeURIComponent(platform)}&limit=100&fromDate=${from}`,
    { headers },
  )
  if (!list?.success) return { success: false, step: 'list', message: list?.message ?? null }
  return list
}

/**
 * Live analytics for ONE post by its platform post ID (1 credit). This is the
 * one case where `source=platform` is still allowed: with a postId + accountId.
 * Returns { success, post } where post has the same fields as a list item.
 */
export async function fetchPostAnalytics(accountId: string, platform: string, postId: string, key: string) {
  const q = `postId=${encodeURIComponent(postId)}&source=platform&accountId=${encodeURIComponent(accountId)}&platform=${encodeURIComponent(platform)}`
  const res = await call(`${API}/analytics/?${q}`, { headers: { 'x-access-key': key } })
  if (!res?.success || !res.post) return { success: false, message: res?.message ?? null, post: null }
  return { success: true, post: res.post }
}

/** Find one post among the account's recent posts by its URL (one call, no list). */
export async function findAccountPost(accountId: string, url: string, key: string) {
  const res = await call(`${API}/posts/sync-external`, {
    method: 'POST',
    headers: { 'x-access-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ accountId, url }),
  })
  if (!res?.success) return { success: false, message: res?.message ?? null, post: null }
  return { success: true, post: res.post ?? null }
}

/** Has this creator submitted a video in the last `days` days? */
export async function isActiveCreator(db: any, userId: string, days = 60): Promise<boolean> {
  const since = new Date(Date.now() - days * 864e5).toISOString()
  const { count } = await db
    .from('submitted_content')
    .select('user_id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('submitted_at', since)
  return (count ?? 0) > 0
}

/**
 * Creators who submitted a video in the last `days` days. Only their accounts
 * are refreshed from PostPeer, to stay within the monthly credits; everyone
 * else keeps their last saved numbers.
 */
export async function activeCreatorIds(db: any, days = 60): Promise<Set<string>> {
  const since = new Date(Date.now() - days * 864e5).toISOString()
  const ids = new Set<string>()
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from('submitted_content')
      .select('user_id')
      .gte('submitted_at', since)
      .range(from, from + 999)
    if (error || !data || data.length === 0) break
    data.forEach((r: any) => ids.add(r.user_id))
    if (data.length < 1000) break
  }
  return ids
}

/** Connected accounts PostPeer holds (free call), optionally for one profile.
 *  Each has id, platform, authStatus ('active' | 'reconnect_required'),
 *  authFailureReason and insightsReadable (true | false | null). */
export async function listIntegrations(key: string, profileId?: string) {
  const q = profileId ? `?profileId=${encodeURIComponent(profileId)}` : ''
  const data: any = await call(`${API}/connect/integrations${q}`, { headers: { 'x-access-key': key } })
  return Array.isArray(data?.integrations) ? data.integrations : null
}

/** PostPeer integration → the health columns on social_accounts. */
export function healthFields(i: any) {
  // Her @username and profile photo, when PostPeer sends them (free, same call).
  // Never blanks a saved value: missing fields are simply left out.
  const name = i?.displayName ?? i?.username ?? null
  const photo = i?.imageUrl ?? i?.avatarUrl ?? null
  return {
    auth_status: i?.authStatus ?? 'active',
    insights_readable: i?.insightsReadable ?? null,
    status_reason: i?.authFailureReason ?? null,
    status_checked_at: new Date().toISOString(),
    ...(name ? { display_name: String(name).slice(0, 120) } : {}),
    ...(photo && /^https:\/\//.test(String(photo)) ? { avatar_url: String(photo) } : {}),
  }
}

/** Extra numbers PostPeer sends for Instagram (TikTok leaves them empty):
 *  reach, saves, average watch time (seconds) and skip rate (percent). */
export function extraMetrics(post: any) {
  const a = post?.aggregated || {}, m = post?.platforms?.[0]?.metrics || {}
  return {
    reach: a.reach ?? m.reach ?? null,
    saves: a.saves ?? m.saves ?? null,
    avgWatchTime: m.avgWatchTime ?? null,
    skipRate: m.skipRate ?? null,
  }
}
