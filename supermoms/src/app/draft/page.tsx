'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Button, Card, Celebrate, Pill, ProgressSteps, Skeleton, useOnce } from '@/components/ui';
import { getSupabase } from '@/lib/supabase';
import { useSuperMom } from '@/lib/useSuperMom';
import { checkDraftFile, draftVideoUrl, megabytes, removeDraftVideos, uploadDraftVideo, DRAFT_BUCKET } from '@/lib/draftVideo';
import { isHttpUrl, money, shortDate, type Draft, type Invitation, type InvitationStatus } from '@/lib/types';
import s from './page.module.css';

const BAR: Partial<Record<InvitationStatus, { done: number; attention?: number }>> = {
  accepted: { done: 1 },
  draft_sent: { done: 1 },
  changes_requested: { done: 1, attention: 1 },
  approved: { done: 3 },
  posted: { done: 4 },
  bonus_locked: { done: 5 },
};

function dateTime(iso: string) {
  return new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function DraftForm({ inv, version, userId, previous, demo, onSent }: {
  inv: Invitation; version: number; userId: string; previous: Draft[]; demo?: boolean; onSent: (d: Draft) => void;
}) {
  // She picks a video from her gallery (main way) or pastes a link (backup).
  const [mode, setMode] = useState<'video' | 'link'>('video');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [link, setLink] = useState('');
  const [note, setNote] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const linkOk = isHttpUrl(link);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setError(null);
    const problem = checkDraftFile(f);
    setFileError(problem);
    setFile(problem ? null : f);
    setPreview(problem ? null : URL.createObjectURL(f));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    setError(null);
    if (mode === 'video' && !file) { setFileError(fileError ?? 'Choose your video first.'); return; }
    if (mode === 'link' && !linkOk) return;
    setBusy(true);
    let uploaded: string | null = null;
    try {
      let id = `demo-${version}`;
      let path: string | null = null;
      if (mode === 'video' && file) {
        if (demo) {
          for (let p = 0; p <= 1.001; p += 0.1) { setProgress(p); await new Promise((r) => setTimeout(r, 120)); }
          path = `demo/${inv.id}/${file.name}`;
        } else {
          setProgress(0);
          uploaded = await uploadDraftVideo(file, userId, inv.id, setProgress);
          path = uploaded;
          const { data, error: rpcError } = await getSupabase().rpc('sm_submit_draft_video', {
            p_invitation: inv.id, p_path: uploaded, p_note: note.trim() || null,
          });
          if (rpcError) throw rpcError;
          id = data as string;
          uploaded = null; // it's a draft now; don't clean it up
        }
      } else if (!demo) {
        const { data, error: rpcError } = await getSupabase().rpc('sm_submit_draft', {
          p_invitation: inv.id, p_link: link.trim(), p_note: note.trim() || null,
        });
        if (rpcError) throw rpcError;
        id = data as string;
      }
      // Her older versions' videos aren't needed any more: delete them.
      if (!demo) await removeDraftVideos(previous);
      onSent({
        id, invitation_id: inv.id, version, link: mode === 'link' ? link.trim() : null, video_path: path, video_removed_at: null,
        note: note.trim() || null, submitted_at: new Date().toISOString(), decision: null, feedback: null, change_items: [], reviewed_at: null,
      });
    } catch (err) {
      if (uploaded) { try { await getSupabase().storage.from(DRAFT_BUCKET).remove([uploaded]); } catch { /* nightly clean-up */ } }
      setError(err instanceof Error ? err.message : 'Could not send. Please try again.');
      setProgress(null);
      setBusy(false);
    }
  };

  const pct = progress === null ? null : Math.round(progress * 100);

  return (
    <Card className={s.panel}>
      <form onSubmit={submit} noValidate>
        <h2 className={s.panelTitle}>{version === 1 ? 'Send your draft' : `Send version ${version}`}</h2>
        <p className={s.text}>Choose your video from your gallery. Don&apos;t post it on {inv.campaign?.platform === 'tiktok' ? 'TikTok' : 'Instagram'} yet.</p>

        {mode === 'video' ? (
          <>
            <input ref={picker} type="file" accept="video/*" className={s.fileInput} onChange={pick} aria-label="Choose your video" disabled={busy} />
            {file && preview ? (
              <div className={s.picked}>
                <video className={s.pickedVideo} src={preview} controls playsInline preload="metadata" />
                <div className={s.pickedRow}>
                  <span className={s.pickedName}>{file.name} · {megabytes(file.size)}</span>
                  {!busy && <button type="button" className={s.textBtn} onClick={() => picker.current?.click()}>Choose another</button>}
                </div>
              </div>
            ) : (
              <button type="button" className={s.pickBtn} onClick={() => picker.current?.click()}>
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="13" height="14" rx="3" /><path d="M16 10l5-3v10l-5-3" /></svg>
                <span className={s.pickTitle}>Choose video</span>
                <span className={s.pickSub}>From your gallery · up to 50 MB</span>
              </button>
            )}
            {fileError && <p role="alert" className={s.error}>{fileError}</p>}
            {pct !== null && (
              <div className={s.upload} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Uploading your video">
                <div className={s.uploadBar}><i style={{ width: `${pct}%` }} /></div>
                <span className={s.uploadText}>{pct < 100 ? `Uploading… ${pct}%` : 'Uploaded'}</span>
              </div>
            )}
            {!busy && (
              <button type="button" className={s.textBtn} onClick={() => { setMode('link'); setError(null); }}>
                Video too big or slow internet? Paste a link instead
              </button>
            )}
          </>
        ) : (
          <>
            <label htmlFor="link" className={s.label}>Video link</label>
            <input
              id="link" type="url" inputMode="url" autoComplete="off" placeholder="https://drive.google.com/…"
              className={`${s.input} ${touched && !linkOk ? s.inputError : ''}`}
              value={link} onChange={(e) => setLink(e.target.value)} onBlur={() => setTouched(true)}
              aria-invalid={touched && !linkOk} aria-describedby="link-hint"
            />
            {touched && !linkOk
              ? <p id="link-hint" className={s.error}>Paste the full link, starting with https://</p>
              : <p id="link-hint" className={s.hint}>In Google Drive, tap Share, set it to &quot;Anyone with the link&quot;, then Copy link.</p>}
            {!busy && (
              <button type="button" className={s.textBtn} onClick={() => { setMode('video'); setTouched(false); setError(null); }}>
                Upload from my gallery instead
              </button>
            )}
          </>
        )}

        <label htmlFor="note" className={s.label}>Note for the reviewer <span style={{ color: 'var(--muted)', fontWeight: 400 }}>(optional)</span></label>
        <textarea id="note" className={s.textarea} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)}
          placeholder={version === 1 ? 'Anything we should know?' : 'What did you change?'} disabled={busy} />

        {error && <p role="alert" className={s.error}>{error}</p>}
        <Button type="submit" block className={s.submit} disabled={busy}>
          {busy ? (pct !== null && pct < 100 ? 'Uploading…' : 'Sending…') : 'Send for review'}
        </Button>
        {mode === 'video' && <p className={s.hint}>Your video is kept only until it&apos;s reviewed, then it&apos;s deleted from Lumio. Keep your own copy on your phone to post.</p>}
      </form>
    </Card>
  );
}

/** Plays (opens) one of her own uploaded draft videos through a short-lived private link. */
function WatchButton({ path, demo }: { path: string; demo?: boolean }) {
  const [busy, setBusy] = useState(false);
  const open = async () => {
    if (demo) return;
    setBusy(true);
    const w = window.open('', '_blank');
    const url = await draftVideoUrl(path);
    if (url && w) w.location.href = url; else w?.close();
    setBusy(false);
  };
  return <button type="button" className={s.versionLink} onClick={open} disabled={busy}>{busy ? 'Opening…' : 'Watch'}</button>;
}

function PostForm({ inv, demo, onPosted }: { inv: Invitation; demo?: boolean; onPosted: () => void }) {
  const c = inv.campaign!;
  const [url, setUrl] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Main way: post with the hashtag and we find it. Backup: paste the link.
  const [showLink, setShowLink] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checkNote, setCheckNote] = useState<string | null>(null);
  const urlOk = isHttpUrl(url);
  const where = c.platform === 'tiktok' ? 'TikTok' : c.platform === 'both' ? 'Instagram or TikTok' : 'Instagram';

  const copy = async () => {
    try { await navigator.clipboard.writeText(c.hashtag); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* blocked */ }
  };

  const checkNow = async () => {
    setChecking(true);
    setCheckNote(null);
    try {
      if (demo) { await new Promise((r) => setTimeout(r, 1200)); onPosted(); return; }
      const { data, error: fnError } = await getSupabase().functions.invoke('sm-find-post');
      if (fnError) throw fnError;
      const res = data as { found?: number; limited?: boolean; nextAt?: string; message?: string; error?: string };
      if (res.found) { onPosted(); return; }
      if (res.error) setCheckNote(res.error);
      else if (res.message) setCheckNote(res.message);
      else if (res.limited && res.nextAt) {
        setCheckNote(`We just checked. You can check again at ${new Date(res.nextAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}, or paste the link below.`);
      } else {
        setCheckNote(`We couldn't find it yet. Make sure ${c.hashtag} is in the caption and the post is public. You can check again in 15 minutes, or paste the link below.`);
      }
    } catch {
      setCheckNote('We couldn\u2019t check just now. Please try again, or paste the link below.');
    } finally {
      setChecking(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!urlOk) return;
    setBusy(true);
    setError(null);
    try {
      if (!demo) {
        const { error: rpcError } = await getSupabase().rpc('sm_submit_post', { p_invitation: inv.id, p_url: url.trim() });
        if (rpcError) throw rpcError;
      }
      onPosted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save. Please try again.');
      setBusy(false);
    }
  };

  return (
    <Card className={s.panel}>
      <h2 className={s.panelTitle}>Post it now</h2>
      <p className={s.text}>
        Post the approved video publicly on {where}{c.post_deadline ? ` by ${shortDate(c.post_deadline)}` : ''}, with this hashtag in the caption:
      </p>
      <div className={s.hashtagRow}>
        <span className={s.hashtag}>{c.hashtag}</span>
        <button type="button" className={s.copy} onClick={copy} aria-live="polite">{copied ? 'Copied' : 'Copy'}</button>
      </div>
      <p className={s.text}>That&apos;s all: we find your post ourselves, usually by the next morning. Your fee is paid within 3 days.</p>

      <Button block className={s.submit} onClick={checkNow} disabled={checking || busy}>{checking ? 'Looking for your post…' : "I've posted it, check now"}</Button>
      {checkNote && <p role="status" className={s.checkNote}>{checkNote}</p>}

      {!showLink ? (
        <button type="button" className={s.textBtn} onClick={() => setShowLink(true)}>
          Didn&apos;t use the hashtag, or not sure? Paste the link instead
        </button>
      ) : (
        <form onSubmit={submit} noValidate className={s.linkForm}>
          <label htmlFor="post" className={s.label}>Link to your post</label>
          <input
            id="post" type="url" inputMode="url" autoComplete="off" placeholder="https://www.instagram.com/reel/…"
            className={`${s.input} ${touched && !urlOk ? s.inputError : ''}`}
            value={url} onChange={(e) => setUrl(e.target.value)} onBlur={() => setTouched(true)} aria-invalid={touched && !urlOk}
          />
          {touched && !urlOk
            ? <p className={s.error}>Paste the full link, starting with https://</p>
            : <p className={s.hint}>On your post, tap ⋯ then Copy link.</p>}
          {error && <p role="alert" className={s.error}>{error}</p>}
          <Button type="submit" variant="secondary" block className={s.submit} disabled={busy || checking}>{busy ? 'Saving…' : 'Send my link'}</Button>
        </form>
      )}
    </Card>
  );
}

function DraftScreen() {
  const id = useSearchParams().get('id');
  const state = useSuperMom();
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [status, setStatus] = useState<InvitationStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const ready = state.status === 'ready' ? state.data : null;
  const inv = ready?.invitations.find((i) => i.id === id);
  // Big moments: first time she sees her approved draft, and right after she posts.
  const [showApproved, approvedSeen] = useOnce(inv?.status === 'approved' ? `sm_seen_approved_${inv.id}` : null, ready?.demo);
  const [justPosted, setJustPosted] = useState(false);

  useEffect(() => {
    if (!ready || !inv) return;
    let cancelled = false;
    (async () => {
      if ((process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SM_PREVIEW === '1') && ready.demo) {
        const { DEMO_DRAFTS } = await import('@/lib/demo');
        if (!cancelled) setDrafts(DEMO_DRAFTS.filter((d) => d.invitation_id === inv.id));
        return;
      }
      const { data, error } = await getSupabase()
        .from('sm_drafts')
        .select('id, invitation_id, version, link, video_path, video_removed_at, note, submitted_at, decision, feedback, change_items, reviewed_at')
        .eq('invitation_id', inv.id)
        .order('version', { ascending: false });
      if (cancelled) return;
      if (error) setLoadError(error.message);
      else setDrafts((data ?? []) as Draft[]);
    })();
    return () => { cancelled = true; };
  }, [ready, inv]);

  if (state.status === 'error') return <Card className={s.fail}>Couldn&apos;t load this page: {state.message}</Card>;
  if (loadError) return <Card className={s.fail}>Couldn&apos;t load your drafts: {loadError}</Card>;
  if (state.status === 'loading' || (inv && drafts === null)) {
    return (
      <div className={s.body} style={{ paddingTop: 20 }}>
        <Skeleton height={40} width="60%" />
        <Skeleton height={12} />
        <Skeleton height={220} />
      </div>
    );
  }
  if (!inv?.campaign || !drafts) {
    return <Card className={s.fail}>This campaign isn&apos;t available. <Link href="/my-campaigns/">Back to my campaigns</Link></Card>;
  }

  const c = inv.campaign;
  const current = status ?? inv.status;
  const latest = drafts[0];
  const bar = BAR[current] ?? { done: 0 };

  const sent = (d: Draft) => { setDrafts([d, ...drafts]); setStatus('draft_sent'); window.scrollTo({ top: 0 }); };
  const posted = () => { setStatus('posted'); setJustPosted(true); window.scrollTo({ top: 0 }); };

  return (
    <>
      <header className={s.top}>
        <Link href="/my-campaigns/" className={s.back} aria-label="Back to my campaigns">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
        </Link>
        <div className={s.topText}>
          <div className={s.topLabel}>{c.product}</div>
          <h1 className={s.topTitle}>{c.name}</h1>
        </div>
      </header>

      <div className={s.body}>
        <div className={s.steps}>
          <ProgressSteps done={bar.done} attentionAt={bar.attention} />
          <div className={s.stepNames}><span>Brief</span><span>Draft</span><span>Approved</span><span>Posted</span><span>Paid</span></div>
        </div>

        {current === 'invited' && (
          <Card className={s.panel}>
            <h2 className={s.panelTitle}>Accept the brief first</h2>
            <p className={s.text}>Read the brief and accept it before you send a draft.</p>
            <Link href={`/brief/?id=${inv.id}`}><Button block className={s.submit}>View brief</Button></Link>
          </Card>
        )}

        {current === 'accepted' && <DraftForm inv={inv} version={1} userId={ready!.userId} previous={drafts} demo={ready?.demo} onSent={sent} />}

        {current === 'draft_sent' && latest && (
          <Card className={s.panel}>
            <div className={s.panelHead}>
              <h2 className={s.panelTitle}>Version {latest.version} is in review</h2>
              <Pill tone="grey">In review</Pill>
            </div>
            <p className={s.text}>We&apos;ll send you a notification as soon as it&apos;s checked, usually within 24 hours.</p>
            <p className={s.small}>Sent {dateTime(latest.submitted_at)}</p>
          </Card>
        )}

        {current === 'changes_requested' && latest && (
          <>
            <Card className={`${s.panel} ${s.feedback}`}>
              <div className={s.panelHead}>
                <h2 className={s.panelTitle}>Changes asked on version {latest.version}</h2>
                <Pill tone="amber">To fix</Pill>
              </div>
              {latest.feedback && <p className={s.text}>{latest.feedback}</p>}
              {latest.change_items.length > 0 && (
                <ol className={s.changes}>
                  {latest.change_items.map((item, i) => (
                    <li key={item} className={s.change}><span className={s.changeNum}>{i + 1}</span>{item}</li>
                  ))}
                </ol>
              )}
            </Card>
            <DraftForm inv={inv} version={latest.version + 1} userId={ready!.userId} previous={drafts} demo={ready?.demo} onSent={sent} />
          </>
        )}

        {current === 'approved' && (
          <>
            <Card className={`${s.panel} ${s.approved}`}>
              <div className={s.panelHead}>
                <h2 className={s.panelTitle}>Your draft is approved</h2>
                <Pill tone="green">Approved</Pill>
              </div>
              {latest?.feedback && <p className={s.text}>{latest.feedback}</p>}
              {(latest?.video_path || latest?.video_removed_at) && (
                <p className={s.text}>Your video has been deleted from Lumio now that it&apos;s approved. Post the copy on your phone.</p>
              )}
            </Card>
            <PostForm inv={inv} demo={ready?.demo} onPosted={posted} />
          </>
        )}

        {(current === 'posted' || current === 'bonus_locked') && (
          <Card className={`${s.panel} ${s.approved}`}>
            <h2 className={s.panelTitle}>Thank you, your post is in</h2>
            <p className={s.text}>
              Your fee of {money(c.fee, c.currency)} is on its way within 3 days.
              Points for your bonus are counted for the next {c.bonus_days} days.
            </p>
            <Link href="/earnings/"><Button variant="secondary" block className={s.submit}>See earnings</Button></Link>
          </Card>
        )}

        {drafts.length > 0 && (
          <section className={s.history} aria-label="Your versions">
            <h2 className={s.historyTitle}>Your versions</h2>
            {drafts.map((d) => (
              <Card key={d.id} className={s.version}>
                <div>
                  <div className={s.versionName}>
                    Version {d.version}{' '}
                    {d.decision === 'approved' && <Pill tone="green">Approved</Pill>}
                    {d.decision === 'changes' && <Pill tone="amber">Changes asked</Pill>}
                    {!d.decision && <Pill tone="grey">In review</Pill>}
                  </div>
                  <div className={s.versionDate}>Sent {dateTime(d.submitted_at)}</div>
                </div>
                {d.video_path
                  ? <WatchButton path={d.video_path} demo={ready?.demo} />
                  : d.video_removed_at
                    ? <span className={s.versionGone}>Video deleted after review</span>
                    : d.link
                      ? <a href={d.link} target="_blank" rel="noopener noreferrer" className={s.versionLink}>Open</a>
                      : null}
              </Card>
            ))}
          </section>
        )}
      </div>

      {showApproved && current === 'approved' && (
        <Celebrate icon="check" eyebrow={c.name} title="Your draft is approved!"
          text={`${latest?.feedback ? `“${latest.feedback}” ` : ''}Now post it with ${c.hashtag} in your caption.`}
          action="Post it now" onDone={approvedSeen} />
      )}
      {justPosted && (
        <Celebrate icon="money" eyebrow="Your post is in" title="Your fee is on its way" amount={c.fee} currency={c.currency}
          text={`We pay it to your mobile money within 3 days. Every like, comment, save and share for the next ${c.bonus_days} days adds to your bonus.`}
          action="Done" onDone={() => setJustPosted(false)} />
      )}
    </>
  );
}

export default function DraftPage() {
  return (
    <main className="phone">
      <Suspense fallback={null}>
        <DraftScreen />
      </Suspense>
    </main>
  );
}
