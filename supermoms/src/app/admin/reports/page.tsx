'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AdminShell } from '@/components/admin/AdminShell';
import { Avatar, Button, Card, Skeleton } from '@/components/ui';
import { getSupabase } from '@/lib/supabase';
import { titleCase, type AdminProfile } from '@/lib/useAdmin';
import { money, shortDate, type InvitationStatus } from '@/lib/types';
import { CreatorsReport } from './CreatorsReport';
import s from './page.module.css';

/* ---------- raw rows: the same shape from the database and from the sample data ---------- */
interface RCampaign { id: string; name: string; country: string | null; currency: string; post_deadline: string | null }
export interface RInvite {
  id: string; campaign_id: string; user_id: string; status: InvitationStatus;
  invited_at: string | null; responded_at: string | null; posted_at: string | null;
  post_id: string | null; post_url: string | null; creator: { full_name: string | null } | null;
}
interface RDraft { invitation_id: string; version: number; decision: 'approved' | 'changes' | null; submitted_at: string; reviewed_at: string | null }
interface RPayment { invitation_id: string; user_id: string; kind: 'fee' | 'bonus'; amount: number; currency: string; status: string; paid_at: string | null }
interface Stat { views: number; likes: number; comments: number; shares: number }
export interface Raw { members: number; campaigns: RCampaign[]; invites: RInvite[]; drafts: RDraft[]; payments: RPayment[]; stats: Record<string, Stat> }

const DAY = 86400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const compact = (n: number) => new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '–');
const ZERO: Stat = { views: 0, likes: 0, comments: 0, shares: 0 };
const SAID_YES: InvitationStatus[] = ['accepted', 'draft_sent', 'changes_requested', 'approved', 'posted', 'bonus_locked'];


/* ---------- real data ---------- */
async function loadRaw(): Promise<Raw> {
  const sb = getSupabase();
  const [members, campaigns, invites, drafts, payments] = await Promise.all([
    sb.from('sm_members').select('user_id', { count: 'exact', head: true }).eq('level', 'super_mom').eq('is_test', false),
    sb.from('sm_campaigns').select('id, name, country, currency, post_deadline'),
    sb.from('sm_invitations').select('id, campaign_id, user_id, status, invited_at, responded_at, posted_at, post_id, post_url, creator:profiles!sm_invitations_user_id_fkey(full_name)').eq('is_test', false),
    sb.from('sm_drafts').select('invitation_id, version, decision, submitted_at, reviewed_at'),
    sb.from('sm_payments').select('invitation_id, user_id, kind, amount, currency, status, paid_at').neq('status', 'cancelled').eq('is_test', false),
  ]);
  for (const r of [members, campaigns, invites, drafts, payments]) if (r.error) throw r.error;
  const inv = (invites.data ?? []) as unknown as RInvite[]; // real moms only (test account left out)
  const realInvites = new Set(inv.map((i) => i.id));

  // Latest daily numbers for each posted video, matched by post id or by link.
  const posted = inv.filter((i) => i.posted_at);
  const ids = posted.map((i) => i.post_id).filter(Boolean) as string[];
  const urls = posted.map((i) => i.post_url).filter(Boolean) as string[];
  const cols = 'post_id, url, views, likes, comments, shares, snapshot_date';
  const [byId, byUrl] = await Promise.all([
    ids.length ? sb.from('post_daily_stats').select(cols).in('post_id', ids).order('snapshot_date', { ascending: false }) : Promise.resolve({ data: [], error: null }),
    urls.length ? sb.from('post_daily_stats').select(cols).in('url', urls).order('snapshot_date', { ascending: false }) : Promise.resolve({ data: [], error: null }),
  ]);
  if (byId.error) throw byId.error;
  if (byUrl.error) throw byUrl.error;
  const latestId = new Map<string, Stat>();
  const latestUrl = new Map<string, Stat>();
  for (const x of [...(byId.data ?? []), ...(byUrl.data ?? [])] as { post_id: string; url: string | null; views: number; likes: number; comments: number; shares: number }[]) {
    const st = { views: Number(x.views ?? 0), likes: Number(x.likes ?? 0), comments: Number(x.comments ?? 0), shares: Number(x.shares ?? 0) };
    if (!latestId.has(x.post_id)) latestId.set(x.post_id, st);
    if (x.url && !latestUrl.has(x.url)) latestUrl.set(x.url, st);
  }
  const stats: Record<string, Stat> = {};
  for (const i of posted) {
    const st = (i.post_id && latestId.get(i.post_id)) || (i.post_url && latestUrl.get(i.post_url));
    if (st) stats[i.id] = st;
  }
  // Sample data keys stats by post_id; real data by invitation id. Normalise to invitation id.
  return { members: members.count ?? 0, campaigns: (campaigns.data ?? []) as RCampaign[], invites: inv, drafts: ((drafts.data ?? []) as RDraft[]).filter((d) => realInvites.has(d.invitation_id)), payments: (payments.data ?? []) as RPayment[], stats };
}

/* ---------- the report, worked out for a date range ---------- */
type Money = Record<string, number>;
const add = (m: Money, cur: string, n: number) => { m[cur] = (m[cur] ?? 0) + n; };
const ORDER = ['UGX', 'KES'];
const byCurrency = (m: Money) => Object.entries(m).filter(([, v]) => v).sort(([a], [b]) => ORDER.indexOf(a) - ORDER.indexOf(b));

/** One line per currency, for the big numbers at the top. */
function MoneyLines({ m }: { m: Money }) {
  const parts = byCurrency(m);
  if (!parts.length) return <>0</>;
  return <>{parts.map(([c, v], i) => <span key={c} className={i ? s.second : undefined}>{money(Math.round(v), c)}</span>)}</>;
}
const moneyText = (m: Money) => {
  const parts = byCurrency(m).map(([c, v]) => money(Math.round(v), c));
  return parts.length ? parts.join(' · ') : '0';
};

function build(raw: Raw, from: string, to: string) {
  const inRange = (d: string | null) => !!d && d.slice(0, 10) >= from && d.slice(0, 10) <= to;
  const statOf = (i: RInvite) => raw.stats[i.id] ?? (i.post_id ? raw.stats[i.post_id] : undefined) ?? ZERO;
  const campaignOf = new Map(raw.campaigns.map((c) => [c.id, c]));
  const invById = new Map(raw.invites.map((i) => [i.id, i]));

  const posts = raw.invites.filter((i) => inRange(i.posted_at));
  const paidRows = raw.payments.filter((p) => p.status === 'paid' && inRange(p.paid_at));
  const dueRows = raw.payments.filter((p) => p.status !== 'paid');
  const totals = posts.reduce((a, i) => { const st = statOf(i); return { views: a.views + st.views, likes: a.likes + st.likes, comments: a.comments + st.comments, shares: a.shares + st.shares }; }, { ...ZERO });

  const paid: Money = {}; const fees: Money = {}; const bonuses: Money = {}; const due: Money = {};
  paidRows.forEach((p) => { add(paid, p.currency, p.amount); add(p.kind === 'fee' ? fees : bonuses, p.currency, p.amount); });
  dueRows.forEach((p) => add(due, p.currency, p.amount));

  // per campaign
  const campaigns = raw.campaigns.map((c) => {
    const inv = raw.invites.filter((i) => i.campaign_id === c.id);
    const invited = inv.filter((i) => inRange(i.invited_at));
    const posted = inv.filter((i) => inRange(i.posted_at));
    const st = posted.reduce((a, i) => { const x = statOf(i); return { views: a.views + x.views, likes: a.likes + x.likes }; }, { views: 0, likes: 0 });
    const ids = new Set(inv.map((i) => i.id));
    const spent = paidRows.filter((p) => ids.has(p.invitation_id)).reduce((a, p) => a + p.amount, 0);
    return {
      id: c.id, name: c.name, country: c.country, currency: c.currency,
      invited: invited.length, saidYes: invited.filter((i) => SAID_YES.includes(i.status)).length,
      posted: posted.length, views: st.views, likes: st.likes, paid: spent,
      perVideo: posted.length ? spent / posted.length : null,
      engagement: st.views ? (st.likes / st.views) : null,
    };
  }).filter((c) => c.invited || c.posted || c.paid).sort((a, b) => b.views - a.views);

  // top moms by views of videos posted in the range
  const momMap = new Map<string, { name: string; videos: number; views: number; likes: number; paid: Money }>();
  posts.forEach((i) => {
    const m = momMap.get(i.user_id) ?? { name: i.creator?.full_name ?? 'No name', videos: 0, views: 0, likes: 0, paid: {} };
    const st = statOf(i);
    m.videos += 1; m.views += st.views; m.likes += st.likes;
    momMap.set(i.user_id, m);
  });
  paidRows.forEach((p) => { const m = momMap.get(p.user_id); if (m) add(m.paid, p.currency, p.amount); });
  const moms = [...momMap.values()].sort((a, b) => b.views - a.views);

  // programme health
  const invited = raw.invites.filter((i) => inRange(i.invited_at));
  const answered = invited.filter((i) => i.status !== 'invited' && i.status !== 'cancelled');
  const firstDrafts = raw.drafts.filter((d) => d.version === 1 && d.decision && inRange(d.reviewed_at));
  const reviewed = raw.drafts.filter((d) => d.reviewed_at && inRange(d.reviewed_at));
  const waitHours = reviewed.length ? reviewed.reduce((a, d) => a + (new Date(d.reviewed_at!).getTime() - new Date(d.submitted_at).getTime()) / 3600_000, 0) / reviewed.length : null;
  const onTime = posts.filter((i) => { const dl = campaignOf.get(i.campaign_id)?.post_deadline; return dl && i.posted_at!.slice(0, 10) <= dl; });
  const health = {
    members: raw.members,
    activeMoms: new Set(invited.filter((i) => SAID_YES.includes(i.status)).map((i) => i.user_id)).size,
    invited: invited.length, answered: answered.length, accepted: answered.filter((i) => i.status !== 'declined').length,
    firstDrafts: firstDrafts.length, firstApproved: firstDrafts.filter((d) => d.decision === 'approved').length,
    posted: posts.length, onTime: onTime.length, waitHours,
  };

  // payouts over time, per currency, by day / week / month depending on the range length
  const days = Math.round((new Date(to).getTime() - new Date(from).getTime()) / DAY) + 1;
  const unit: 'day' | 'week' | 'month' = days <= 14 ? 'day' : days <= 92 ? 'week' : 'month';
  const bucketStart = (d: Date) => {
    if (unit === 'day') return iso(d);
    if (unit === 'week') { const x = new Date(d); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return iso(x); }
    return iso(d).slice(0, 7) + '-01';
  };
  const buckets: string[] = [];
  for (let d = new Date(from + 'T00:00:00Z'); iso(d) <= to; d = new Date(d.getTime() + DAY)) {
    const b = bucketStart(d);
    if (buckets[buckets.length - 1] !== b) buckets.push(b);
  }
  const series: Record<string, number[]> = {};
  paidRows.forEach((p) => {
    const b = bucketStart(new Date(p.paid_at!));
    const idx = buckets.indexOf(b);
    if (idx < 0) return;
    series[p.currency] ??= buckets.map(() => 0);
    series[p.currency][idx] += p.amount;
  });

  return {
    posts: posts.length, totals, paid, fees, bonuses, due, campaigns, moms, health, buckets, unit, series,
    perVideo: Object.fromEntries(Object.entries(paid).map(([c, v]) => [c, posts.filter((i) => campaignOf.get(i.campaign_id)?.currency === c).length ? v / posts.filter((i) => campaignOf.get(i.campaign_id)?.currency === c).length : 0])),
    paidCount: paidRows.length, invById,
    // money paid per 1,000 views, each currency against the views of its own campaigns
    per1000: Object.fromEntries(Object.entries(paid).map(([c, v]) => {
      const views = posts.filter((i) => campaignOf.get(i.campaign_id)?.currency === c).reduce((a, i) => a + statOf(i).views, 0);
      return [c, views ? (v / views) * 1000 : 0];
    })),
  };
}
type Report = ReturnType<typeof build>;

/* ---------- date range ---------- */
function presets() {
  const today = new Date();
  const y = today.getUTCFullYear(); const m = today.getUTCMonth();
  const t = iso(today);
  return [
    { key: 'month', label: 'This month', from: iso(new Date(Date.UTC(y, m, 1))), to: t },
    { key: 'last', label: 'Last month', from: iso(new Date(Date.UTC(y, m - 1, 1))), to: iso(new Date(Date.UTC(y, m, 0))) },
    { key: '30', label: 'Last 30 days', from: iso(new Date(today.getTime() - 29 * DAY)), to: t },
    { key: '90', label: 'Last 90 days', from: iso(new Date(today.getTime() - 89 * DAY)), to: t },
    { key: 'year', label: 'This year', from: `${y}-01-01`, to: t },
  ];
}
const longDate = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const bucketLabel = (b: string, unit: Report['unit']) =>
  unit === 'month' ? new Date(b + 'T00:00:00Z').toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' })
    : new Date(b + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/* ---------- payouts chart: one series, one colour, value on hover ---------- */
function PayoutChart({ report, currency }: { report: Report; currency: string }) {
  const values = report.series[currency] ?? report.buckets.map(() => 0);
  const max = Math.max(...values, 1);
  const step = Math.pow(10, Math.floor(Math.log10(max)));
  const top = Math.ceil(max / step) * step;
  const every = Math.ceil(values.length / 12); // keep axis labels from colliding
  const unitWord = report.unit === 'day' ? 'Day' : report.unit === 'week' ? 'Week of' : 'Month';
  return (
    <div className={s.chart}>
      <div className={s.plot} role="img" aria-label={`Paid out per ${report.unit} in ${currency}. Highest: ${money(Math.max(...values), currency)}.`}>
        {[1, 0.5].map((g) => (
          <div key={g} className={s.grid} style={{ bottom: `${g * 100}%` }}><span>{compact(top * g)}</span></div>
        ))}
        <div className={s.bars}>
          {values.map((v, i) => (
            <div key={report.buckets[i]} className={s.barSlot} tabIndex={0} aria-label={`${unitWord} ${bucketLabel(report.buckets[i], report.unit)}: ${money(v, currency)}`}>
              <div className={s.bar} style={{ height: `${(v / top) * 100}%` }} />
              <div className={s.tip}><b>{money(v, currency)}</b><span>{unitWord} {bucketLabel(report.buckets[i], report.unit)}</span></div>
            </div>
          ))}
        </div>
      </div>
      <div className={s.axis}>
        {report.buckets.map((b, i) => <span key={b}>{i % every === 0 ? bucketLabel(b, report.unit) : ''}</span>)}
      </div>
    </div>
  );
}

/* ---------- spreadsheet download ---------- */
function downloadCsv(r: Report, from: string, to: string) {
  const q = (v: string | number | null) => { const t = v == null ? '' : String(v); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const lines: (string | number | null)[][] = [
    ['Super Moms report', `${from} to ${to}`],
    [],
    ['Summary'],
    ['Videos posted', r.posts],
    ['Views', r.totals.views], ['Likes', r.totals.likes], ['Comments', r.totals.comments], ['Shares', r.totals.shares],
    ...Object.entries(r.paid).map(([c, v]) => [`Paid out (${c})`, v]),
    ...Object.entries(r.fees).map(([c, v]) => [`Fees paid (${c})`, v]),
    ...Object.entries(r.bonuses).map(([c, v]) => [`Bonuses paid (${c})`, v]),
    ...Object.entries(r.due).map(([c, v]) => [`Still to pay today (${c})`, v]),
    [],
    ['Campaigns'],
    ['Campaign', 'Country', 'Currency', 'Invited', 'Said yes', 'Videos posted', 'Views', 'Likes', 'Paid out', 'Cost per video'],
    ...r.campaigns.map((c) => [c.name, c.country ? titleCase(c.country) : '', c.currency, c.invited, c.saidYes, c.posted, c.views, c.likes, c.paid, c.perVideo == null ? '' : Math.round(c.perVideo)]),
    [],
    ['Moms'],
    ['Mom', 'Videos posted', 'Views', 'Likes', 'Paid'],
    ...r.moms.map((m) => [m.name, m.videos, m.views, m.likes, moneyText(m.paid)]),
    [],
    ['Programme health'],
    ['Super Moms today', r.health.members],
    ['Invitations sent', r.health.invited],
    ['Said yes (of those who answered)', pct(r.health.accepted, r.health.answered)],
    ['Drafts approved first time', pct(r.health.firstApproved, r.health.firstDrafts)],
    ['Posted on time', pct(r.health.onTime, r.health.posted)],
    ['Average wait for a draft review (hours)', r.health.waitHours == null ? '' : Math.round(r.health.waitHours)],
  ];
  const csv = '﻿' + lines.map((l) => l.map(q).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `super-moms-report_${from}_to_${to}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/* ---------- page ---------- */
function Reports({ admin }: { admin: AdminProfile }) {
  const [raw, setRaw] = useState<Raw | null>(null);
  const [error, setError] = useState<string | null>(null);
  const initial = presets()[3];
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [currency, setCurrency] = useState('UGX');

  const load = useCallback(async () => {
    try { setRaw((process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SM_PREVIEW === '1') && admin.demo ? (await import('@/demo/reports')).demoRaw() : await loadRaw()); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load the report'); }
  }, [admin.demo]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load() sets state after the request returns
    load();
  }, [load]);

  const valid = from && to && from <= to;
  const report = useMemo(() => (raw && valid ? build(raw, from, to) : null), [raw, from, to, valid]);

  if (error) return <Card style={{ padding: 18, color: 'var(--red-text)' }}>Couldn&apos;t load the report: {error}</Card>;
  if (!raw) return <div className={s.wrap}><Skeleton height={60} /><Skeleton height={110} /><Skeleton height={300} /></div>;

  const currencies = report ? Object.keys(report.series).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)) : [];
  const shownCurrency = currencies.includes(currency) ? currency : currencies[0] ?? 'UGX';
  const h = report?.health;

  return (
    <div className={s.wrap}>
      <div className={s.filters}>
        <div className={s.presets} role="group" aria-label="Quick date ranges">
          {presets().map((p) => (
            <button key={p.key} type="button" className={`${s.preset} ${p.from === from && p.to === to ? s.presetOn : ''}`} onClick={() => { setFrom(p.from); setTo(p.to); }}>{p.label}</button>
          ))}
        </div>
        <div className={s.dates}>
          <label>From <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></label>
          <label>To <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
        </div>
        <div className={s.exports}>
          <Button variant="secondary" disabled={!report} onClick={() => report && downloadCsv(report, from, to)}>Download spreadsheet</Button>
          <Button variant="secondary" disabled={!report} onClick={() => window.print()}>Print / Save as PDF</Button>
        </div>
      </div>

      <p className={s.printTitle}>Super Moms report · {valid ? `${longDate(from)} – ${longDate(to)}` : ''}</p>

      {!report ? <Card className={s.empty}>Pick a start date that is before the end date.</Card> : (
        <>
          {/* headline */}
          <div className={s.tiles}>
            <Card className={s.tile}><div className={s.tileLabel}>Paid to moms</div><div className={s.tileValue}><MoneyLines m={report.paid} /></div><div className={s.tileSub}>{report.paidCount} payments</div></Card>
            <Card className={s.tile}><div className={s.tileLabel}>Videos posted</div><div className={s.tileValue}>{report.posts}</div><div className={s.tileSub}>by {report.moms.length} moms</div></Card>
            <Card className={s.tile}><div className={s.tileLabel}>Views on those videos</div><div className={s.tileValue}>{compact(report.totals.views)}</div><div className={s.tileSub}>{compact(report.totals.likes)} likes</div></Card>
            <Card className={s.tile}><div className={s.tileLabel}>Cost per video</div><div className={s.tileValue}><MoneyLines m={report.perVideo} /></div>
              <div className={s.tileSub}>{report.totals.views ? `${moneyText(report.per1000)} per 1,000 views` : 'No views yet'}</div></Card>
          </div>

          {/* campaign performance */}
          <Card className={s.section}>
            <div className={s.sectionHead}><h2>Campaign performance</h2><span>Invitations sent and videos posted in this period · best first</span></div>
            {report.campaigns.length === 0 ? <p className={s.none}>No campaign activity in this period.</p> : (
              <div className={s.tableWrap}>
                <table className={s.table}>
                  <thead><tr><th>Campaign</th><th>Invited</th><th>Said yes</th><th>Posted</th><th>Views</th><th>Likes</th><th>Like rate</th><th>Paid out</th><th>Cost per video</th></tr></thead>
                  <tbody>
                    {report.campaigns.map((c) => (
                      <tr key={c.id}>
                        <td><b>{c.name}</b><span className={s.cellSub}>{c.country ? titleCase(c.country) : ''}</span></td>
                        <td data-label="Invited">{c.invited}</td><td data-label="Said yes">{c.saidYes}</td><td data-label="Posted">{c.posted}</td>
                        <td data-label="Views">{compact(c.views)}</td><td data-label="Likes">{compact(c.likes)}</td>
                        <td data-label="Like rate">{c.engagement == null ? '–' : `${(c.engagement * 100).toFixed(1)}%`}</td>
                        <td data-label="Paid out">{c.paid ? money(c.paid, c.currency) : '–'}</td>
                        <td data-label="Per video">{c.perVideo == null ? '–' : money(Math.round(c.perVideo), c.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <div className={s.two}>
            {/* money */}
            <Card className={s.section}>
              <div className={s.sectionHead}><h2>Money</h2>
                {currencies.length > 1 && (
                  <div className={s.curs} role="group" aria-label="Currency">
                    {currencies.map((c) => <button key={c} type="button" className={`${s.cur} ${c === shownCurrency ? s.curOn : ''}`} onClick={() => setCurrency(c)}>{c}</button>)}
                  </div>
                )}
              </div>
              <div className={s.moneyRows}>
                <div><span>Fees paid</span><b>{moneyText(report.fees)}</b></div>
                <div><span>Bonuses paid</span><b>{moneyText(report.bonuses)}</b></div>
                <div><span>Still to pay today</span><b>{moneyText(report.due)}</b></div>
              </div>
              <div className={s.chartTitle}>Paid out per {report.unit} · {shownCurrency}</div>
              {currencies.length === 0 ? <p className={s.none}>Nothing was paid in this period.</p> : <PayoutChart report={report} currency={shownCurrency} />}
            </Card>

            {/* results */}
            <Card className={s.section}>
              <div className={s.sectionHead}><h2>Results</h2><span>Latest numbers for videos posted in this period</span></div>
              <div className={s.results}>
                <div><b>{compact(report.totals.views)}</b><span>views</span></div>
                <div><b>{compact(report.totals.likes)}</b><span>likes</span></div>
                <div><b>{compact(report.totals.comments)}</b><span>comments</span></div>
                <div><b>{compact(report.totals.shares)}</b><span>shares</span></div>
              </div>
              <div className={s.chartTitle}>Top moms by views</div>
              {report.moms.length === 0 ? <p className={s.none}>No videos posted in this period.</p> : (
                <ol className={s.moms}>
                  {report.moms.slice(0, 5).map((m) => (
                    <li key={m.name}>
                      <Avatar name={m.name} size={30} />
                      <div className={s.momMain}>
                        <div className={s.momLine}><b>{m.name}</b><span>{compact(m.views)} views</span></div>
                        <div className={s.momBarTrack}><div className={s.momBar} style={{ width: `${(m.views / report.moms[0].views) * 100}%` }} /></div>
                        <div className={s.momSub}>{m.videos} video{m.videos === 1 ? '' : 's'} · {compact(m.likes)} likes · paid {moneyText(m.paid)}</div>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          </div>

          {/* programme health */}
          {h && (
            <Card className={s.section}>
              <div className={s.sectionHead}><h2>Programme health</h2><span>How smoothly the programme is running</span></div>
              <div className={s.health}>
                <div><b>{h.members}</b><span>Super Moms today</span><em>{h.activeMoms} took part in this period</em></div>
                <div><b>{pct(h.accepted, h.answered)}</b><span>say yes to invitations</span><em>{h.accepted} of {h.answered} who answered</em></div>
                <div><b>{pct(h.firstApproved, h.firstDrafts)}</b><span>drafts approved first time</span><em>{h.firstApproved} of {h.firstDrafts} first drafts</em></div>
                <div><b>{pct(h.onTime, h.posted)}</b><span>posted on time</span><em>{h.onTime} of {h.posted} videos</em></div>
                <div><b>{h.waitHours == null ? '–' : h.waitHours < 24 ? `${Math.round(h.waitHours)} h` : `${(h.waitHours / 24).toFixed(1)} days`}</b><span>average wait for a review</span><em>from draft sent to decision</em></div>
              </div>
            </Card>
          )}
          <p className={s.foot}>Report made {shortDate(new Date().toISOString())} {new Date().getFullYear()} from Lumio Super Moms.{admin.demo ? ' Sample data.' : ''}</p>
        </>
      )}
    </div>
  );
}

/* ---------- two reports on one page: creators (all of Lumio) and Super Moms campaigns ---------- */
function ReportTabs({ admin }: { admin: AdminProfile }) {
  const [tab, setTab] = useState<'creators' | 'sm'>(() =>
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('tab') === 'sm' ? 'sm' : 'creators');
  const pick = (t: 'creators' | 'sm') => {
    setTab(t);
    const u = new URL(window.location.href);
    u.searchParams.set('tab', t);
    window.history.replaceState(null, '', u);
  };
  return (
    <div className={s.wrap}>
      <div className={s.tabs} role="tablist" aria-label="Which report">
        <button type="button" role="tab" aria-selected={tab === 'creators'} className={`${s.tabBtn} ${tab === 'creators' ? s.tabOn : ''}`} onClick={() => pick('creators')}>Creators</button>
        <button type="button" role="tab" aria-selected={tab === 'sm'} className={`${s.tabBtn} ${tab === 'sm' ? s.tabOn : ''}`} onClick={() => pick('sm')}>Super Moms campaigns</button>
      </div>
      {tab === 'creators' ? <CreatorsReport admin={admin} /> : <Reports admin={admin} />}
    </div>
  );
}

export default function ReportsPage() {
  return (
    <AdminShell section="reports" title="Reports" sub="Creators' Lumio videos, and Super Moms money and results, for any dates you choose.">
      {(admin) => <ReportTabs admin={admin} />}
    </AdminShell>
  );
}
