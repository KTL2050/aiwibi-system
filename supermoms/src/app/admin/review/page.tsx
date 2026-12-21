'use client';

import { useCallback, useEffect, useState } from 'react';
import { AdminShell } from '@/components/admin/AdminShell';
import { Avatar, Button, Card, Pill, Skeleton } from '@/components/ui';
import { getSupabase } from '@/lib/supabase';
import { titleCase, type AdminProfile } from '@/lib/useAdmin';
import { shortDate, type Draft } from '@/lib/types';
import { draftVideoUrl, removeDraftVideos } from '@/lib/draftVideo';
import s from './page.module.css';

interface Pending {
  id: string;
  version: number;
  link: string | null;
  /** Her uploaded video (private); null when she sent a link. */
  video_path?: string | null;
  note: string | null;
  submitted_at: string;
  invitation: {
    id: string;
    is_test?: boolean;
    campaign: { name: string; product: string | null; hashtag: string; brief: string | null; dos: string[]; donts: string[]; tier: 'short' | 'long'; post_deadline: string | null } | null;
    creator: { full_name: string | null; country: string | null } | null;
  };
}


/** Google Drive share links can be played inside the page; other links open in a new tab. */
function drivePreview(link: string) {
  const m = link.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([\w-]+)/);
  return m ? `https://drive.google.com/file/d/${m[1]}/preview` : null;
}

function waiting(iso: string) {
  const h = Math.floor((Date.now() - new Date(iso).getTime()) / 3600_000);
  return { text: h < 1 ? 'just now' : h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`, long: h >= 24 };
}

function Decision({ draft, demo, onDone }: { draft: Pending; demo?: boolean; onDone: (approved: boolean) => void }) {
  const [mode, setMode] = useState<'approve' | 'changes' | null>(null);
  const [feedback, setFeedback] = useState('');
  const [items, setItems] = useState<string[]>(['']);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cleanItems = items.map((i) => i.trim()).filter(Boolean);

  const send = async () => {
    setError(null);
    if (mode === 'changes' && cleanItems.length === 0) { setError('Add at least one change for her to make.'); return; }
    setBusy(true);
    try {
      if (!demo) {
        const { error: rpcError } = await getSupabase().rpc('sm_review_draft', {
          p_draft: draft.id, p_approve: mode === 'approve', p_feedback: feedback.trim() || null,
          p_items: mode === 'changes' ? cleanItems : [],
        });
        if (rpcError) throw rpcError;
        // Approved: the video isn't kept any longer. (If this fails, the nightly clean-up deletes it.)
        if (mode === 'approve') await removeDraftVideos([draft]);
      }
      onDone(mode === 'approve');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save. Please try again.');
      setBusy(false);
    }
  };

  return (
    <Card className={s.decide}>
      <h2 className={s.sectionTitle}>Your decision</h2>
      <div className={s.tabs}>
        <button type="button" className={`${s.tab} ${mode === 'approve' ? s.tabApprove : ''}`} aria-pressed={mode === 'approve'} onClick={() => setMode('approve')}>Approve</button>
        <button type="button" className={`${s.tab} ${mode === 'changes' ? s.tabChanges : ''}`} aria-pressed={mode === 'changes'} onClick={() => setMode('changes')}>Ask for changes</button>
      </div>

      {mode === 'changes' && (
        <>
          <span className={s.label}>What should she change?</span>
          <div className={s.items}>
            {items.map((item, i) => (
              <div key={i} className={s.itemRow}>
                <span className={s.num}>{i + 1}</span>
                <input className={s.input} value={item} aria-label={`Change ${i + 1}`} placeholder={i === 0 ? 'Show the pack in the first 3 seconds' : 'Another change'}
                  onChange={(e) => { setError(null); setItems(items.map((x, j) => (j === i ? e.target.value : x))); }} />
                {items.length > 1 && (
                  <button type="button" className={s.remove} aria-label={`Remove change ${i + 1}`} onClick={() => setItems(items.filter((_, j) => j !== i))}>×</button>
                )}
              </div>
            ))}
            {items.length < 6 && <button type="button" className={s.add} onClick={() => setItems([...items, ''])}>+ Add another change</button>}
          </div>
        </>
      )}

      {mode && (
        <>
          <label htmlFor="feedback" className={s.label}>
            {mode === 'approve' ? 'Message to her' : 'Encouragement'} <span className={s.optional}>(optional)</span>
          </label>
          <textarea id="feedback" className={s.textarea} value={feedback} onChange={(e) => setFeedback(e.target.value)} maxLength={400}
            placeholder={mode === 'approve' ? 'Lovely and natural. Go ahead and post.' : 'Nice energy! Two small fixes and it is ready.'} />
          <p className={s.hint}>
            {mode === 'approve'
              ? `She gets a notification to post with ${draft.invitation.campaign?.hashtag ?? 'the hashtag'}.${draft.video_path ? ' Her uploaded video is then deleted from Lumio.' : ''}`
              : 'She gets a notification with your list and sends a new version.'}
          </p>
          {error && <p role="alert" className={s.error}>{error}</p>}
          <Button block className={s.send} onClick={send} disabled={busy}>
            {busy ? 'Sending…' : mode === 'approve' ? 'Approve draft' : `Send ${cleanItems.length || ''} change${cleanItems.length === 1 ? '' : 's'}`.replace('  ', ' ')}
          </Button>
        </>
      )}
    </Card>
  );
}

function Detail({ draft, demo, onDone }: { draft: Pending; demo?: boolean; onDone: (approved: boolean) => void }) {
  const [history, setHistory] = useState<Draft[] | null>(null);
  const c = draft.invitation.campaign;
  const who = draft.invitation.creator;
  const preview = draft.link ? drivePreview(draft.link) : null;
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoError, setVideoError] = useState(false);

  useEffect(() => {
    if (!draft.video_path || demo) return;
    let cancelled = false;
    draftVideoUrl(draft.video_path).then((url) => { if (!cancelled) { if (url) setVideoUrl(url); else setVideoError(true); } });
    return () => { cancelled = true; };
  }, [draft.video_path, demo]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if ((process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SM_PREVIEW === '1') && demo) { setHistory(((await import('@/demo/review')).DEMO_HISTORY as unknown as Record<string, Draft[]>)[draft.invitation.id] ?? []); return; }
      const { data } = await getSupabase()
        .from('sm_drafts')
        .select('id, invitation_id, version, link, note, submitted_at, decision, feedback, change_items, reviewed_at')
        .eq('invitation_id', draft.invitation.id).not('decision', 'is', null).order('version', { ascending: false });
      if (!cancelled) setHistory((data ?? []) as Draft[]);
    })();
    return () => { cancelled = true; };
  }, [draft, demo]);

  return (
    <div className={s.detail}>
      <Card className={s.panel}>
        <div className={s.who}>
          <Avatar name={who?.full_name} size={44} gold />
          <div>
            <div className={s.whoName}>{who?.full_name ?? 'Creator'}{draft.invitation.is_test && <span className={s.testTag}>Test</span>}</div>
            <div className={s.whoMeta}>{c?.name} · {who?.country ? titleCase(who.country) : ''} · sent {shortDate(draft.submitted_at)}</div>
          </div>
          <div className={s.whoRight}><Pill tone={draft.version > 1 ? 'amber' : 'brand'}>Version {draft.version}</Pill></div>
        </div>

        {draft.video_path ? (
          demo ? (
            <div className={s.uploaded}><span>Her uploaded video plays here (sample)</span></div>
          ) : videoUrl ? (
            <video className={s.uploadedVideo} src={videoUrl} controls playsInline preload="metadata" aria-label={`Draft by ${who?.full_name ?? 'creator'}`} />
          ) : (
            <div className={s.uploaded}><span>{videoError ? 'Couldn\u2019t load her video. Refresh the page to try again.' : 'Loading her video…'}</span></div>
          )
        ) : null}
        {draft.video_path && <p className={s.hint}>Uploaded from her phone. It&apos;s deleted from Lumio when you approve.</p>}
        {preview && !demo ? (
          <div className={s.video}><iframe src={preview} title={`Draft by ${who?.full_name ?? 'creator'}`} allow="autoplay" /></div>
        ) : null}
        {draft.link && (
          <div className={s.videoLink}>
            <span>{draft.link}</span>
            <a className={s.open} href={draft.link} target="_blank" rel="noopener noreferrer">Open video ↗</a>
          </div>
        )}
        {draft.note && <p className={s.note}><span className={s.noteLabel}>Her note</span>{draft.note}</p>}
      </Card>

      <div className={s.grid}>
        <Card className={s.panel}>
          <h2 className={s.sectionTitle}>Check against the brief</h2>
          {c?.brief && <p className={s.briefText}>{c.brief}</p>}
          <ul className={s.rules}>
            {c?.dos.map((d) => <li key={`d-${d}`}><span className={s.ok}>✓</span>{d}</li>)}
            {c?.donts.map((d) => <li key={`n-${d}`}><span className={s.no}>✕</span>{d}</li>)}
            {c && <li><span className={s.ok}>#</span>Hashtag: {c.hashtag}</li>}
          </ul>
        </Card>

        <div className={s.detail}>
          <Decision key={draft.id} draft={draft} demo={demo} onDone={onDone} />
          {history && history.length > 0 && (
            <Card className={s.panel}>
              <h2 className={s.sectionTitle}>Earlier versions</h2>
              <div className={s.history}>
                {history.map((h) => (
                  <div key={h.id} className={s.past}>
                    <div className={s.pastHead}>
                      Version {h.version}
                      {h.decision === 'changes' ? <Pill tone="amber">Changes asked</Pill> : <Pill tone="green">Approved</Pill>}
                    </div>
                    {h.change_items.length > 0 && <div className={s.pastText}>{h.change_items.map((x, i) => `${i + 1}. ${x}`).join('  ·  ')}</div>}
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function ReviewQueue({ admin }: { admin: AdminProfile }) {
  const [pending, setPending] = useState<Pending[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [openOnPhone, setOpenOnPhone] = useState(false); // phones show the list or one draft, not both

  const load = useCallback(async () => {
    if ((process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SM_PREVIEW === '1') && admin.demo) { setPending([...((await import('@/demo/review')).DEMO_PENDING as unknown as Pending[])].sort((a, b) => a.submitted_at.localeCompare(b.submitted_at))); return; }
    const { data, error: e } = await getSupabase()
      .from('sm_drafts')
      .select(`id, version, link, video_path, note, submitted_at,
        invitation:sm_invitations!inner(id, is_test,
          campaign:sm_campaigns(name, product, hashtag, brief, dos, donts, tier, post_deadline),
          creator:profiles!sm_invitations_user_id_fkey(full_name, country))`)
      .is('decision', null)
      .order('submitted_at', { ascending: true });
    if (e) setError(e.message);
    else setPending((data ?? []) as unknown as Pending[]);
  }, [admin.demo]);

  useEffect(() => {
    // Loading data from Supabase on mount; load() sets state after the request returns.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  if (error) return <Card className={s.panel} style={{ color: 'var(--red-text)' }}>Couldn&apos;t load drafts: {error}</Card>;
  if (!pending) return <div className={s.layout}><Skeleton height={300} /><Skeleton height={500} /></div>;

  const current = pending.find((p) => p.id === selected) ?? pending[0];

  const done = (approved: boolean) => {
    const name = current.invitation.creator?.full_name ?? 'The creator';
    setPending(pending.filter((p) => p.id !== current.id));
    setSelected(null);
    setOpenOnPhone(false);
    setToast(approved ? `Approved. ${name} has been told to post.` : `Changes sent to ${name}.`);
    window.scrollTo({ top: 0 });
  };

  return (
    <div className={s.detail}>
      {toast && <Card className={s.toast} style={{ maxWidth: 1180 }}><span role="status">{toast}</span></Card>}
      <div className={`${s.layout} ${openOnPhone ? s.phoneDetail : ''}`}>
        <Card className={s.queue}>
          {pending.length === 0 && <p className={s.queueEmpty}>All caught up. New drafts will show here.</p>}
          {pending.map((p) => {
            const w = waiting(p.submitted_at);
            return (
              <button key={p.id} type="button" className={`${s.item} ${current?.id === p.id ? s.itemOn : ''}`} onClick={() => { setSelected(p.id); setToast(null); setOpenOnPhone(true); window.scrollTo({ top: 0 }); }}
                aria-current={current?.id === p.id}>
                <Avatar name={p.invitation.creator?.full_name} size={36} />
                <span className={s.itemBody}>
                  <span className={s.itemTop}>
                    <span className={s.itemName}>{p.invitation.creator?.full_name ?? 'Creator'}{p.invitation.is_test && <span className={s.testTag}>Test</span>}</span>
                    <span className={`${s.itemWait} ${w.long ? s.itemWaitLong : ''}`}>{w.text}</span>
                  </span>
                  <span className={s.itemMeta} style={{ display: 'block' }}>{p.invitation.campaign?.name} · v{p.version}</span>
                </span>
              </button>
            );
          })}
        </Card>
        {current && (
          <div className={s.detailCol}>
            <button type="button" className={s.backBtn} onClick={() => setOpenOnPhone(false)}>← All drafts ({pending.length})</button>
            <Detail key={current.id} draft={current} demo={admin.demo} onDone={done} />
          </div>
        )}
      </div>
    </div>
  );
}

export default function ReviewPage() {
  return (
    <AdminShell section="review" title="Draft review" sub="Oldest first. Drafts waiting over a day are marked in amber.">
      {(admin) => <ReviewQueue admin={admin} />}
    </AdminShell>
  );
}
