'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AdminShell } from '@/components/admin/AdminShell';
import { Avatar, Card, Skeleton, StarIcon } from '@/components/ui';
import { isoDay, lumioPostIds, statsAsOf, type StatRow } from '@/lib/lumioVideos';
import { pickPhoto } from '@/lib/photo';
import { getSupabase } from '@/lib/supabase';
import { titleCase, type AdminProfile } from '@/lib/useAdmin';
import { ProfilePanel, type PanelMember } from './members/ProfilePanel';
import { VideoGrid } from './members/VideoGrid';
import s from './page.module.css';

/* ---------- data ---------- */
export type DashRow = StatRow;
interface DashMom {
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
const compact = (n: number) => new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
const full = (n: number) => new Intl.NumberFormat('en-UG').format(n);
const engagements = (r: DashRow) => Number(r.likes ?? 0) + Number(r.comments ?? 0) + Number(r.shares ?? 0);

async function loadRaw(): Promise<DashRaw> {
  const sb = getSupabase();
  const today = new Date();
  const [p, m, soc, lumio, now, then, live, review, due] = await Promise.all([
    sb.from('profiles').select('id, full_name, email, country, brand, created_at, avatar_url').eq('role', 'mother'),
    sb.from('sm_members').select('user_id, level, upgraded_at, downgraded_at'),
    sb.from('social_accounts').select('user_id, platform, avatar_url'),
    lumioPostIds(),
    statsAsOf(isoDay(today)),
    statsAsOf(isoDay(new Date(today.getTime() - 30 * DAY))),
    sb.from('sm_campaigns').select('id', { count: 'exact', head: true }).eq('status', 'live'),
    sb.from('sm_drafts').select('id', { count: 'exact', head: true }).is('decision', null),
    sb.from('sm_payments').select('id', { count: 'exact', head: true }).in('status', ['due', 'review']),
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

/* ---------- numbers for the chosen filters ---------- */
type Segment = 'all' | 'super' | 'basic';

function build(raw: DashRaw, segment: Segment, country: string, brand: string) {
  const moms = raw.moms.filter((x) =>
    (segment === 'all' || x.level === segment) && (country === 'all' || x.country === country) && (brand === 'all' || x.brand === brand));
  const ids = new Set(moms.map((x) => x.id));
  // Only Lumio videos count: links she submitted and hashtag videos, never her personal ones.
  const now = raw.now.filter((r) => ids.has(r.user_id) && raw.lumio.has(r.post_id));
  const then = raw.then.filter((r) => ids.has(r.user_id) && raw.lumio.has(r.post_id));
  const sum = (rows: DashRow[], f: (r: DashRow) => number) => rows.reduce((a, r) => a + f(r), 0);
  const since = Date.now() - 30 * DAY;

  const views = sum(now, (r) => Number(r.views ?? 0));
  const eng = sum(now, engagements);
  const tiles = {
    creators: moms.length,
    newCreators: moms.filter((x) => new Date(x.created_at).getTime() >= since).length,
    videos: now.length,
    newVideos: now.filter((r) => r.published_at && new Date(r.published_at).getTime() >= since).length,
    views, viewsGain: views - sum(then, (r) => Number(r.views ?? 0)),
    eng, engGain: eng - sum(then, engagements),
  };

  // Views of the videos posted in each of the last 12 weeks (Monday to Sunday).
  const monday = new Date(); monday.setUTCHours(0, 0, 0, 0); monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  const weeks = Array.from({ length: 12 }, (_, i) => new Date(monday.getTime() - (11 - i) * 7 * DAY));
  const weekly = (platform: string) => weeks.map((w) => sum(now.filter((r) => {
    if (r.platform !== platform || !r.published_at) return false;
    const t = new Date(r.published_at).getTime();
    return t >= w.getTime() && t < w.getTime() + 7 * DAY;
  }), (r) => Number(r.views ?? 0)));

  const byMom = new Map<string, { views: number; eng: number; videos: number; gain: number }>();
  for (const r of now) {
    const b = byMom.get(r.user_id) ?? { views: 0, eng: 0, videos: 0, gain: 0 };
    b.views += Number(r.views ?? 0); b.eng += engagements(r); b.videos += 1; b.gain += Number(r.views ?? 0);
    byMom.set(r.user_id, b);
  }
  for (const r of then) { const b = byMom.get(r.user_id); if (b) b.gain -= Number(r.views ?? 0); }
  const topMoms = moms
    .map((x) => ({ mom: x, ...(byMom.get(x.id) ?? { views: 0, eng: 0, videos: 0, gain: 0 }) }))
    .filter((x) => x.videos > 0)
    .sort((a, b) => b.views - a.views || b.eng - a.eng)
    .slice(0, 8);

  const momById = new Map(moms.map((x) => [x.id, x]));
  const topVideos = [...now]
    .sort((a, b) => Number(b.views ?? 0) - Number(a.views ?? 0))
    .slice(0, 10)
    .map((r) => ({
      id: `${r.platform}:${r.post_id}`, url: r.url, thumb: null, published_at: r.published_at,
      views: Number(r.views ?? 0), likes: Number(r.likes ?? 0),
      caption: momById.get(r.user_id)?.full_name?.split(' ')[0] ?? undefined,
    }));

  return { tiles, weeks, tiktok: weekly('tiktok'), instagram: weekly('instagram'), topMoms, topVideos };
}

/* ---------- views chart: one series, one colour, value on hover ---------- */
function WeekChart({ weeks, values, platform }: { weeks: Date[]; values: number[]; platform: string }) {
  const max = Math.max(...values, 1);
  const step = Math.pow(10, Math.floor(Math.log10(max)));
  const top = Math.ceil(max / step) * step;
  const label = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return (
    <div className={s.chart}>
      <div className={s.plot} role="img" aria-label={`Views of ${platform} videos by the week they were posted, last 12 weeks. Highest week: ${full(Math.max(...values))}.`}>
        {[1, 0.5].map((g) => <div key={g} className={s.gridLine} style={{ bottom: `${g * 100}%` }}><span>{compact(top * g)}</span></div>)}
        <div className={s.bars}>
          {values.map((v, i) => (
            <div key={weeks[i].toISOString()} className={s.barSlot} tabIndex={0} aria-label={`Week of ${label(weeks[i])}: ${full(v)} views`}>
              <div className={s.bar} style={{ height: `${(v / top) * 100}%` }} />
              <div className={s.tip}><b>{full(v)} views</b><span>Week of {label(weeks[i])}</span></div>
            </div>
          ))}
        </div>
      </div>
      <div className={s.axis}>{weeks.map((w, i) => <span key={w.toISOString()}>{i % 2 === 0 ? label(w) : ''}</span>)}</div>
    </div>
  );
}

function Gain({ n }: { n: number }) {
  if (!n) return <span className={s.gainFlat}>no change in 30 days</span>;
  return <span className={n > 0 ? s.gainUp : s.gainDown}>{n > 0 ? '+' : '−'}{compact(Math.abs(n))} in 30 days</span>;
}

/* ---------- page ---------- */
function Dashboard({ admin }: { admin: AdminProfile }) {
  const [raw, setRaw] = useState<DashRaw | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [segment, setSegment] = useState<Segment>('all');
  const [country, setCountry] = useState('all');
  const [brand, setBrand] = useState('all');
  const [platform, setPlatform] = useState<'tiktok' | 'instagram'>('tiktok');
  const [profileId, setProfileId] = useState<string | null>(null);
  const keep = admin.demo ? '?demo=1' : '';

  const load = useCallback(async () => {
    try {
      setRaw((process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SM_PREVIEW === '1') && admin.demo
        ? (await import('@/demo/dashboard')).demoDashboard() : await loadRaw());
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load the dashboard'); }
  }, [admin.demo]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load() sets state after the request returns
    load();
  }, [load]);

  const d = useMemo(() => (raw ? build(raw, segment, country, brand) : null), [raw, segment, country, brand]);

  if (error) return <Card className={s.fail}>Couldn&apos;t load the dashboard: {error}</Card>;
  if (!raw || !d) return <div className={s.wrap}><Skeleton height={44} /><Skeleton height={96} /><Skeleton height={110} /><Skeleton height={300} /></div>;

  const t = d.tiles;
  const profileMom = profileId ? raw.moms.find((x) => x.id === profileId) : null;
  const segName = segment === 'super' ? 'Super Moms' : segment === 'basic' ? 'Basic creators' : 'creators';

  return (
    <div className={s.wrap}>
      {/* filters: one row above everything */}
      <div className={s.filters}>
        <div className={s.segs} role="group" aria-label="Which creators">
          {([['all', 'All creators'], ['super', 'Super Moms'], ['basic', 'Basic creators']] as const).map(([k, l]) => (
            <button key={k} type="button" className={`${s.seg} ${segment === k ? s.segOn : ''}`} aria-pressed={segment === k} onClick={() => setSegment(k)}>
              {k === 'super' && <StarIcon size={12} color={segment === k ? 'var(--marigold-deep)' : 'currentColor'} />}{l}
            </button>
          ))}
        </div>
        {admin.countries.length > 1 && (
          <select className={s.select} value={country} onChange={(e) => setCountry(e.target.value)} aria-label="Country">
            <option value="all">All countries</option>
            {admin.countries.map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}
          </select>
        )}
        {admin.brands.length > 1 && (
          <select className={s.select} value={brand} onChange={(e) => setBrand(e.target.value)} aria-label="Brand">
            <option value="all">All brands</option>
            {admin.brands.map((b) => <option key={b} value={b}>{b === 'unclebills' ? "Uncle Bill's" : titleCase(b)}</option>)}
          </select>
        )}
      </div>

      {/* Super Moms: what is waiting for an admin */}
      <div className={s.waiting} aria-label="Super Moms">
        <Link href={`/admin/campaigns/${keep}`} className={s.wait}>
          <b>{raw.sm.live}</b><span>campaign{raw.sm.live === 1 ? '' : 's'} live</span>
        </Link>
        <Link href={`/admin/review/${keep}`} className={`${s.wait} ${raw.sm.review ? s.waitHot : ''}`}>
          <b>{raw.sm.review}</b><span>draft{raw.sm.review === 1 ? '' : 's'} to review</span>
        </Link>
        <Link href={`/admin/payments/${keep}`} className={`${s.wait} ${raw.sm.due ? s.waitHot : ''}`}>
          <b>{raw.sm.due}</b><span>payment{raw.sm.due === 1 ? '' : 's'} to send</span>
        </Link>
      </div>

      {/* headline numbers */}
      <div className={s.tiles}>
        <Card className={s.tile}><div className={s.tileLabel}>{titleCase(segName)}</div><div className={s.tileValue}>{full(t.creators)}</div>
          <div className={s.tileSub}>{t.newCreators ? <span className={s.gainUp}>+{t.newCreators} joined in 30 days</span> : <span className={s.gainFlat}>none joined in 30 days</span>}</div></Card>
        <Card className={s.tile}><div className={s.tileLabel}>Lumio videos</div><div className={s.tileValue}>{full(t.videos)}</div>
          <div className={s.tileSub}>{t.newVideos ? <span className={s.gainUp}>+{t.newVideos} posted in 30 days</span> : <span className={s.gainFlat}>none posted in 30 days</span>}</div></Card>
        <Card className={`${s.tile} ${s.tileHero}`}><div className={s.tileLabel}>Views</div><div className={s.tileValue}>{compact(t.views)}</div>
          <div className={s.tileSub}><Gain n={t.viewsGain} /></div></Card>
        <Card className={s.tile}><div className={s.tileLabel}>Engagements</div><div className={s.tileValue}>{compact(t.eng)}</div>
          <div className={s.tileSub}><Gain n={t.engGain} /></div></Card>
      </div>

      <div className={s.two}>
        <Card className={s.section}>
          <div className={s.sectionHead}>
            <h2>Views by week posted</h2>
            <div className={s.plats} role="group" aria-label="Platform">
              {(['tiktok', 'instagram'] as const).map((p) => (
                <button key={p} type="button" className={`${s.plat} ${platform === p ? s.platOn : ''}`} aria-pressed={platform === p} onClick={() => setPlatform(p)}>
                  {p === 'tiktok' ? 'TikTok' : 'Instagram'}
                </button>
              ))}
            </div>
          </div>
          <p className={s.note}>Latest views of the videos posted each week, last 12 weeks.</p>
          <WeekChart weeks={d.weeks} values={platform === 'tiktok' ? d.tiktok : d.instagram} platform={platform === 'tiktok' ? 'TikTok' : 'Instagram'} />
        </Card>

        <Card className={s.section}>
          <div className={s.sectionHead}><h2>Top {segName}</h2><span>by views</span></div>
          {d.topMoms.length === 0 ? <p className={s.none}>No videos tracked for these {segName} yet.</p> : (
            <ol className={s.moms}>
              {d.topMoms.map((x, i) => (
                <li key={x.mom.id}>
                  <button type="button" className={s.momBtn} onClick={() => setProfileId(x.mom.id)} aria-label={`Open ${x.mom.full_name ?? 'creator'}'s profile`}>
                    <span className={s.rank}>{i + 1}</span>
                    <Avatar name={x.mom.full_name} size={34} gold={x.mom.level === 'super'} photo={x.mom.photo} />
                    <span className={s.momMain}>
                      <span className={s.momLine}>
                        <b>{x.mom.full_name ?? x.mom.email ?? 'Creator'}{x.mom.level === 'super' && <StarIcon size={11} color="var(--marigold-deep)" />}</b>
                        <span>{compact(x.views)}</span>
                      </span>
                      <span className={s.momBarTrack}><span className={s.momBar} style={{ width: `${(x.views / d.topMoms[0].views) * 100}%` }} /></span>
                      <span className={s.momSub}>{x.videos} video{x.videos === 1 ? '' : 's'} · {compact(x.eng)} engagements · <Gain n={x.gain} /></span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>

      <Card className={s.section}>
        <div className={s.sectionHead}><h2>Top Lumio videos</h2><span>by views</span></div>
        {d.topVideos.length === 0 ? <p className={s.none}>No submitted videos have numbers yet.</p> : <VideoGrid posts={d.topVideos} className={s.videoGrid} />}
      </Card>

      <p className={s.foot}>Counts only Lumio videos: links moms submitted and videos with the brand hashtag. Numbers from Lumio&apos;s nightly check of each connected account.{admin.demo ? ' Sample data.' : ''}</p>

      {profileMom && (
        <ProfilePanel
          creator={profileMom}
          member={profileMom.member}
          platforms={profileMom.platforms ?? []}
          demo={admin.demo}
          onClose={() => setProfileId(null)}
        />
      )}
    </div>
  );
}

export default function DashboardPage() {
  return (
    <AdminShell section="dashboard" title="Dashboard" sub="How Lumio's creators are doing, and what's waiting for you.">
      {(admin) => <Dashboard admin={admin} />}
    </AdminShell>
  );
}
