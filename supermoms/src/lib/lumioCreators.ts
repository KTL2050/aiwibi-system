// Creators and their Lumio video numbers, shared by the admin Dashboard and Reports.
import type { PanelMember } from '@/app/admin/members/ProfilePanel';
import { isoDay, lumioPostIds, lumioStatsAsOf, type StatRow } from '@/lib/lumioVideos';
import { pickPhoto } from '@/lib/photo';
import { getSupabase } from '@/lib/supabase';

export type DashRow = StatRow;
export interface DashMom {
  id: string; full_name: string | null; email: string | null; country: string | null; brand: string | null;
  created_at: string; level: 'super' | 'basic'; photo: string | null; avatar_url?: string | null;
  member?: PanelMember; platforms?: string[];
}
export interface DashRaw {
  moms: DashMom[];
  now: DashRow[];   // newest numbers for every tracked video
  then: DashRow[];  // the same, as they stood 30 days ago
  lumio: Set<string>; // post ids of Lumio videos (submitted links and hashtag videos): the only ones counted
  sm: { live: number; review: number; due: number };
}

const DAY = 86400_000;

export async function loadCreators(): Promise<DashRaw> {
  const sb = getSupabase();
  const today = new Date();
  // Lumio video ids first, then only their numbers (both dates side by side).
  const lumioP = lumioPostIds();
  const statsP = lumioP.then((set) => Promise.all([
    lumioStatsAsOf(isoDay(today), [...set]),
    lumioStatsAsOf(isoDay(new Date(today.getTime() - 30 * DAY)), [...set]),
  ]));
  const [p, m, soc, lumio, [now, then], live, review, due] = await Promise.all([
    sb.from('profiles').select('id, full_name, email, country, brand, created_at, avatar_url').eq('role', 'mother'),
    sb.from('sm_members').select('user_id, level, upgraded_at, downgraded_at'),
    sb.from('social_accounts').select('user_id, platform, avatar_url'),
    lumioP,
    statsP,
    sb.from('sm_campaigns').select('id', { count: 'exact', head: true }).eq('status', 'live'),
    sb.from('sm_drafts').select('id', { count: 'exact', head: true }).is('decision', null),
    sb.from('sm_payments').select('id', { count: 'exact', head: true }).in('status', ['due', 'review']).eq('is_test', false),
  ]);
  if (p.error) throw p.error;
  if (m.error) throw m.error;

  const members = new Map(((m.data ?? []) as (PanelMember & { user_id: string })[]).map((x) => [x.user_id, x]));
  const accounts = (soc.data ?? []) as { user_id: string; platform: string; avatar_url: string | null }[];
  const moms: DashMom[] = ((p.data ?? []) as DashMom[]).map((x) => {
    const own = accounts.filter((a) => a.user_id === x.id);
    const member = members.get(x.id);
    return {
      ...x,
      level: member?.level === 'super_mom' ? 'super' : 'basic',
      photo: pickPhoto(x.avatar_url, own),
      member,
      platforms: [...new Set(own.map((a) => a.platform))],
    };
  });

  return { moms, now, then, lumio, sm: { live: live.count ?? 0, review: review.count ?? 0, due: due.count ?? 0 } };
}

