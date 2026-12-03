// supabase/functions/_shared/hashtag.ts
//
// Hashtag submissions: a creator's video whose caption carries her brand's
// hashtag (brands.hashtag, e.g. #Aiwibiforyou) and was posted on/after
// brands.hashtag_since is added to submitted_content automatically
// (source 'hashtag'), so points, Content pages and Reports work as for links.
//
// Used by daily-snapshot (nightly, every account) and scan-my-videos
// ("Check my videos now", one creator). A video the creator already has —
// by its own ID, through a full link or a short vt.tiktok.com link — is never
// added again; a unique index on (user_id, post_key) backs this up.

const BROWSER_UA =
  'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36'

/** The video's own ID: TikTok number or Instagram code ('' if not a post link). */
export function postKeyOf(u: string | null | undefined) {
  if (!u) return ''
  const tt = String(u).match(/\/(?:video|photo)\/(\d+)/)
  if (tt) return tt[1]
  const ig = String(u).match(/\/(?:p|reels?|tv)\/([A-Za-z0-9_-]+)/)
  if (ig) return ig[1]
  return ''
}

/** Same rule as the link form: no query/hash, lower case, no trailing slash. */
function normalizeUrl(u: string) {
  try {
    const x = new URL(u.trim())
    x.search = ''; x.hash = ''
    return (x.origin + x.pathname).toLowerCase().replace(/\/+$/, '')
  } catch {
    return u.trim().toLowerCase().replace(/\/+$/, '')
  }
}

/** Whole hashtag, any capitalisation: #Aiwibiforyou yes, #Aiwibiforyou2 no. */
export function hasTag(caption: string | null | undefined, tag: string) {
  if (!caption || !tag) return false
  const t = tag.replace(/^#/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`#${t}(?![A-Za-z0-9_])`, 'i').test(caption)
}

/** userId → { tag, since } for creators whose brand has a hashtag set. */
export async function brandTagsByUser(db: any, userIds: string[]) {
  const out = new Map<string, { tag: string; since: string | null }>()
  if (!userIds.length) return out
  const { data: brands } = await db.from('brands').select('key, hashtag, hashtag_since')
  const byBrand = new Map((brands || []).filter((b: any) => b.hashtag).map((b: any) => [b.key, b]))
  for (let i = 0; i < userIds.length; i += 200) {
    const { data: profs } = await db.from('profiles').select('id, brand').in('id', userIds.slice(i, i + 200))
    for (const p of profs || []) {
      const b: any = byBrand.get(p.brand)
      if (b) out.set(p.id, { tag: b.hashtag, since: b.hashtag_since })
    }
  }
  return out
}

// Short link → full link: saved resolutions first, then follow the redirect
// (and save it), same as the analytics functions.
async function resolveShort(db: any, u: string) {
  const { data: hit } = await db.from('resolved_urls').select('resolved_url').eq('raw_url', u).maybeSingle()
  if (hit?.resolved_url && postKeyOf(hit.resolved_url)) return hit.resolved_url
  try {
    const res = await fetch(u, { method: 'GET', redirect: 'follow', headers: { 'User-Agent': BROWSER_UA }, signal: AbortSignal.timeout(8000) })
    await res.body?.cancel()
    const finalUrl = res.url || u
    if (postKeyOf(finalUrl)) {
      await db.from('resolved_urls').upsert({ raw_url: u, resolved_url: finalUrl, resolved_at: new Date().toISOString() }, { onConflict: 'raw_url' })
      return finalUrl
    }
  } catch (_) { /* unresolved: treated as a different video */ }
  return u
}

/** Video IDs the creator already has (links of any kind + earlier hashtag finds). */
export async function existingKeys(db: any, userId: string) {
  const keys = new Set<string>()
  const { data: rows } = await db.from('submitted_content').select('video_url, post_key').eq('user_id', userId)
  for (const r of rows || []) {
    if (r.post_key) { keys.add(r.post_key); continue }
    let k = postKeyOf(r.video_url)
    if (!k && r.video_url) k = postKeyOf(await resolveShort(db, r.video_url))
    if (k) keys.add(k)
  }
  return keys
}

/**
 * Adds the account's tagged videos as submissions. `keys` is the creator's
 * existingKeys() set (shared between her accounts, updated here).
 * Returns how many videos were added.
 */
export async function addTaggedVideos(
  db: any, userId: string, platform: string, posts: any[],
  brand: { tag: string; since: string | null }, keys: Set<string>,
) {
  const since = brand.since ? new Date(brand.since).getTime() : 0
  let added = 0
  for (const post of posts || []) {
    if (!hasTag(post?.content, brand.tag)) continue
    const posted = post?.publishedAt ? new Date(post.publishedAt).getTime() : NaN
    if (since && !(posted >= since)) continue
    const url = post?.platforms?.[0]?.platformPostUrl
    const key = postKeyOf(url)
    if (!key || keys.has(key)) continue
    keys.add(key)
    const { error } = await db.from('submitted_content').insert({
      user_id: userId,
      platform,
      video_url: url,
      video_url_normalized: normalizeUrl(url),
      status: 'pending',
      caption: post.content ?? null,
      thumbnail_url: post.thumbnailUrl ?? null,
      submitted_at: post.publishedAt ?? new Date().toISOString(),
      campaign_id: null,
      source: 'hashtag',
      post_key: key,
    })
    if (error) {
      // 23505 = already there (e.g. two scans at once) — fine, not counted
      if (error.code !== '23505') console.log('[hashtag] add failed:', error.message)
      continue
    }
    added++
  }
  return added
}
