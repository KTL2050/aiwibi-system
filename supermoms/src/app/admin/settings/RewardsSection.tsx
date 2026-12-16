'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button, Card, Skeleton } from '@/components/ui';
import { getSupabase } from '@/lib/supabase';
import { errText, uploadImage, type Note, type Scope } from './shared';
import s from './settings.module.css';

/*
  Rewards catalogue for one country + brand: add a reward, change its title, points
  or photo, turn it on or off (off = moms don't see it), or remove it for good.
  Requests moms already made keep the reward's name and points.
*/

interface Reward { id: string; title: string; image_url: string | null; points_cost: number; is_active: boolean; country: string | null; brand: string | null; created_at: string }

export function RewardsSection({ scope, scopeLabel, userId, demo }: { scope: Scope; scopeLabel: string; userId: string; demo: boolean }) {
  const [list, setList] = useState<Reward[] | null>(null);
  const [edits, setEdits] = useState<Record<string, { title: string; points: string }>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<Note>(null);
  const [asking, setAsking] = useState<string | null>(null);
  // new reward
  const [title, setTitle] = useState('');
  const [points, setPoints] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  const load = useCallback(async () => {
    setList(null); setError(null);
    try {
      const rows: Reward[] = (process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SM_PREVIEW === '1') && demo
        ? (await import('@/demo/settings')).demoSettingsRewards().filter((r) => r.country === scope.country && r.brand === scope.brand)
        : await (async () => {
          const { data, error: e } = await getSupabase().from('rewards').select('id, title, image_url, points_cost, is_active, country, brand, created_at')
            .eq('country', scope.country).eq('brand', scope.brand).order('created_at', { ascending: false });
          if (e) throw e;
          return (data ?? []) as Reward[];
        })();
      setList(rows);
      setEdits(Object.fromEntries(rows.map((r) => [r.id, { title: r.title, points: String(r.points_cost) }])));
    } catch (e) { setError(errText(e)); }
  }, [scope.country, scope.brand, demo]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load() sets state after the request returns
    load();
  }, [load]);

  const run = async (key: string, work: () => Promise<void>, done: string) => {
    setBusy(key); setNote(null);
    try { await work(); setNote({ ok: true, text: done }); setAsking(null); }
    catch (e) { setNote({ ok: false, text: `Couldn't save: ${errText(e)}` }); }
    finally { setBusy(null); }
  };

  const add = () => {
    const t = title.trim(); const p = Number(points);
    if (!t) { setNote({ ok: false, text: 'Give the reward a title.' }); return; }
    if (!Number.isInteger(p) || p <= 0) { setNote({ ok: false, text: 'Points must be a whole number above 0.' }); return; }
    return run('new', async () => {
      const image_url = file ? await uploadImage(file, demo) : null;
      const row = { title: t, points_cost: p, image_url, country: scope.country, brand: scope.brand, is_active: true };
      let saved: Reward;
      if (demo) saved = { ...row, id: `new-${Date.now()}`, created_at: new Date().toISOString() };
      else {
        const { data, error: e } = await getSupabase().from('rewards').insert({ ...row, created_by: userId })
          .select('id, title, image_url, points_cost, is_active, country, brand, created_at').single();
        if (e) throw e;
        saved = data as Reward;
      }
      setList((l) => [saved, ...(l ?? [])]);
      setEdits((x) => ({ ...x, [saved.id]: { title: saved.title, points: String(saved.points_cost) } }));
      setTitle(''); setPoints(''); setFile(null); setPreview(null);
    }, `"${t}" added. Moms in ${scopeLabel} can request it now.`);
  };

  const saveRow = (r: Reward) => {
    const e = edits[r.id]; const t = e.title.trim(); const p = Number(e.points);
    if (!t) { setNote({ ok: false, text: 'A reward needs a title.' }); return; }
    if (!Number.isInteger(p) || p <= 0) { setNote({ ok: false, text: 'Points must be a whole number above 0.' }); return; }
    return run(r.id, async () => {
      if (!demo) { const { error: er } = await getSupabase().from('rewards').update({ title: t, points_cost: p }).eq('id', r.id); if (er) throw er; }
      setList((l) => l && l.map((x) => (x.id === r.id ? { ...x, title: t, points_cost: p } : x)));
    }, `"${t}" saved.`);
  };

  const photo = (r: Reward, f: File) => run(r.id, async () => {
    const url = await uploadImage(f, demo);
    if (!demo) { const { error: er } = await getSupabase().from('rewards').update({ image_url: url }).eq('id', r.id); if (er) throw er; }
    setList((l) => l && l.map((x) => (x.id === r.id ? { ...x, image_url: url } : x)));
  }, `Photo changed for "${r.title}".`);

  const toggle = (r: Reward) => run(r.id, async () => {
    if (!demo) { const { error: er } = await getSupabase().from('rewards').update({ is_active: !r.is_active }).eq('id', r.id); if (er) throw er; }
    setList((l) => l && l.map((x) => (x.id === r.id ? { ...x, is_active: !r.is_active } : x)));
  }, r.is_active ? `"${r.title}" is off. Moms no longer see it.` : `"${r.title}" is on. Moms can request it.`);

  const remove = (r: Reward) => run(r.id, async () => {
    if (!demo) { const { error: er } = await getSupabase().from('rewards').delete().eq('id', r.id); if (er) throw er; }
    setList((l) => l && l.filter((x) => x.id !== r.id));
  }, `"${r.title}" was removed from the catalogue.`);

  return (
    <>
      <Card className={s.panel}>
        <div className={s.panelHead}><div><h2>Add a reward</h2><p>Moms in {scopeLabel} swap their points for it on their Rewards page.</p></div></div>
        <div className={s.addGrid}>
          <label className={s.field}>Title<input value={title} maxLength={80} placeholder="e.g. Aiwibi baby wipes, 3 packs" onChange={(e) => setTitle(e.target.value)} /></label>
          <label className={s.field}>Points<input type="number" min={1} inputMode="numeric" value={points} placeholder="e.g. 500" onChange={(e) => setPoints(e.target.value)} /></label>
          <label className={s.filePick}>
            {preview ? <i className={s.pic} style={{ backgroundImage: `url("${preview}")` }} /> : <span>+ Photo</span>}
            <input type="file" accept="image/jpeg,image/png,image/webp" aria-label="Reward photo" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { setFile(f); setPreview(URL.createObjectURL(f)); } }} />
          </label>
        </div>
        <p className={s.hint}>Photo: JPG, PNG or WebP, up to 2 MB, square works best.</p>
        <div className={s.saveBar}><Button className={s.small} disabled={busy === 'new'} onClick={add}>{busy === 'new' ? 'Adding…' : 'Add reward'}</Button></div>
      </Card>

      {note && <p role="status" className={note.ok ? s.ok : s.bad}>{note.text}</p>}

      <Card className={s.panel}>
        <div className={s.panelHead}><div><h2>Rewards in {scopeLabel}</h2><p>Change a title or points and click Save. Click a photo to change it.</p></div></div>
        {error ? <p className={s.bad}>Couldn&apos;t load rewards: {error}</p> : !list ? <Skeleton height={200} /> : list.length === 0 ? <p className={s.none}>No rewards here yet. Add the first one above.</p> : (
          <div className={s.list}>
            {list.map((r) => {
              const e = edits[r.id] ?? { title: r.title, points: String(r.points_cost) };
              const changed = e.title !== r.title || e.points !== String(r.points_cost);
              return (
                <div key={r.id} className={s.rewardRow}>
                  <label className={s.filePick} title="Change photo">
                    {r.image_url ? <i className={s.pic} style={{ backgroundImage: `url("${r.image_url}")` }} /> : <span>🎁</span>}
                    <input type="file" accept="image/jpeg,image/png,image/webp" aria-label={`Change photo for ${r.title}`} disabled={busy === r.id}
                      onChange={(ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (f) photo(r, f); }} />
                  </label>
                  <label className={s.field}>Title<input value={e.title} maxLength={80} onChange={(ev) => setEdits((x) => ({ ...x, [r.id]: { ...e, title: ev.target.value } }))} /></label>
                  <label className={`${s.field} ${s.pointsField}`}>Points<input type="number" min={1} value={e.points} onChange={(ev) => setEdits((x) => ({ ...x, [r.id]: { ...e, points: ev.target.value } }))} /></label>
                  <div className={s.rowActions}>
                    {changed && <Button className={s.small} disabled={busy === r.id} onClick={() => saveRow(r)}>Save</Button>}
                    <label className={s.switch}>
                      <input type="checkbox" role="switch" checked={r.is_active} disabled={busy === r.id} onChange={() => toggle(r)} aria-label={`${r.title}: ${r.is_active ? 'on' : 'off'}`} />
                      <span aria-hidden="true" /> {r.is_active ? 'On' : 'Off'}
                    </label>
                    {asking !== r.id && <button type="button" className={s.removeBtn} disabled={busy === r.id} onClick={() => setAsking(r.id)}>Remove</button>}
                  </div>
                  {asking === r.id && (
                    <div className={s.confirm}>
                      <b>Remove {r.title} for good?</b>
                      <p>It leaves the catalogue and can&apos;t be brought back. Requests already made for it stay on the Rewards page. To hide it for a while instead, turn it off.</p>
                      <div className={s.confirmActions}>
                        <Button variant="secondary" className={s.small} disabled={busy === r.id} onClick={() => setAsking(null)}>Cancel</Button>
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
    </>
  );
}
