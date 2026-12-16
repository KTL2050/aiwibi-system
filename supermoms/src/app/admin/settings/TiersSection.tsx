'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button, Card, Skeleton } from '@/components/ui';
import { getSupabase } from '@/lib/supabase';
import { errText, uploadImage, type Note, type Scope } from './shared';
import s from './settings.module.css';

/*
  Points & tiers: each country + brand has its own Bronze, Silver and Gold (points
  needed, the reward, a photo), shown on the moms' Rewards page. The superadmin also
  sets each brand's hashtag: videos with it in the caption count like a submitted link.
*/

interface Tier { key: string; name: string; min_points: number | null; reward_title: string | null; image_url: string | null }
interface Draft { points: string; reward: string; photo: string | null; file: File | null }
interface HashtagRow { key: string; name: string; hashtag: string | null; hashtag_since: string | null; hashtag_visible: boolean | null }

const KEYS = ['bronze', 'silver', 'gold'] as const;
const DOT: Record<string, string> = { bronze: '#b87333', silver: '#9aa4ad', gold: '#dd9328' };
const NAME: Record<string, string> = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold' };

export function TiersSection({ scope, scopeLabel, isSuper, demo }: { scope: Scope; scopeLabel: string; isSuper: boolean; demo: boolean }) {
  const [drafts, setDrafts] = useState<Record<string, Draft> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);

  const load = useCallback(async () => {
    setDrafts(null); setError(null); setNote(null);
    try {
      const rows: Tier[] = (process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SM_PREVIEW === '1') && demo
        ? (await import('@/demo/settings')).demoTiers(scope.country, scope.brand)
        : await (async () => {
          const { data, error: e } = await getSupabase().from('tiers').select('key, name, min_points, reward_title, image_url')
            .eq('country', scope.country).eq('brand', scope.brand).order('sort_order');
          if (e) throw e;
          return (data ?? []) as Tier[];
        })();
      const by = new Map(rows.map((t) => [t.key, t]));
      setDrafts(Object.fromEntries(KEYS.map((k) => {
        const t = by.get(k);
        return [k, { points: t?.min_points != null ? String(t.min_points) : '', reward: t?.reward_title ?? '', photo: t?.image_url ?? null, file: null }];
      })));
    } catch (e) { setError(errText(e)); }
  }, [scope.country, scope.brand, demo]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load() sets state after the request returns
    load();
  }, [load]);

  const set = (k: string, patch: Partial<Draft>) => setDrafts((d) => (d ? { ...d, [k]: { ...d[k], ...patch } } : d));

  const save = async () => {
    if (!drafts) return;
    const pts = KEYS.map((k) => Number(drafts[k].points));
    if (KEYS.some((k) => drafts[k].points.trim() === '') || pts.some((p) => !Number.isFinite(p) || p < 0)) { setNote({ ok: false, text: 'Give every tier the points needed (0 or more).' }); return; }
    if (!(pts[0] < pts[1] && pts[1] < pts[2])) { setNote({ ok: false, text: 'Silver needs more points than Bronze, and Gold more than Silver.' }); return; }
    setBusy(true); setNote(null);
    try {
      for (const k of KEYS) {
        const d = drafts[k];
        const update: Record<string, unknown> = { min_points: Number(d.points), reward_title: d.reward.trim() };
        if (d.file) update.image_url = await uploadImage(d.file, demo, `tier-${k}-`);
        if (!demo) {
          const { data, error: e } = await getSupabase().from('tiers').update(update).eq('key', k).eq('country', scope.country).eq('brand', scope.brand).select('key');
          if (e) throw e;
          if (!data?.length) throw new Error(`There is no ${NAME[k]} tier for ${scopeLabel} yet.`);
        }
      }
      setNote({ ok: true, text: `Tiers saved for ${scopeLabel}. Moms see them on their Rewards page.` });
      if (!demo) await load(); else setDrafts((d) => d && Object.fromEntries(Object.entries(d).map(([k, v]) => [k, { ...v, file: null }])));
    } catch (e) { setNote({ ok: false, text: `Couldn't save: ${errText(e)}` }); }
    finally { setBusy(false); }
  };

  return (
    <>
      <Card className={s.panel}>
        <div className={s.panelHead}>
          <div><h2>Ambassador tiers</h2><p>Points needed, the reward and a photo for each tier in {scopeLabel}. Moms see these on their Rewards page.</p></div>
        </div>
        {error ? <p className={s.bad}>Couldn&apos;t load the tiers: {error}</p> : !drafts ? <Skeleton height={260} /> : (
          <>
            <div className={s.tierGrid}>
              {KEYS.map((k) => {
                const d = drafts[k];
                return (
                  <div key={k} className={s.tierCard}>
                    <div className={s.tierName}><span style={{ background: DOT[k] }} />{NAME[k]}</div>
                    <label className={s.photoPick}>
                      {d.photo ? <i className={s.pic} style={{ backgroundImage: `url("${d.photo}")` }} /> : <span>+ Add a photo</span>}
                      <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => {
                        const f = e.target.files?.[0]; e.target.value = '';
                        if (f) set(k, { file: f, photo: URL.createObjectURL(f) });
                      }} aria-label={`${NAME[k]} tier photo`} />
                    </label>
                    {d.file && <em className={s.hint}>New photo, saved when you click Save tiers</em>}
                    <label className={s.field}>Points needed<input type="number" min={0} inputMode="numeric" value={d.points} onChange={(e) => set(k, { points: e.target.value })} /></label>
                    <label className={s.field}>Reward<input value={d.reward} maxLength={80} placeholder="e.g. T-shirt" onChange={(e) => set(k, { reward: e.target.value })} /></label>
                  </div>
                );
              })}
            </div>
            {note && <p role="status" className={note.ok ? s.ok : s.bad}>{note.text}</p>}
            <div className={s.saveBar}>
              <Button variant="secondary" className={s.small} disabled={busy} onClick={load}>Undo changes</Button>
              <Button className={s.small} disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save tiers'}</Button>
            </div>
          </>
        )}
      </Card>
      {isSuper && <HashtagPanel demo={demo} />}
    </>
  );
}

/* ---------- superadmin: each brand's hashtag ---------- */
function HashtagPanel({ demo }: { demo: boolean }) {
  const [rows, setRows] = useState<(HashtagRow & { tag: string; since: string; visible: boolean })[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<Note>(null);

  useEffect(() => {
    (async () => {
      try {
        const data: HashtagRow[] = (process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SM_PREVIEW === '1') && demo ? (await import('@/demo/settings')).demoBrands() : await (async () => {
          const { data: d, error: e } = await getSupabase().from('brands').select('key, name, hashtag, hashtag_since, hashtag_visible').order('sort_order');
          if (e) throw e;
          return (d ?? []) as HashtagRow[];
        })();
        setRows(data.map((b) => ({ ...b, tag: b.hashtag ? `#${b.hashtag}` : '', since: b.hashtag_since?.slice(0, 10) ?? '', visible: !!b.hashtag_visible })));
      } catch (e) { setError(errText(e)); }
    })();
  }, [demo]);

  const edit = (key: string, patch: Partial<{ tag: string; since: string; visible: boolean }>) =>
    setRows((r) => r && r.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  const save = async (b: NonNullable<typeof rows>[number]) => {
    const tag = b.tag.trim().replace(/^#+/, '');
    if (tag && !/^[A-Za-z0-9_]+$/.test(tag)) { setNote({ ok: false, text: 'Hashtag: letters, numbers and _ only.' }); return; }
    setBusy(b.key); setNote(null);
    try {
      if (!demo) {
        const { error: e } = await getSupabase().from('brands').update({
          hashtag: tag || null,
          hashtag_since: b.since ? new Date(b.since + 'T00:00:00').toISOString() : null,
          hashtag_visible: b.visible,
        }).eq('key', b.key);
        if (e) throw e;
      }
      setNote({ ok: true, text: `${b.name} hashtag saved.` });
    } catch (e) { setNote({ ok: false, text: `Couldn't save: ${errText(e)}` }); }
    finally { setBusy(null); }
  };

  return (
    <Card className={s.panel}>
      <div className={s.panelHead}>
        <div><h2>Brand hashtags</h2><p>A mom&apos;s video with her brand&apos;s hashtag in the caption is added automatically and earns 100 points, like a link. Only videos posted from the start date count. Moms see the hashtag only when &ldquo;Show to creators&rdquo; is on.</p></div>
      </div>
      {error ? <p className={s.bad}>Couldn&apos;t load the brands: {error}</p> : !rows ? <Skeleton height={100} /> : (
        <div className={s.list}>
          {rows.map((b) => (
            <div key={b.key} className={s.hashRow}>
              <b>{b.name}</b>
              <label className={s.field}>Hashtag<input value={b.tag} placeholder="#yourhashtag" maxLength={60} onChange={(e) => edit(b.key, { tag: e.target.value })} /></label>
              <label className={s.field}>Counts videos from<input type="date" value={b.since} onChange={(e) => edit(b.key, { since: e.target.value })} /></label>
              <label className={s.check}><input type="checkbox" checked={b.visible} onChange={(e) => edit(b.key, { visible: e.target.checked })} /> Show to creators</label>
              <Button className={s.small} disabled={busy === b.key} onClick={() => save(b)}>{busy === b.key ? 'Saving…' : 'Save'}</Button>
            </div>
          ))}
        </div>
      )}
      {note && <p role="status" className={note.ok ? s.ok : s.bad}>{note.text}</p>}
    </Card>
  );
}
