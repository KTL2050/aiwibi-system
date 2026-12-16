'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button, Card, Skeleton } from '@/components/ui';
import { getSupabase } from '@/lib/supabase';
import { errText, platformOf, uploadImage, type Note, type Scope } from './shared';
import s from './settings.module.css';

/*
  Video ideas for one country + brand: categories (the tiles moms tap first, with a
  cover photo) and example TikTok / Instagram links under each. Links open on
  TikTok or Instagram; nothing is copied.
*/

interface Cat { id: string; name: string; description: string | null; image_url: string | null; sort_order?: number | null; created_at: string }
interface Vid { id: string; category_id: string; video_url: string; title: string | null }

export function IdeasSection({ scope, scopeLabel, demo }: { scope: Scope; scopeLabel: string; demo: boolean }) {
  const [cats, setCats] = useState<Cat[] | null>(null);
  const [vids, setVids] = useState<Vid[]>([]);
  const [edits, setEdits] = useState<Record<string, { name: string; description: string }>>({});
  const [links, setLinks] = useState<Record<string, { url: string; title: string }>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<Note>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  const load = useCallback(async () => {
    setCats(null); setError(null);
    try {
      let c: Cat[]; let v: Vid[];
      if ((process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SM_PREVIEW === '1') && demo) {
        const d = (await import('@/demo/settings')).demoIdeas();
        c = d.categories.filter((x) => x.country === scope.country && x.brand === scope.brand);
        v = d.videos.filter((x) => x.country === scope.country && x.brand === scope.brand);
      } else {
        const sb = getSupabase();
        const [cr, vr] = await Promise.all([
          sb.from('idea_categories').select('id, name, description, image_url, sort_order, created_at').eq('country', scope.country).eq('brand', scope.brand).order('sort_order').order('created_at'),
          sb.from('idea_videos').select('id, category_id, video_url, title').eq('country', scope.country).eq('brand', scope.brand).order('created_at'),
        ]);
        if (cr.error) throw cr.error;
        if (vr.error) throw vr.error;
        c = (cr.data ?? []) as Cat[]; v = (vr.data ?? []) as Vid[];
      }
      setCats(c); setVids(v);
      setEdits(Object.fromEntries(c.map((x) => [x.id, { name: x.name, description: x.description ?? '' }])));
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

  const addCat = () => {
    const n = name.trim();
    if (!n) { setNote({ ok: false, text: 'Give the category a name.' }); return; }
    return run('new', async () => {
      const image_url = file ? await uploadImage(file, demo) : null;
      const row = { name: n, description: desc.trim() || null, image_url, is_active: true, country: scope.country, brand: scope.brand };
      let saved: Cat;
      if (demo) saved = { ...row, id: `c-${Date.now()}`, created_at: new Date().toISOString() };
      else {
        const { data, error: e } = await getSupabase().from('idea_categories').insert(row).select('id, name, description, image_url, sort_order, created_at').single();
        if (e) throw e;
        saved = data as Cat;
      }
      setCats((c) => [...(c ?? []), saved]);
      setEdits((x) => ({ ...x, [saved.id]: { name: saved.name, description: saved.description ?? '' } }));
      setName(''); setDesc(''); setFile(null); setPreview(null);
    }, `"${n}" added.`);
  };

  const saveCat = (c: Cat) => {
    const e = edits[c.id]; const n = e.name.trim();
    if (!n) { setNote({ ok: false, text: 'A category needs a name.' }); return; }
    return run(c.id, async () => {
      if (!demo) { const { error: er } = await getSupabase().from('idea_categories').update({ name: n, description: e.description.trim() || null }).eq('id', c.id); if (er) throw er; }
      setCats((l) => l && l.map((x) => (x.id === c.id ? { ...x, name: n, description: e.description.trim() || null } : x)));
    }, `"${n}" saved.`);
  };

  const cover = (c: Cat, f: File) => run(c.id, async () => {
    const url = await uploadImage(f, demo);
    if (!demo) { const { error: er } = await getSupabase().from('idea_categories').update({ image_url: url }).eq('id', c.id); if (er) throw er; }
    setCats((l) => l && l.map((x) => (x.id === c.id ? { ...x, image_url: url } : x)));
  }, `Cover photo changed for "${c.name}".`);

  const removeCat = (c: Cat) => run(c.id, async () => {
    if (!demo) {
      const sb = getSupabase();
      const v = await sb.from('idea_videos').delete().eq('category_id', c.id); if (v.error) throw v.error;
      const k = await sb.from('idea_categories').delete().eq('id', c.id); if (k.error) throw k.error;
    }
    setCats((l) => l && l.filter((x) => x.id !== c.id));
    setVids((l) => l.filter((x) => x.category_id !== c.id));
  }, `"${c.name}" and its links were removed.`);

  const addLink = (c: Cat) => {
    const l = links[c.id] ?? { url: '', title: '' }; const url = l.url.trim();
    if (!/^https?:\/\//i.test(url)) { setNote({ ok: false, text: 'Paste a full TikTok or Instagram link (starting with https://).' }); return; }
    return run(`link-${c.id}`, async () => {
      const row = { category_id: c.id, video_url: url, title: l.title.trim() || null, platform: platformOf(url), country: scope.country, brand: scope.brand };
      let saved: Vid;
      if (demo) saved = { ...row, id: `v-${Date.now()}` };
      else {
        const { data, error: e } = await getSupabase().from('idea_videos').insert(row).select('id, category_id, video_url, title').single();
        if (e) throw e;
        saved = data as Vid;
      }
      setVids((v) => [...v, saved]);
      setLinks((x) => ({ ...x, [c.id]: { url: '', title: '' } }));
    }, `Link added to "${c.name}".`);
  };

  const removeLink = (v: Vid) => run(v.id, async () => {
    if (!demo) { const { error: er } = await getSupabase().from('idea_videos').delete().eq('id', v.id); if (er) throw er; }
    setVids((l) => l.filter((x) => x.id !== v.id));
  }, 'Link removed.');

  return (
    <>
      <Card className={s.panel}>
        <div className={s.panelHead}><div><h2>Add an idea category</h2><p>Categories are the tiles moms in {scopeLabel} tap first when they&apos;re short of ideas, e.g. &ldquo;Bath time&rdquo; or &ldquo;Morning routine&rdquo;.</p></div></div>
        <div className={s.addGrid}>
          <label className={s.field}>Name<input value={name} maxLength={60} placeholder="e.g. Bath time" onChange={(e) => setName(e.target.value)} /></label>
          <label className={s.field}>Short description (optional)<input value={desc} maxLength={120} placeholder="Quick routines moms can film in under a minute" onChange={(e) => setDesc(e.target.value)} /></label>
          <label className={s.filePick}>
            {preview ? <i className={s.pic} style={{ backgroundImage: `url("${preview}")` }} /> : <span>+ Cover</span>}
            <input type="file" accept="image/jpeg,image/png,image/webp" aria-label="Cover photo" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { setFile(f); setPreview(URL.createObjectURL(f)); } }} />
          </label>
        </div>
        <p className={s.hint}>Cover photo: square (600×600 works well), JPG, PNG or WebP, up to 2 MB.</p>
        <div className={s.saveBar}><Button className={s.small} disabled={busy === 'new'} onClick={addCat}>{busy === 'new' ? 'Adding…' : 'Add category'}</Button></div>
      </Card>

      {note && <p role="status" className={note.ok ? s.ok : s.bad}>{note.text}</p>}

      {error ? <Card className={s.panel}><p className={s.bad}>Couldn&apos;t load ideas: {error}</p></Card> : !cats ? <Skeleton height={220} /> : cats.length === 0 ? (
        <Card className={s.panel}><p className={s.none}>No categories in {scopeLabel} yet. Add the first one above.</p></Card>
      ) : cats.map((c) => {
        const e = edits[c.id] ?? { name: c.name, description: c.description ?? '' };
        const changed = e.name !== c.name || e.description !== (c.description ?? '');
        const own = vids.filter((v) => v.category_id === c.id);
        const l = links[c.id] ?? { url: '', title: '' };
        return (
          <Card key={c.id} className={s.panel}>
            <div className={s.catHead}>
              <label className={s.filePick} title="Change cover photo">
                {c.image_url ? <i className={s.pic} style={{ backgroundImage: `url("${c.image_url}")` }} /> : <span>+ Cover</span>}
                <input type="file" accept="image/jpeg,image/png,image/webp" aria-label={`Change cover for ${c.name}`} disabled={busy === c.id}
                  onChange={(ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (f) cover(c, f); }} />
              </label>
              <label className={s.field}>Name<input value={e.name} maxLength={60} onChange={(ev) => setEdits((x) => ({ ...x, [c.id]: { ...e, name: ev.target.value } }))} /></label>
              <label className={s.field}>Description<input value={e.description} maxLength={120} placeholder="Optional" onChange={(ev) => setEdits((x) => ({ ...x, [c.id]: { ...e, description: ev.target.value } }))} /></label>
              <div className={s.rowActions}>
                {changed && <Button className={s.small} disabled={busy === c.id} onClick={() => saveCat(c)}>Save</Button>}
                {asking !== c.id && <button type="button" className={s.removeBtn} disabled={busy === c.id} onClick={() => setAsking(c.id)}>Remove</button>}
              </div>
              {asking === c.id && (
                <div className={s.confirm}>
                  <b>Remove {c.name} and its {own.length} link{own.length === 1 ? '' : 's'}?</b>
                  <p>Moms stop seeing this category. It can&apos;t be brought back; you&apos;d have to add it again.</p>
                  <div className={s.confirmActions}>
                    <Button variant="secondary" className={s.small} disabled={busy === c.id} onClick={() => setAsking(null)}>Cancel</Button>
                    <Button className={s.small} style={{ background: 'var(--red-text)' }} disabled={busy === c.id} onClick={() => removeCat(c)}>{busy === c.id ? 'Removing…' : 'Yes, remove'}</Button>
                  </div>
                </div>
              )}
            </div>
            <div className={s.links}>
              {own.length === 0 ? <p className={s.none}>No example videos yet.</p> : own.map((v) => (
                <div key={v.id} className={s.linkRow}>
                  <span className={s.plat}>{platformOf(v.video_url) === 'tiktok' ? 'TikTok' : platformOf(v.video_url) === 'instagram' ? 'Instagram' : 'Link'}</span>
                  <a href={v.video_url} target="_blank" rel="noopener noreferrer">{v.title || v.video_url}</a>
                  <button type="button" className={s.removeBtn} disabled={busy === v.id} onClick={() => removeLink(v)} aria-label={`Remove link ${v.title || v.video_url}`}>Remove</button>
                </div>
              ))}
              <div className={s.linkAdd}>
                <input value={l.url} placeholder="Paste a TikTok or Instagram link" aria-label={`New link for ${c.name}`} onChange={(ev) => setLinks((x) => ({ ...x, [c.id]: { ...l, url: ev.target.value } }))} />
                <input value={l.title} placeholder="Label (optional)" maxLength={80} aria-label="Label" onChange={(ev) => setLinks((x) => ({ ...x, [c.id]: { ...l, title: ev.target.value } }))} />
                <Button variant="secondary" className={s.small} disabled={busy === `link-${c.id}`} onClick={() => addLink(c)}>Add link</Button>
              </div>
            </div>
          </Card>
        );
      })}
    </>
  );
}
