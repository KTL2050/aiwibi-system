'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AdminShell } from '@/components/admin/AdminShell';
import { Avatar, Button, Card, Pill, Skeleton, StarIcon } from '@/components/ui';
import { pickPhoto } from '@/lib/photo';
import { getSupabase } from '@/lib/supabase';
import { titleCase, type AdminProfile } from '@/lib/useAdmin';
import { ProfilePanel, type PanelMember } from '../members/ProfilePanel';
import s from './page.module.css';

/*
  Rewards (it replaces the old Lumio admin Rewards page): the points moms hold,
  their reward requests (mark delivered, or restore the points), the reward
  catalogue (turn a reward on or off, or remove it) and the top creators by points.
  Adding a reward and editing its title, points or photo stay on the old Settings
  page until the new Settings is built.

  Points work exactly as on the moms' Rewards page: 100 points for every different
  video link she submitted (links and hashtag videos), minus the points of her
  requests that weren't cancelled.
*/

const POINTS_PER_LINK = 100;
const SETTINGS_REWARDS = '/Adminsettings?section=rewards';

interface RMom {
  id: string; full_name: string | null; email: string | null; country: string | null; brand: string | null;
  created_at: string; avatar_url: string | null; photo: string | null; member?: PanelMember; platforms?: string[];
}
interface RReward { id: string; title: string; image_url: string | null; points_cost: number; is_active: boolean; country: string | null; brand: string | null; created_at: string }
type RStatus = 'Processing' | 'Delivered' | 'Cancelled';
interface RRedemption { id: string; user_id: string; reward_id: string | null; reward_title: string | null; points_cost: number; status: RStatus | string; redeemed_at: string }
export interface RewardsRaw { moms: RMom[]; links: { user_id: string; video_url: string | null }[]; rewards: RReward[]; redemptions: RRedemption[] }

const full = (n: number) => new Intl.NumberFormat('en-UG').format(n);
const date = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const normalizeUrl = (u: string | null) => (u ? u.split('?')[0].replace(/\/$/, '').toLowerCase() : '');

async function loadRaw(): Promise<RewardsRaw> {
  const sb = getSupabase();
  const [p, m, soc, links, rewards, red] = await Promise.all([
    sb.from('profiles').select('id, full_name, email, country, brand, created_at, avatar_url').eq('role', 'mother'),
    sb.from('sm_members').select('user_id, level, upgraded_at, downgraded_at'),
    sb.from('social_accounts').select('user_id, platform, avatar_url'),
    sb.from('submitted_content').select('user_id, video_url').limit(10000),
    sb.from('rewards').select('id, title, image_url, points_cost, is_active, country, brand, created_at').order('created_at', { ascending: false }),
    sb.from('reward_redemptions').select('id, user_id, reward_id, reward_title, points_cost, status, redeemed_at').order('redeemed_at', { ascending: false }),
  ]);
  for (const r of [p, links, rewards, red]) if (r.error) throw r.error;
  const members = new Map(((m.data ?? []) as (PanelMember & { user_id: string })[]).map((x) => [x.user_id, x]));
  const accounts = (soc.data ?? []) as { user_id: string; platform: string; avatar_url: string | null }[];
  const moms = ((p.data ?? []) as RMom[]).map((x) => {
    const own = accounts.filter((a) => a.user_id === x.id);
    return { ...x, photo: pickPhoto(x.avatar_url, own), member: members.get(x.id), platforms: [...new Set(own.map((a) => a.platform))] };
  });
  return { moms, links: links.data ?? [], rewards: (rewards.data ?? []) as RReward[], redemptions: (red.data ?? []) as RRedemption[] };
}

type Show = 'waiting' | 'Delivered' | 'Cancelled' | 'all';
type Ask = { kind: 'restore' | 'remove'; id: string } | null;

function Rewards({ admin }: { admin: AdminProfile }) {
  const [raw, setRaw] = useState<RewardsRaw | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [country, setCountry] = useState('all');
  const [show, setShow] = useState<Show>('waiting');
  const [search, setSearch] = useState('');
  const [onOff, setOnOff] = useState<'all' | 'on' | 'off'>('all');
  const [ask, setAsk] = useState<Ask>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const demo = !!admin.demo;

  const load = useCallback(async () => {
    try {
      setRaw((process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SM_PREVIEW === '1') && admin.demo
        ? (await import('@/demo/rewards')).demoRewards() : await loadRaw());
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load rewards'); }
  }, [admin.demo]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load() sets state after the request returns
    load();
  }, [load]);

  const v = useMemo(() => {
    if (!raw) return null;
    const moms = raw.moms.filter((x) => country === 'all' || x.country === country);
    const byId = new Map(moms.map((x) => [x.id, x]));
    const linkSets = new Map<string, Set<string>>();
    for (const l of raw.links) {
      if (!byId.has(l.user_id)) continue;
      if (!linkSets.has(l.user_id)) linkSets.set(l.user_id, new Set());
      linkSets.get(l.user_id)!.add(normalizeUrl(l.video_url));
    }
    const reds = raw.redemptions.filter((r) => byId.has(r.user_id));
    const spent = new Map<string, number>();
    for (const r of reds) if (r.status !== 'Cancelled') spent.set(r.user_id, (spent.get(r.user_id) ?? 0) + Number(r.points_cost ?? 0));
    const board = moms
      .map((x) => ({ mom: x, points: (linkSets.get(x.id)?.size ?? 0) * POINTS_PER_LINK - (spent.get(x.id) ?? 0), links: linkSets.get(x.id)?.size ?? 0 }))
      .sort((a, b) => b.points - a.points);
    const rewards = raw.rewards.filter((r) => country === 'all' || r.country === country);
    const live = reds.filter((r) => r.status !== 'Cancelled');
    return {
      byId, board, rewards,
      reds,
      tiles: {
        points: board.reduce((a, b) => a + b.points, 0),
        redeemed: live.length,
        waiting: live.filter((r) => r.status !== 'Delivered').length,
        rewards: rewards.length, rewardsOn: rewards.filter((r) => r.is_active).length,
      },
    };
  }, [raw, country]);

  if (error) return <Card style={{ padding: 18, color: 'var(--red-text)' }}>Couldn&apos;t load rewards: {error}</Card>;
  if (!raw || !v) return <div className={s.wrap}><Skeleton height={44} /><Skeleton height={100} /><Skeleton height={300} /></div>;

  const nameOf = (id: string) => { const m = v.byId.get(id); return titleCase(m?.full_name || m?.email || 'Creator'); };
  const isWaiting = (r: RRedemption) => r.status !== 'Delivered' && r.status !== 'Cancelled';
  const reds = v.reds.filter((r) => show === 'all' || (show === 'waiting' ? isWaiting(r) : r.status === show));
  const q = search.trim().toLowerCase();
  const rewards = v.rewards.filter((r) => (onOff === 'all' || (onOff === 'on') === r.is_active) && (!q || r.title.toLowerCase().includes(q)));
  const manyPlaces = admin.countries.length > 1 || admin.brands.length > 1;

  // Changes: saved to the database (sample mode: on this screen only), then shown.
  const change = async (key: string, run: () => PromiseLike<{ error: { message: string } | null }>, apply: (r: RewardsRaw) => RewardsRaw, done: string) => {
    setBusy(key); setNote(null);
    try {
      if (!demo) { const { error: e } = await run(); if (e) throw new Error(e.message); }
      setRaw((r) => (r ? apply(r) : r));
      setNote({ ok: true, text: done });
      setAsk(null);
    } catch (e) {
      setNote({ ok: false, text: `Couldn't save: ${e instanceof Error ? e.message : 'please try again'}` });
    } finally { setBusy(null); }
  };
  const setStatus = (r: RRedemption, status: RStatus, done: string) => change(r.id,
    () => getSupabase().from('reward_redemptions').update({ status }).eq('id', r.id),
    (x) => ({ ...x, redemptions: x.redemptions.map((y) => (y.id === r.id ? { ...y, status } : y)) }), done);
  const toggle = (r: RReward) => change(r.id,
    () => getSupabase().from('rewards').update({ is_active: !r.is_active }).eq('id', r.id),
    (x) => ({ ...x, rewards: x.rewards.map((y) => (y.id === r.id ? { ...y, is_active: !r.is_active } : y)) }),
    r.is_active ? `"${r.title}" is turned off. Moms no longer see it.` : `"${r.title}" is on. Moms can request it.`);
  const remove = (r: RReward) => change(r.id,
    () => getSupabase().from('rewards').delete().eq('id', r.id),
    (x) => ({ ...x, rewards: x.rewards.filter((y) => y.id !== r.id) }),
    `"${r.title}" was removed from the catalogue.`);

  const profileMom = profileId ? v.byId.get(profileId) : null;

  return (
    <div className={s.wrap}>
      {admin.countries.length > 1 && (
        <div className={s.filters}>
          <select className={s.select} value={country} onChange={(e) => setCountry(e.target.value)} aria-label="Country">
            <option value="all">All countries</option>
            {admin.countries.map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}
          </select>
        </div>
      )}

      <div className={s.tiles}>
        <Card className={s.tile}><div className={s.tileLabel}>Points moms hold</div><div className={s.tileValue}>{full(v.tiles.points)}</div><div className={s.tileSub}>100 per video link, minus rewards</div></Card>
        <Card className={s.tile}><div className={s.tileLabel}>Rewards requested</div><div className={s.tileValue}>{full(v.tiles.redeemed)}</div><div className={s.tileSub}>all time, not counting restored</div></Card>
        <Card className={`${s.tile} ${v.tiles.waiting ? s.tileHot : ''}`}><div className={s.tileLabel}>Waiting to deliver</div><div className={s.tileValue}>{full(v.tiles.waiting)}</div><div className={s.tileSub}>mark them delivered below</div></Card>
        <Card className={s.tile}><div className={s.tileLabel}>Rewards in the catalogue</div><div className={s.tileValue}>{full(v.tiles.rewards)}</div><div className={s.tileSub}>{v.tiles.rewardsOn} on, {v.tiles.rewards - v.tiles.rewardsOn} off</div></Card>
      </div>

      {note && <p role="status" className={note.ok ? s.ok : s.bad}>{note.text}</p>}

      {/* reward requests */}
      <Card className={s.section}>
        <div className={s.sectionHead}>
          <h2>Reward requests</h2>
          <div className={s.segs} role="group" aria-label="Which requests">
            {([['waiting', 'Waiting'], ['Delivered', 'Delivered'], ['Cancelled', 'Points restored'], ['all', 'All']] as const).map(([k, l]) => (
              <button key={k} type="button" aria-pressed={show === k} className={`${s.seg} ${show === k ? s.segOn : ''}`} onClick={() => setShow(k)}>
                {l}{k === 'waiting' && v.tiles.waiting > 0 && <span className={s.count}>{v.tiles.waiting}</span>}
              </button>
            ))}
          </div>
        </div>
        {reds.length === 0 ? <p className={s.none}>{show === 'waiting' ? 'Nothing waiting. Every reward has been delivered.' : 'No requests here.'}</p> : (
          <div className={s.list}>
            {reds.map((r) => {
              const asking = ask?.kind === 'restore' && ask.id === r.id;
              const m = v.byId.get(r.user_id);
              return (
                <div key={r.id} className={s.row}>
                  <button type="button" className={s.who} onClick={() => setProfileId(r.user_id)}>
                    <Avatar name={nameOf(r.user_id)} size={36} photo={m?.photo} />
                    <span><b>{nameOf(r.user_id)}</b><em>{m?.country ? titleCase(m.country) : ''}</em></span>
                  </button>
                  <div className={s.what}><b>{r.reward_title || 'Reward'}</b><em>{full(Number(r.points_cost ?? 0))} pts · {date(r.redeemed_at)}</em></div>
                  <div className={s.state}>
                    {r.status === 'Delivered' ? <Pill tone="green">Delivered</Pill> : r.status === 'Cancelled' ? <Pill tone="grey">Points restored</Pill> : <Pill tone="amber">Waiting</Pill>}
                  </div>
                  <div className={s.actions}>
                    {isWaiting(r) && <Button className={s.small} disabled={busy === r.id} onClick={() => setStatus(r, 'Delivered', `${r.reward_title || 'Reward'} for ${nameOf(r.user_id)} is marked delivered.`)}>Mark delivered</Button>}
                    {r.status !== 'Cancelled' && !asking && <Button variant="secondary" className={s.small} disabled={busy === r.id} onClick={() => setAsk({ kind: 'restore', id: r.id })}>Restore points</Button>}
                  </div>
                  {asking && (
                    <div className={s.confirm}>
                      <div className={s.confirmTitle}>Give {full(Number(r.points_cost ?? 0))} points back to {nameOf(r.user_id)}?</div>
                      <p className={s.confirmText}>
                        This cancels her request for {r.reward_title || 'this reward'} and the points go back into her balance.
                        {r.status === 'Delivered' && <> <b>It was already marked delivered.</b> Only do this if the item never reached her.</>}
                      </p>
                      <div className={s.confirmActions}>
                        <Button variant="secondary" className={s.small} disabled={busy === r.id} onClick={() => setAsk(null)}>Cancel</Button>
                        <Button className={s.small} disabled={busy === r.id} onClick={() => setStatus(r, 'Cancelled', `${full(Number(r.points_cost ?? 0))} points are back with ${nameOf(r.user_id)}.`)}>
                          {busy === r.id ? 'Saving…' : 'Yes, restore points'}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <div className={s.two}>
        {/* catalogue */}
        <Card className={s.section}>
          <div className={s.sectionHead}>
            <h2>Reward catalogue</h2>
            <a className={s.addLink} href={SETTINGS_REWARDS}>+ Add or edit rewards ↗</a>
          </div>
          <div className={s.tools}>
            <input className={s.search} type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search rewards" aria-label="Search rewards" />
            <select className={s.select} value={onOff} onChange={(e) => setOnOff(e.target.value as 'all' | 'on' | 'off')} aria-label="On or off">
              <option value="all">On and off</option><option value="on">On</option><option value="off">Off</option>
            </select>
          </div>
          {rewards.length === 0 ? <p className={s.none}>{v.rewards.length ? 'No rewards match.' : 'No rewards yet. Add one on the Settings page.'}</p> : (
            <div className={s.list}>
              {rewards.map((r) => {
                const asking = ask?.kind === 'remove' && ask.id === r.id;
                return (
                  <div key={r.id} className={`${s.row} ${s.rewardRow}`}>
                    <div className={s.thumb} style={r.image_url ? { backgroundImage: `url("${r.image_url}")` } : undefined} aria-hidden="true">{r.image_url ? '' : '🎁'}</div>
                    <div className={s.what}>
                      <b className={r.is_active ? '' : s.offText}>{r.title}</b>
                      <em>{full(r.points_cost)} pts{manyPlaces ? ` · ${[r.country, r.brand].filter(Boolean).map((x) => titleCase(x!)).join(' · ')}` : ''}</em>
                    </div>
                    <div className={s.actions}>
                      <label className={s.switch}>
                        <input type="checkbox" role="switch" checked={r.is_active} disabled={busy === r.id} onChange={() => toggle(r)} aria-label={`${r.title}: ${r.is_active ? 'on' : 'off'}`} />
                        <span aria-hidden="true" /> {r.is_active ? 'On' : 'Off'}
                      </label>
                      {!asking && <button type="button" className={s.removeBtn} disabled={busy === r.id} onClick={() => setAsk({ kind: 'remove', id: r.id })}>Remove</button>}
                    </div>
                    {asking && (
                      <div className={s.confirm}>
                        <div className={s.confirmTitle}>Remove {r.title} for good?</div>
                        <p className={s.confirmText}>
                          It leaves the catalogue and can&apos;t be brought back; you&apos;d have to add it again. Requests already made for it stay on the list above.
                          To hide it for a while instead, turn it off.
                        </p>
                        <div className={s.confirmActions}>
                          <Button variant="secondary" className={s.small} disabled={busy === r.id} onClick={() => setAsk(null)}>Cancel</Button>
                          <Button className={s.small} style={{ background: 'var(--red-text)' }} disabled={busy === r.id} onClick={() => remove(r)}>{busy === r.id ? 'Removing…' : 'Yes, remove'}</Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* top creators by points */}
        <Card className={s.section}>
          <div className={s.sectionHead}><h2>Top creators by points</h2><span>points she can spend now</span></div>
          {v.board.length === 0 ? <p className={s.none}>No creators yet.</p> : (
            <ol className={s.board}>
              {v.board.slice(0, 8).map((b, i) => (
                <li key={b.mom.id}>
                  <span className={`${s.rank} ${i < 3 ? s[`medal${i}`] : ''}`}>{i + 1}</span>
                  <button type="button" className={s.who} onClick={() => setProfileId(b.mom.id)}>
                    <Avatar name={nameOf(b.mom.id)} size={34} photo={b.mom.photo} />
                    <span><b>{nameOf(b.mom.id)}{b.mom.member?.level === 'super_mom' && !b.mom.member.downgraded_at && <> <StarIcon size={11} color="var(--marigold-deep)" /></>}</b><em>{b.links} video link{b.links === 1 ? '' : 's'}</em></span>
                  </button>
                  <span className={s.pts}>{full(b.points)}<small> pts</small></span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>

      <p className={s.foot}>Points: 100 for every different video link a mom submitted (links and hashtag videos), minus rewards she requested that weren&apos;t restored. The same numbers moms see on their Rewards page.{demo ? ' Sample data: changes stay on this screen.' : ''}</p>

      {profileMom && (
        <ProfilePanel creator={profileMom} member={profileMom.member} platforms={profileMom.platforms ?? []} demo={demo} onClose={() => setProfileId(null)} />
      )}
    </div>
  );
}

export default function RewardsPage() {
  return (
    <AdminShell section="rewards" title="Rewards" sub="Deliver the rewards moms ask for, and keep the catalogue up to date.">
      {(admin) => <Rewards admin={admin} />}
    </AdminShell>
  );
}
