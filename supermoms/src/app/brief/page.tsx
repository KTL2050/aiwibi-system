'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { setAskLumioContext } from '@/lib/askLumio';
import { Button, Card, Celebrate, Pill, Skeleton } from '@/components/ui';
import { getSupabase } from '@/lib/supabase';
import { useSuperMom } from '@/lib/useSuperMom';
import { money, shortDate, type Campaign } from '@/lib/types';
import s from './page.module.css';

const PLATFORM = { instagram: 'Instagram', tiktok: 'TikTok', both: 'IG + TikTok' };

function Tick({ ok }: { ok: boolean }) {
  return ok ? (
    <svg className={s.ruleIcon} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--green-text)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-label="Do"><path d="M5 12l5 5 9-10" /></svg>
  ) : (
    <svg className={s.ruleIcon} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--red-text)" strokeWidth="2.4" strokeLinecap="round" aria-label="Don't"><path d="M6 6l12 12M18 6L6 18" /></svg>
  );
}

function Earnings({ c }: { c: Campaign }) {
  const points = [
    { label: 'Like', value: c.pts_like },
    { label: 'Comment', value: c.pts_comment },
    { label: 'Save', value: c.pts_save },
    { label: 'Share', value: c.pts_share },
  ];
  return (
    <Card className={s.earn}>
      <div className={s.earnTop}>
        <div>
          <div className={s.earnLabel}>Fee for the video</div>
          <div className={s.earnFee}>{money(c.fee, c.currency)}</div>
        </div>
        <div className={s.earnBonus}>+ bonus up to<br /><b>{money(c.max_bonus, c.currency)}</b></div>
      </div>
      <div className={s.points}>
        {points.map((p) => (
          <div key={p.label} className={s.point}>
            <div className={s.pointValue}>{p.value}</div>
            <div className={s.pointLabel}>{p.label}</div>
          </div>
        ))}
      </div>
      <p className={s.earnNote}>
        Points are counted for {c.bonus_days} days after you post. Each point is worth {money(c.point_value, c.currency)}.
        The fee is paid once we find your post.
      </p>
    </Card>
  );
}

function Brief() {
  const id = useSearchParams().get('id');
  // Ask Lumio (the floating chat) answers about this campaign.
  useEffect(() => {
    setAskLumioContext(id ? { page: 'brief', invitationId: id } : { page: 'other' });
    return () => setAskLumioContext({ page: 'other' });
  }, [id]);
  const router = useRouter();
  const state = useSuperMom();
  const [busy, setBusy] = useState<'accept' | 'decline' | null>(null);
  const [confirmDecline, setConfirmDecline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);

  if (state.status === 'error') return <Card className={s.error}>Couldn&apos;t load this brief: {state.message}</Card>;
  if (state.status === 'loading') {
    return (
      <>
        <Skeleton height={260} style={{ borderRadius: 0 }} />
        <div className={s.body} style={{ display: 'grid', gap: 12 }}>
          <Skeleton height={28} width="70%" />
          <Skeleton height={60} />
          <Skeleton height={150} />
        </div>
      </>
    );
  }

  const inv = state.data.invitations.find((i) => i.id === id);
  const c = inv?.campaign;
  if (!inv || !c) {
    return <Card className={s.error}>This brief isn&apos;t available. It may have been cancelled. <Link href="/my-campaigns/">Back to my campaigns</Link></Card>;
  }

  const respond = async (accept: boolean) => {
    setBusy(accept ? 'accept' : 'decline');
    setError(null);
    try {
      if (!state.data.demo) {
        const { error: rpcError } = await getSupabase().rpc('sm_respond', { p_invitation: inv.id, p_accept: accept });
        if (rpcError) throw rpcError;
      }
      if (accept) setAccepted(true);
      else router.push('/my-campaigns/');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
      setBusy(null);
    }
  };

  return (
    <>
      <div className={s.hero}>
        {c.image_url
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={c.image_url} alt={c.product ?? c.name} className={s.heroImg} />
          : <div className={s.heroFallback}>{c.product ?? c.name}</div>}
        <Link href="/my-campaigns/" className={s.back} aria-label="Back to my campaigns">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
        </Link>
        <div className={s.heroText}>
          <Pill tone="gold">By invitation</Pill>
          <div className={s.product}>{c.product}</div>
          <h1 className={s.title}>{c.name}</h1>
        </div>
      </div>

      <div className={s.body}>

        <div className={s.facts}>
          <Card className={s.fact}><div className={s.factLabel}>Length</div><div className={s.factValue}>{c.tier === 'short' ? '15–30 sec' : '45–90 sec'}</div></Card>
          <Card className={s.fact}><div className={s.factLabel}>Post by</div><div className={s.factValue}>{shortDate(c.post_deadline) || 'Open'}</div></Card>
          <Card className={s.fact}><div className={s.factLabel}>Where</div><div className={s.factValue}>{PLATFORM[c.platform]}</div></Card>
        </div>

        <Earnings c={c} />

        {c.brief && (
          <section className={s.section}>
            <h2 className={s.sectionTitle}>The brief</h2>
            <p className={s.briefText}>{c.brief}</p>
          </section>
        )}

        {(c.dos.length > 0 || c.donts.length > 0) && (
          <section className={s.section}>
            <h2 className={s.sectionTitle}>Do&apos;s and don&apos;ts</h2>
            <ul className={s.rules}>
              {c.dos.map((d) => <li key={`do-${d}`} className={s.rule}><Tick ok />{d}</li>)}
              {c.donts.map((d) => <li key={`dont-${d}`} className={s.rule}><Tick ok={false} />{d}</li>)}
            </ul>
          </section>
        )}

        <section className={s.section}>
          <h2 className={s.sectionTitle}>Hashtag</h2>
          <p className={s.briefText}>Use <b>{c.hashtag}</b> in your caption when you post.</p>
        </section>

        {error && <p role="alert" className={s.briefText} style={{ color: 'var(--red-text)', marginTop: 16 }}>{error}</p>}
      </div>

      <div className={s.bar}>
        {inv.status === 'declined' ? (
          <>
            <span className={s.barNote}>You said not now to this one.</span>
            <Button variant="secondary" onClick={() => router.push('/campaigns/')}>Your campaigns</Button>
          </>
        ) : inv.status !== 'invited' ? (
          <>
            <span className={s.barNote}>You accepted this brief.</span>
            <Button onClick={() => router.push(`/draft/?id=${inv.id}`)}>Go to draft</Button>
          </>
        ) : confirmDecline ? (
          <>
            <Button variant="secondary" onClick={() => setConfirmDecline(false)} disabled={!!busy}>Keep it</Button>
            <Button onClick={() => respond(false)} disabled={!!busy} style={{ background: 'var(--red-text)' }}>
              {busy === 'decline' ? 'Declining…' : 'Yes, decline'}
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={() => setConfirmDecline(true)} disabled={!!busy}>Not now</Button>
            <Button onClick={() => respond(true)} disabled={!!busy}>{busy === 'accept' ? 'Accepting…' : 'Accept brief'}</Button>
          </>
        )}
      </div>

      {accepted && (
        <Celebrate eyebrow={c.name} title="You’re in! Time to film." amount={c.fee} currency={c.currency}
          text={`That’s your fee once your post is live, plus a bonus of up to ${money(c.max_bonus, c.currency)}. ${c.post_deadline ? `Your post is due by ${shortDate(c.post_deadline)}.` : ''}`}
          action="Start my draft" onDone={() => router.push(`/draft/?id=${inv.id}`)} />
      )}
    </>
  );
}

export default function BriefPage() {
  return (
    <main className="phone">
      <Suspense fallback={<Skeleton height={260} style={{ borderRadius: 0 }} />}>
        <Brief />
      </Suspense>
    </main>
  );
}
