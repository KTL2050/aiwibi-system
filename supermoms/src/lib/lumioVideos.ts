import { getSupabase } from './supabase';

// "Lumio videos": the only videos the admin counts. A video is a Lumio video
// when the mom submitted its link on Lumio, or Lumio found it by the brand
// hashtag (both are rows in submitted_content). Her other, personal videos
// are tracked by the nightly check but left out everywhere in the admin.

/** The id a link points at: TikTok's video number or Instagram's post code. */
export function postKey(url: string | null | undefined): string | null {
  const u = String(url ?? '');
  return u.match(/tiktok\.com\/.*\/(?:video|photo)\/(\d+)/i)?.[1] ?? u.match(/instagram\.com\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i)?.[1] ?? null;
}

/** Newest numbers Lumio has for a video (see supabase/admin_dashboard.sql). */
export interface StatRow {
  post_id: string; user_id: string; platform: string; url: string | null;
  views: number; likes: number; comments: number; shares: number; published_at: string | null;
}

/** Every video's latest numbers as of `day` (YYYY-MM-DD), all time, optionally for one mom. */
export async function statsAsOf(day: string, userId?: string): Promise<StatRow[]> {
  const sb = getSupabase();
  const out: StatRow[] = [];
  for (let from = 0; ; from += 1000) {
    let q = sb.rpc('post_stats_as_of', { p_day: day });
    if (userId) q = q.eq('user_id', userId);
    const { data, error } = await q.range(from, from + 999);
    if (error) throw error;
    out.push(...((data ?? []) as StatRow[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** Latest numbers as of `day` for the given videos only (fast: supabase/lumio_stats_fast.sql). */
export async function lumioStatsAsOf(day: string, ids: string[]): Promise<StatRow[]> {
  const sb = getSupabase();
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += 400) chunks.push(ids.slice(i, i + 400));
  const parts = await Promise.all(chunks.map(async (c) => {
    const { data, error } = await sb.rpc('lumio_stats_as_of', { p_ids: c, p_day: day });
    if (error) throw error;
    return (data ?? []) as StatRow[];
  }));
  return parts.flat();
}

/** Post ids of Lumio videos (submitted links and hashtag videos), optionally for one mom. */
export async function lumioPostIds(userId?: string): Promise<Set<string>> {
  const sb = getSupabase();
  let subsQ = sb.from('submitted_content').select('video_url, post_key').limit(10000);
  if (userId) subsQ = subsQ.eq('user_id', userId);
  const [subs, res] = await Promise.all([subsQ, sb.from('resolved_urls').select('raw_url, resolved_url').limit(10000)]);
  if (subs.error) throw subs.error;
  const resolved = new Map(((res.data ?? []) as { raw_url: string; resolved_url: string | null }[]).map((r) => [r.raw_url, r.resolved_url]));
  const ids = new Set<string>();
  for (const s of (subs.data ?? []) as { video_url: string | null; post_key: string | null }[]) {
    const key = s.post_key || postKey(s.video_url) || postKey(resolved.get(s.video_url ?? ''));
    if (key) ids.add(key);
  }
  return ids;
}

export const isoDay = (d: Date) => d.toISOString().slice(0, 10);
