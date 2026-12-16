'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { Button, Card, Celebrate, Pill, ProgressSteps, Skeleton, useOnce } from '@/components/ui';
import { getSupabase } from '@/lib/supabase';
import { useSuperMom } from '@/lib/useSuperMom';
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

function DraftForm({ inv, version, demo, onSent }: {
  inv: Invitation; version: number; demo?: boolean; onSent: (d: Draft) => void;
}) {
  const [link, setLink] = useState('');
  const [note, setNote] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const linkOk = isHttpUrl(link);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!linkOk) return;
    setBusy(true);
    setError(null);
    try {
      let id = `demo-${version}`;
      if (!demo) {
        const { data, error: rpcError } = await getSupabase().rpc('sm_submit_draft', {
          p_invitation: inv.id, p_link: link.trim(), p_note: note.trim() || null,
        });
        if (rpcError) throw rpcError;
        id = data as string;
      }
      onSent({
        id, invitation_id: inv.id, version, link: link.trim(), note: note.trim() || null,
        submitted_at: new Date().toISOString(), decision: null, feedback: null, change_items: [], reviewed_at: null,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send. Please try again.');
      setBusy(false);
    }
  };

  return (
    <Card className={s.panel}>
      <form onSubmit={submit} noValidate>
        <h2 className={s.panelTitle}>{version === 1 ? 'Send your draft' : `Send version ${version}`}</h2>
        <p className={s.text}>Upload your video to Google Drive and paste the share link here. Don&apos;t post it on Instagram yet.</p>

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

        <label htmlFor="note" className={s.label}>Note for the reviewer <span style={{ color: 'var(--muted)', fontWeight: 400 }}>(optional)</span></label>
        <textarea id="note" className={s.textarea} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)}
          placeholder={version === 1 ? 'Anything we should know?' : 'What did you change?'} />

        {error && <p role="alert" className={s.error}>{error}</p>}
        <Button type="submit" block className={s.submit} disabled={busy}>{busy ? 'Sending…' : 'Send for review'}</Button>
      </form>
    </Card>
  );
}

function PostForm({ inv, demo, onPosted }: { inv: Invitation; demo?: boolean; onPosted: () => void }) {
  const c = inv.campaign!;
  const [url, setUrl] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const urlOk = isHttpUrl(url);

  const copy = async () => {
    try { await navigator.clipboard.writeText(c.hashtag); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* blocked */ }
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
      <form onSubmit={submit} noValidate>
        <h2 className={s.panelTitle}>Post it now</h2>
        <p className={s.text}>
          Post the approved video publicly on {c.platform === 'tiktok' ? 'TikTok' : 'Instagram'}
          {c.post_deadline ? ` by ${shortDate(c.post_deadline)}` : ''}, with this hashtag in the caption:
        </p>
        <div className={s.hashtagRow}>
          <span className={s.hashtag}>{c.hashtag}</span>
          <button type="button" className={s.copy} onClick={copy} aria-live="polite">{copied ? 'Copied' : 'Copy'}</button>
        </div>

        <label htmlFor="post" className={s.label}>Link to your post</label>
        <input
          id="post" type="url" inputMode="url" autoComplete="off" placeholder="https://www.instagram.com/reel/…"
          className={`${s.input} ${touched && !urlOk ? s.inputError : ''}`}
          value={url} onChange={(e) => setUrl(e.target.value)} onBlur={() => setTouched(true)} aria-invalid={touched && !urlOk}
        />
        {touched && !urlOk
          ? <p className={s.error}>Paste the full link, starting with https://</p>
          : <p className={s.hint}>On your post, tap ⋯ then Copy link. Your fee is paid within 3 days.</p>}

        {error && <p role="alert" className={s.error}>{error}</p>}
        <Button type="submit" block className={s.submit} disabled={busy}>{busy ? 'Saving…' : "I've posted it"}</Button>
      </form>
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
        .select('id, invitation_id, version, link, note, submitted_at, decision, feedback, change_items, reviewed_at')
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

        {current === 'accepted' && <DraftForm inv={inv} version={1} demo={ready?.demo} onSent={sent} />}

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
            <DraftForm inv={inv} version={latest.version + 1} demo={ready?.demo} onSent={sent} />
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
                <a href={d.link} target="_blank" rel="noopener noreferrer" className={s.versionLink}>Open</a>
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
