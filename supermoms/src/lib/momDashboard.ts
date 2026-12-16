import { getSupabase } from './supabase';
import { isoDay, lumioPostIds, type StatRow } from './lumioVideos';

/*
  Numbers for a Super Mom's own Dashboard. Only her Lumio videos count: the links she
  submitted and her hashtag videos, never the personal posts on her accounts.
  Points use the same rule as her Rewards page (motherreward.html):
  100 for each different video link she submitted, minus the rewards she has taken.
*/

export interface Tier { key: string; name: string; min_points: number; reward_title: string | null; sort_order: number }
export interface MomDash {
  now: StatRow[];      // her Lumio videos, latest numbers
  then: StatRow[];     // the same videos, numbers 30 days ago
  submitted: number;   // different video links she submitted
  spent: number;       // points used on rewards (not cancelled)
  tiers: Tier[];
}

const DAY = 86400_000;
const normalizeUrl = (u: string) => u.split('?')[0].replace(/\/+$/, '').toLowerCase();

/** Her daily numbers, newest first, read straight from her own rows (fast: one person). */
type DayRow = StatRow & { snapshot_date: string };
async function ownStats(userId: string): Promise<DayRow[]> {
  const sb = getSupabase();
  const out: DayRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from('post_daily_stats')
      .select('post_id, user_id, platform, url, views, likes, comments, shares, published_at, snapshot_date')
      .eq('user_id', userId).lte('snapshot_date', isoDay(new Date()))
      .order('snapshot_date', { ascending: false }).range(from, from + 999);
    if (error) throw error;
    out.push(...((data ?? []) as DayRow[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** The latest row per video on or before `day` (rows come newest first). */
function latest(rows: DayRow[], day: string, ids: Set<string>): StatRow[] {
  const seen = new Set<string>(); const out: StatRow[] = [];
  for (const r of rows) {
    const k = `${r.platform}:${r.post_id}`;
    if (!ids.has(r.post_id) || seen.has(k) || r.snapshot_date > day) continue;
    seen.add(k); out.push(r);
  }
  return out;
}

export async function loadMomDashboard(userId: string): Promise<MomDash> {
  const sb = getSupabase();
  const [ids, rows, subs, reds, tiers] = await Promise.all([
    lumioPostIds(userId),
    ownStats(userId),
    sb.from('submitted_content').select('video_url').eq('user_id', userId).limit(10000),
    sb.from('reward_redemptions').select('points_cost, status').eq('user_id', userId),
    sb.from('tiers').select('key, name, min_points, reward_title, sort_order').order('min_points'),
  ]);
  for (const r of [subs, reds, tiers]) if (r.error) throw r.error;
  const urls = new Set(((subs.data ?? []) as { video_url: string | null }[]).map((x) => (x.video_url ? normalizeUrl(x.video_url) : '')).filter(Boolean));
  const spent = ((reds.data ?? []) as { points_cost: number | null; status: string | null }[])
    .filter((x) => x.status !== 'Cancelled').reduce((a, x) => a + Number(x.points_cost ?? 0), 0);
  return {
    now: latest(rows, isoDay(new Date()), ids),
    then: latest(rows, isoDay(new Date(Date.now() - 30 * DAY)), ids),
    submitted: urls.size,
    spent,
    tiers: (tiers.data ?? []) as Tier[],
  };
}
