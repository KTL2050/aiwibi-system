'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Avatar, Button, Card, Skeleton, StarIcon } from '@/components/ui';
import { loadCreators, type DashRaw, type DashRow } from '@/lib/lumioCreators';
import { titleCase, type AdminProfile } from '@/lib/useAdmin';
import { ProfilePanel } from '../members/ProfilePanel';
import s from './page.module.css';

/*
  The Creators report (it replaces the old Lumio admin Reports page): Lumio videos
  posted in the chosen dates, ranked by creator. Only Lumio videos count, meaning
  links moms submitted and brand-hashtag videos; personal videos never do.
  Numbers are each video's latest, from Lumio's nightly check.
*/

type Segment = 'all' | 'super' | 'basic';
type Plat = 'all' | 'tiktok' | 'instagram';
const DAY = 86400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const compact = (n: number) => new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
const full = (n: number) => new Intl.NumberFormat('en-UG').format(n);
const eng = (r: DashRow) => Number(r.likes ?? 0) + Number(r.comments ?? 0) + Number(r.shares ?? 0);
const longDate = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const ALL_TIME = '2020-01-01';

function presets() {
  const today = new Date();
  const y = today.getUTCFullYear(); const m = today.getUTCMonth();
  const t = iso(today);
  return [
    { key: 'today', label: 'Today', from: t, to: t },
    { key: 'yesterday', label: 'Yesterday', from: iso(new Date(today.getTime() - DAY)), to: iso(new Date(today.getTime() - DAY)) },
    { key: '7', label: 'Last 7 days', from: iso(new Date(today.getTime() - 6 * DAY)), to: t },
    { key: 'month', label: 'This month', from: iso(new Date(Date.UTC(y, m, 1))), to: t },
    { key: '30', label: 'Last 30 days', from: iso(new Date(today.getTime() - 29 * DAY)), to: t },
    { key: 'year', label: 'This year', from: `${y}-01-01`, to: t },
    { key: 'all', label: 'All time', from: ALL_TIME, to: t },
  ];
}

interface Row {
  id: string; name: string; level: 'super' | 'basic'; country: string | null; photo: string | null;
  videos: number; views: number; likes: number; comments: number; shares: number; engagements: number;
  top: DashRow | null;
}

function build(raw: DashRaw, from: string, to: string, segment: Segment, platform: Plat, country: string, brand: string) {
  const moms = new Map(raw.moms
    .filter((x) => (segment === 'all' || x.level === segment) && (country === 'all' || x.country === country) && (brand === 'all' || x.brand === brand))
    .map((x) => [x.id, x]));
  const videos = raw.now.filter((r) => {
    const day = r.published_at?.slice(0, 10);
    return moms.has(r.user_id) && raw.lumio.has(r.post_id) && (platform === 'all' || r.platform === platform) && !!day && day >= from && day <= to;
  });
  const by = new Map<string, Row>();
  for (const r of videos) {
    const m = moms.get(r.user_id)!;
    let row = by.get(m.id);
    if (!row) {
      row = { id: m.id, name: titleCase(m.full_name || m.email || 'Creator'), level: m.level, country: m.country, photo: m.photo,
        videos: 0, views: 0, likes: 0, comments: 0, shares: 0, engagements: 0, top: null };
      by.set(m.id, row);
    }
    row.videos++;
    row.views += Number(r.views ?? 0); row.likes += Number(r.likes ?? 0);
    row.comments += Number(r.comments ?? 0); row.shares += Number(r.shares ?? 0); row.engagements += eng(r);
    if (!row.top || Number(r.views ?? 0) > Number(row.top.views ?? 0)) row.top = r;
  }
  const rows = [...by.values()].sort((a, b) => b.views - a.views || b.engagements - a.engagements);
  const views = rows.reduce((a, r) => a + r.views, 0);
  const engagements = rows.reduce((a, r) => a + r.engagements, 0);
  return { rows, videos: videos.length, views, engagements };
}

const platName = (p: string) => (p === 'tiktok' ? 'TikTok' : p === 'instagram' ? 'Instagram' : p);

function downloadCsv(rows: Row[], title: string, from: string, to: string) {
  const q = (v: string | number | null) => { const t = v == null ? '' : String(v); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const lines: (string | number | null)[][] = [
    [title, `${from} to ${to}`],
    ['Counts only Lumio videos: links moms submitted and brand-hashtag videos.'],
    [],
    ['Rank', 'Creator', 'Level', 'Country', 'Lumio videos', 'Views', 'Likes', 'Comments', 'Shares', 'Engagements', 'Top video', 'Top video views'],
    ...rows.map((r, i) => [i + 1, r.name, r.level === 'super' ? 'Super Mom' : 'Basic creator', r.country ? titleCase(r.country) : '',
      r.videos, r.views, r.likes, r.comments, r.shares, r.engagements, r.top?.url ?? '', r.top ? Number(r.top.views ?? 0) : '']),
  ];
  const csv = '﻿' + lines.map((l) => l.map(q).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `lumio-creators-report_${from}_to_${to}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function CreatorsReport({ admin }: { admin: AdminProfile }) {
  const [raw, setRaw] = useState<DashRaw | null>(null);
  const [error, setError] = useState<string | null>(null);
  const initial = presets()[4];
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [segment, setSegment] = useState<Segment>('all');
  const [platform, setPlatform] = useState<Plat>('all');
  const [country, setCountry] = useState('all');
  const [brand, setBrand] = useState('all');
  const [top, setTop] = useState('10');
  const [profileId, setProfileId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRaw((process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SM_PREVIEW === '1') && admin.demo
        ? (await import('@/demo/dashboard')).demoDashboard() : await loadCreators());
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load the report'); }
  }, [admin.demo]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load() sets state after the request returns
    load();
  }, [load]);

  const valid = !!from && !!to && from <= to;
  const r = useMemo(() => (raw && valid ? build(raw, from, to, segment, platform, country, brand) : null), [raw, valid, from, to, segment, platform, country, brand]);

  if (error) return <Card style={{ padding: 18, color: 'var(--red-text)' }}>Couldn&apos;t load the report: {error}</Card>;
  if (!raw) return <div className={s.wrap}><Skeleton height={60} /><Skeleton height={110} /><Skeleton height={300} /></div>;

  const shown = r ? (top === 'all' ? r.rows : r.rows.slice(0, Number(top))) : [];
  const segName = segment === 'super' ? 'Super Moms' : segment === 'basic' ? 'Basic creators' : 'creators';
  const title = `${top === 'all' ? 'All' : `Top ${top}`} ${segName}${platform === 'all' ? '' : ` on ${platName(platform)}`}`;
  const range = from === ALL_TIME ? 'All time' : `${longDate(from)} – ${longDate(to)}`;
  const profileMom = profileId ? raw.moms.find((x) => x.id === profileId) : null;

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
      </div>
      <div className={s.filters}>
        <div className={s.presets} role="group" aria-label="Which creators">
          {([['all', 'All creators'], ['super', 'Super Moms'], ['basic', 'Basic creators']] as const).map(([k, l]) => (
            <button key={k} type="button" className={`${s.preset} ${segment === k ? s.presetOn : ''}`} aria-pressed={segment === k} onClick={() => setSegment(k)}>
              {k === 'super' && <StarIcon size={12} color={segment === k ? 'var(--marigold-deep)' : 'currentColor'} />} {l}
            </button>
          ))}
        </div>
        <select className={s.select} value={platform} onChange={(e) => setPlatform(e.target.value as Plat)} aria-label="Platform">
          <option value="all">All platforms</option><option value="tiktok">TikTok</option><option value="instagram">Instagram</option>
        </select>
        {admin.countries.length > 1 && (
          <select className={s.select} value={country} onChange={(e) => setCountry(e.target.value)} aria-label="Country">
            <option value="all">All countries</option>
            {admin.countries.map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}
          </select>
        )}
        {admin.brands.length > 1 && (
          <select className={s.select} value={brand} onChange={(e) => setBrand(e.target.value)} aria-label="Brand">
            <option value="all">All brands</option>
            {admin.brands.map((b) => <option key={b} value={b}>{titleCase(b)}</option>)}
          </select>
        )}
        <select className={s.select} value={top} onChange={(e) => setTop(e.target.value)} aria-label="How many creators">
          <option value="5">Top 5 creators</option><option value="10">Top 10 creators</option><option value="15">Top 15 creators</option><option value="all">All creators</option>
        </select>
        <div className={s.exports}>
          <Button variant="secondary" disabled={!r || !r.rows.length} onClick={() => r && downloadCsv(top === 'all' ? r.rows : shown, title, from, to)}>Download spreadsheet</Button>
          <Button variant="secondary" disabled={!r} onClick={() => window.print()}>Print / Save as PDF</Button>
        </div>
      </div>

      <p className={s.printTitle}>Lumio creators report · {title} · {range}</p>

      {!r ? <Card className={s.empty}>Pick a start date that is before the end date.</Card> : (
        <>
          <div className={s.tiles}>
            <Card className={s.tile}><div className={s.tileLabel}>Creators who posted</div><div className={s.tileValue}>{full(r.rows.length)}</div><div className={s.tileSub}>{segName}</div></Card>
            <Card className={s.tile}><div className={s.tileLabel}>Lumio videos posted</div><div className={s.tileValue}>{full(r.videos)}</div><div className={s.tileSub}>{range}</div></Card>
            <Card className={s.tile}><div className={s.tileLabel}>Views</div><div className={s.tileValue}>{compact(r.views)}</div><div className={s.tileSub}>{full(r.views)} in total</div></Card>
            <Card className={s.tile}><div className={s.tileLabel}>Engagements</div><div className={s.tileValue}>{compact(r.engagements)}</div><div className={s.tileSub}>likes, comments and shares</div></Card>
          </div>

          <Card className={s.section}>
            <div className={s.sectionHead}><h2>{title}</h2><span>ranked by views · click a creator to see her videos</span></div>
            {shown.length === 0 ? <p className={s.none}>No Lumio videos posted by {segName} in these dates.</p> : (
              <table className={`${s.table} ${s.creatorsTable}`}>
                <thead><tr><th>#</th><th>Creator</th><th>Lumio videos</th><th>Views</th><th>Engagements</th><th>Top video</th></tr></thead>
                <tbody>
                  {shown.map((c, i) => (
                    <tr key={c.id}>
                      <td data-label="Rank" className={s.rankCell}>{i + 1}</td>
                      <td data-label="Creator">
                        <button type="button" className={s.who} onClick={() => setProfileId(c.id)}>
                          <Avatar name={c.name} size={32} photo={c.photo} />
                          <span><b>{c.name}</b>{c.level === 'super' && <StarIcon size={12} color="var(--marigold-deep)" />}<em>{c.country ? titleCase(c.country) : ''}</em></span>
                        </button>
                      </td>
                      <td data-label="Lumio videos">{full(c.videos)}</td>
                      <td data-label="Views">{full(c.views)}</td>
                      <td data-label="Engagements">{full(c.engagements)}</td>
                      <td data-label="Top video">
                        {c.top?.url
                          ? <a className={s.topLink} href={c.top.url} target="_blank" rel="noopener noreferrer">{compact(Number(c.top.views ?? 0))} views · {platName(c.top.platform)} ↗</a>
                          : c.top ? `${compact(Number(c.top.views ?? 0))} views` : '–'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </>
      )}

      <p className={s.foot}>Counts only Lumio videos (links moms submitted and brand-hashtag videos) posted in the chosen dates, with each video&apos;s latest numbers from Lumio&apos;s nightly check.{admin.demo ? ' Sample data.' : ''}</p>

      {profileMom && (
        <ProfilePanel creator={profileMom} member={profileMom.member} platforms={profileMom.platforms ?? []} demo={admin.demo} onClose={() => setProfileId(null)} />
      )}
    </div>
  );
}
