// supabase/functions/_shared/smPosts.ts
//
// Super Moms: find a mom's campaign post by its hashtag, so she doesn't have
// to paste the link. Used by daily-snapshot (nightly, every connected
// account) and sm-find-post (her "I've posted it, check now" button).
//
// A post counts when:
//  · her draft for that campaign is approved and she hasn't posted yet,
//  · the caption has the campaign hashtag as a whole word (any capitals),
//  · it went up after her draft was approved,
//  · it's on the platform the campaign asks for.
// The match is saved by sm_mark_posted_found (supabase/sm_hashtag_posts.sql).

import { hasTag, postKeyOf } from './hashtag.ts'

export interface WaitingPost {
  invitationId: string
  hashtag: string
  platform: string // 'instagram' | 'tiktok' | 'both'
  approvedAt: number // ms; posts before this don't count
}

/** Approved, not-yet-posted invitations, by mom. Pass userIds to look at only those moms. */
export async function waitingToPost(db: any, userIds?: string[]) {
  let q = db.from('sm_invitations')
    .select('id, user_id, campaign:sm_campaigns(hashtag, platform), drafts:sm_drafts(decision, reviewed_at)')
    .eq('status', 'approved')
  if (userIds) q = q.in('user_id', userIds)
  const { data, error } = await q
  if (error) throw new Error(error.message)
  const out = new Map<string, WaitingPost[]>()
  for (const r of data || []) {
    if (!r.campaign?.hashtag) continue
    const approved = (r.drafts || []).filter((d: any) => d.decision === 'approved' && d.reviewed_at)
      .map((d: any) => new Date(d.reviewed_at).getTime())
    const list = out.get(r.user_id) || []
    list.push({
      invitationId: r.id,
      hashtag: r.campaign.hashtag,
      platform: r.campaign.platform || 'instagram',
      // a few minutes' slack for clocks that don't quite agree
      approvedAt: (approved.length ? Math.max(...approved) : 0) - 10 * 60 * 1000,
    })
    out.set(r.user_id, list)
  }
  return out
}

/**
 * Looks through one account's posts for her waiting campaigns' hashtags and
 * marks each match as posted. Found campaigns are removed from `waiting`, so a
 * second account can't match the same campaign. Returns how many were found.
 */
export async function markFoundPosts(db: any, waiting: WaitingPost[], platform: string, posts: any[]) {
  let found = 0
  for (const w of [...waiting]) {
    if (w.platform !== 'both' && w.platform !== platform) continue
    const post = (posts || []).find((p: any) => {
      if (!hasTag(p?.content, w.hashtag)) return false
      const at = p?.publishedAt ? new Date(p.publishedAt).getTime() : NaN
      return at >= w.approvedAt && !!p?.platforms?.[0]?.platformPostUrl
    })
    if (!post) continue
    const url = post.platforms[0].platformPostUrl
    const { data, error } = await db.rpc('sm_mark_posted_found', {
      p_invitation: w.invitationId, p_url: url, p_post_id: postKeyOf(url) || null,
    })
    if (error) { console.log('[sm-post] save failed:', error.message); continue }
    if (data === true) {
      found++
      waiting.splice(waiting.indexOf(w), 1)
      console.log(`[sm-post] found ${w.hashtag} for invitation ${w.invitationId}`)
    }
  }
  return found
}
