'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { VideoGrid } from '@/app/admin/members/VideoGrid';
import { WeekChart, last12Weeks } from '@/components/charts/WeekChart';
import { BottomNav, Skeleton, initials } from '@/components/ui';
import type { StatRow } from '@/lib/lumioVideos';
import { loadMomDashboard, type MomDash } from '@/lib/momDashboard';
import type { Invitation, InvitationStatus } from '@/lib/types';
import { useSuperMom } from '@/lib/useSuperMom';
import s from './page.module.css';

/*
  A Super Mom's own Dashboard (the first page of lumio.ug/sm): what's waiting on her
  in campaigns, her Lumio video numbers, points and tier, views by week and her top 5
  videos. Only Lumio videos count: links she submitted and hashtag videos.
*/

const DAY = 86400_000;
const compact = (n: number) => new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
const full = (n: number) => new Intl.NumberFormat('en-UG').format(Math.round(n));
const eng = (r: StatRow) => Number(r.likes ?? 0) + Number(r.comments ?? 0) + Number(r.shares ?? 0);
const sum = (rows: StatRow[], f: (r: StatRow) => number) => rows.reduce((a, r) => a + f(r), 0);
const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

// Her next campaign step, most urgent first (same order as My campaigns).
const TODO: Partial<Record<InvitationStatus, { label: string; cta: string; tone: 'coral' | 'gold' | 'plain' }>> = {
  changes_requested: { label: 'Fix your draft', cta: 'See the fixes', tone: 'coral' },
  approved: { label: 'Your draft is approved: post it', cta: 'Post it', tone: 'gold' },
  invited: { label: 'New paid campaign invitation', cta: 'See the brief', tone: 'gold' },
  accepted: { label: 'Send your draft', cta: 'Send draft', tone: 'plain' },
  draft_sent: { label: 'Your draft is being reviewed', cta: 'View', tone: 'plain' },
};
const PRIORITY: InvitationStatus[] = ['changes_requested', 'approved', 'invited', 'accepted', 'draft_sent'];
const pageFor = (inv: Invitation) => (inv.status === 'invited' ? `/brief/?id=${inv.id}` : `/draft/?id=${inv.id}`);

function Gain({ n }: { n: number }) {
  if (!n) return <span className={s.flat}>no change in 30 days</span>;
  return <span className={n > 0 ? s.up : s.down}>{n > 0 ? '+' : '−'}{compact(Math.abs(n))} in 30 days</span>;
}

/** The Dashboard numbers from her raw rows (outside the component: it reads the clock). */
function build(dash: MomDash) {
  const since = Date.now() - 30 * DAY;
  const views = sum(dash.now, (r) => Number(r.views ?? 0));
  const likes = sum(dash.now, (r) => Number(r.likes ?? 0));
  const e = sum(dash.now, eng);
  const weeks = last12Weeks();
  const weekly = (p: string) => weeks.map((w) => sum(dash.now.filter((r) => {
    if (r.platform !== p || !r.published_at) return false;
    const t = new Date(r.published_at).getTime();
    return t >= w.getTime() && t < w.getTime() + 7 * DAY;
  }), (r) => Number(r.views ?? 0)));
  const points = Math.max(0, dash.submitted * 100 - dash.spent);
  const tiers = [...dash.tiers].sort((a, b) => a.min_points - b.min_points);
  const current = [...tiers].reverse().find((t) => points >= t.min_points) ?? null;
  const next = tiers.find((t) => points < t.min_points) ?? null;
  const from = current?.min_points ?? 0;
  return {
    videos: dash.now.length,
    newVideos: dash.now.filter((r) => r.published_at && new Date(r.published_at).getTime() >= since).length,
    views, viewsGain: views - sum(dash.then, (r) => Number(r.views ?? 0)),
    likes, likesGain: likes - sum(dash.then, (r) => Number(r.likes ?? 0)),
    eng: e, engGain: e - sum(dash.then, eng),
    weeks, tiktok: weekly('tiktok'), instagram: weekly('instagram'),
    points, current, next, progress: next ? Math.min(1, (points - from) / Math.max(1, next.min_points - from)) : 1,
    top: [...dash.now].sort((a, b) => Number(b.views ?? 0) - Number(a.views ?? 0)).slice(0, 5).map((r) => ({
      id: `${r.platform}:${r.post_id}`, url: r.url, thumb: null, published_at: r.published_at,
      views: Number(r.views ?? 0), likes: Number(r.likes ?? 0),
    })),
  };
}

export default function Dashboard() {
  const state = useSuperMom();
  const data = state.status === 'ready' ? state.data : null;
  const [dash, setDash] = useState<MomDash | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [platform, setPlatform] = useState<'tiktok' | 'instagram'>('tiktok');

  useEffect(() => {
    if (!data) return;
    let cancelled = false;
    (async () => {
      try {
        const d = (process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SM_PREVIEW === '1') && data.demo
          ? (await import('@/demo/momDashboard')).demoMomDash() : await loadMomDashboard(data.userId);
        if (!cancelled) setDash(d);
      } catch (e) { if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load your numbers'); }
    })();
    return () => { cancelled = true; };
  }, [data]);

  const d = useMemo(() => (dash ? build(dash) : null), [dash]);

  const active = data?.invitations.filter((i) => i.campaign && PRIORITY.includes(i.status)) ?? [];
  const next = PRIORITY.map((p) => active.find((i) => i.status === p)).find(Boolean);
  const due = data?.payments.filter((p) => p.status === 'due' || p.status === 'review') ?? [];
  const dueSum = due.reduce((a, p) => a + p.amount, 0);
  const firstName = data?.fullName?.split(' ')[0] ?? '';

  return (
    <main className={s.page}>
      {state.status === 'error' && <p className={s.fail}>Couldn&apos;t load your page: {state.message}</p>}
      {state.status === 'loading' && <div className={s.grid}><Skeleton height={70} /><Skeleton height={120} /><Skeleton height={260} /></div>}

      {data && (
        <div className={s.grid}>
          <header className={s.hello}>
            <span className={s.face}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {data.photoUrl ? <img src={data.photoUrl} alt="" /> : <span>{initials(data.fullName)}</span>}
            </span>
            <div>
              <div className={s.helloSmall}>{greeting()},</div>
              <h1 className={s.helloName}>{firstName || 'Super Mom'}</h1>
            </div>
          </header>

          {/* what's waiting on her */}
          <section className={s.card} aria-labelledby="todo-h">
            <h2 id="todo-h" className={s.h2}>To do</h2>
            {!next && dueSum === 0 && <p className={s.none}>Nothing waiting on you right now. Keep posting on Lumio: it&apos;s how we pick who to invite next.</p>}
            {next && next.campaign && (
              <Link href={pageFor(next)} className={`${s.todo} ${s[`todo_${TODO[next.status]!.tone}`]}`}>
                <span><b>{TODO[next.status]!.label}</b><em>{next.campaign.name}</em></span>
                <span className={s.todoGo}>{TODO[next.status]!.cta} →</span>
              </Link>
            )}
            {dueSum > 0 && (
              <Link href="/earnings/" className={`${s.todo} ${s.todo_plain}`}>
                <span><b>UGX {full(dueSum)} on its way to you</b><em>{due.length} payment{due.length === 1 ? '' : 's'} being sent to your mobile money</em></span>
                <span className={s.todoGo}>Earnings →</span>
              </Link>
            )}
            {active.length > 1 && <Link href="/my-campaigns/" className={s.more}>All your campaign steps →</Link>}
          </section>

          {error && <p className={s.fail}>Couldn&apos;t load your video numbers: {error}</p>}
          {!d && !error && <><Skeleton height={110} /><Skeleton height={280} /></>}

          {d && (
            <>
              <section className={s.tiles} aria-label="Your Lumio videos">
                <div className={s.tile}><span>Lumio videos</span><b>{full(d.videos)}</b><span className={d.newVideos ? s.up : s.flat}>{d.newVideos ? `+${d.newVideos} in 30 days` : 'none new in 30 days'}</span></div>
                <div className={s.tile}><span>Views</span><b title={full(d.views)}>{compact(d.views)}</b><Gain n={d.viewsGain} /></div>
                <div className={s.tile}><span>Likes</span><b title={full(d.likes)}>{compact(d.likes)}</b><Gain n={d.likesGain} /></div>
                <div className={s.tile}><span>Engagement</span><b title={full(d.eng)}>{compact(d.eng)}</b><Gain n={d.engGain} /></div>
              </section>

              <div className={s.row}>
                <section className={`${s.card} ${s.tier}`} aria-labelledby="tier-h">
                  <h2 id="tier-h" className={s.h2}>Points &amp; tier</h2>
                  <div className={s.points}><b>{full(d.points)}</b> points</div>
                  <div className={s.tierName}>{d.current ? <>You&apos;re <b>{d.current.name}</b></> : 'No tier yet'}</div>
                  <div className={s.meter} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(d.progress * 100)}
                    aria-label={d.next ? `Progress to ${d.next.name}` : 'Top tier reached'}>
                    <i style={{ width: `${d.progress * 100}%` }} />
                  </div>
                  <p className={s.tierNext}>
                    {d.next ? <><b>{full(d.next.min_points - d.points)} points</b> to {d.next.name}{d.next.reward_title ? <> · reward: {d.next.reward_title}</> : null}</> : 'You reached the top tier. Well done!'}
                  </p>
                  <p className={s.hint}>100 points for each Lumio video you submit. Rewards you take use points.</p>
                </section>

                <section className={`${s.card} ${s.chartCard}`} aria-labelledby="chart-h">
                  <div className={s.cardHead}>
                    <div><h2 id="chart-h" className={s.h2}>Views by week posted</h2><p className={s.hint}>Views of the Lumio videos you posted each week, last 12 weeks.</p></div>
                    <div className={s.seg} role="group" aria-label="Platform">
                      {(['tiktok', 'instagram'] as const).map((p) => (
                        <button key={p} type="button" aria-pressed={platform === p} className={platform === p ? s.segOn : ''} onClick={() => setPlatform(p)}>{p === 'tiktok' ? 'TikTok' : 'Instagram'}</button>
                      ))}
                    </div>
                  </div>
                  <WeekChart weeks={d.weeks} values={platform === 'tiktok' ? d.tiktok : d.instagram} platform={platform === 'tiktok' ? 'TikTok' : 'Instagram'} />
                </section>
              </div>

              <section className={s.card} aria-labelledby="top-h">
                <h2 id="top-h" className={s.h2}>Your top 5 videos</h2>
                {d.top.length === 0
                  ? <p className={s.none}>No numbers yet. Submit a Lumio video and its views show here the next day.</p>
                  : <VideoGrid posts={d.top} className={s.videos} />}
              </section>
            </>
          )}
        </div>
      )}

      <BottomNav active="dashboard" />
    </main>
  );
}
