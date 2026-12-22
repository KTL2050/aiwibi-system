'use client';

import { useEffect, useState } from 'react';
import { Button, Card, Skeleton } from '@/components/ui';
import { getSupabase } from '@/lib/supabase';
import { errText, type Note, type Scope } from './shared';
import s from './settings.module.css';

/*
  What Ask Lumio (the chat assistant) knows about this country + brand's
  products. It answers product questions only from this text, so it never
  makes up a claim. One table row per country + brand (ask_lumio_notes).
*/

const EXAMPLE = `Aiwibi Baby Diapers: sizes S, M, L, XL. Soft, with a wetness line that changes colour. Packs of 24 and 48.
Aiwibi Baby Wipes: 80 wipes per pack, fragrance-free, for nappy changes and hands.
Aiwibi Baby Lotion: 200 ml, for after bath time.
How we talk about them: warm and real. No medical claims (never "cures" or "treats").`;

export function AskLumioSection({ scope, scopeLabel, userId, demo }: { scope: Scope; scopeLabel: string; userId: string; demo: boolean }) {
  const [text, setText] = useState<string | null>(null);
  const [savedText, setSavedText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);

  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset while the next scope loads
    setText(null); setError(null); setNote(null);
    (async () => {
      try {
        let value = '';
        if (!demo) {
          const { data, error: e } = await getSupabase().from('ask_lumio_notes').select('products').eq('country', scope.country).eq('brand', scope.brand).maybeSingle();
          if (e) throw e;
          value = data?.products ?? '';
        }
        if (!cancelled) { setText(value); setSavedText(value); }
      } catch (e) { if (!cancelled) setError(errText(e)); }
    })();
    return () => { cancelled = true; };
  }, [scope.country, scope.brand, demo]);

  const save = async () => {
    if (text === null) return;
    setBusy(true); setNote(null);
    try {
      if (!demo) {
        const { error: e } = await getSupabase().from('ask_lumio_notes').upsert(
          { country: scope.country, brand: scope.brand, products: text.trim(), updated_by: userId, updated_at: new Date().toISOString() },
          { onConflict: 'country,brand' },
        );
        if (e) throw e;
      }
      setSavedText(text.trim());
      setText(text.trim());
      setNote({ ok: true, text: `Saved. Ask Lumio uses this from the next question in ${scopeLabel}.` });
    } catch (e) { setNote({ ok: false, text: `Couldn't save: ${errText(e)}` }); }
    finally { setBusy(false); }
  };

  return (
    <Card className={s.panel}>
      <div className={s.panelHead}>
        <div>
          <h2>Extra product notes (optional)</h2>
          <p>Ask Lumio, the chat button on every Super Moms screen, already learns the products named in your campaigns and rewards. Write here only what you want to add or correct for {scopeLabel}, such as sizes, packs, or how you like a product talked about. What you write here wins over anything else.</p>
        </div>
      </div>
      {error ? <p className={s.bad}>Couldn&apos;t load: {error}</p> : text === null ? <Skeleton height={180} /> : (
        <>
          <label className={s.field}>
            Product notes
            <textarea value={text} rows={9} maxLength={6000} placeholder={EXAMPLE} onChange={(e) => setText(e.target.value)} style={{ minHeight: 180, resize: 'vertical', fontFamily: 'inherit', fontSize: 14, lineHeight: 1.5, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--line)' }} />
          </label>
          <p className={s.hint}>Ask Lumio also knows this week&apos;s trends in baby videos, how Lumio and Super Moms work, your tiers and rewards, and can look up your creators, videos, campaigns and payments. Those update on their own.</p>
          <div className={s.saveBar}>
            <Button className={s.small} disabled={busy || text.trim() === savedText} onClick={save}>{busy ? 'Saving…' : 'Save notes'}</Button>
          </div>
        </>
      )}
      {note && <p role="status" className={note.ok ? s.ok : s.bad}>{note.text}</p>}
    </Card>
  );
}
