'use client';

import Link from 'next/link';
import { Bricolage_Grotesque } from 'next/font/google';
import { useEffect, useState } from 'react';
import { initials } from '@/components/ui';
import { useSuperMom } from '@/lib/useSuperMom';
import { useUnreadCount } from '@/lib/notifications';
import { shortDate, type Invitation, type InvitationStatus, type Payment } from '@/lib/types';
import s from './page.module.css';

const bricolage = Bricolage_Grotesque({ subsets: ['latin'], weight: ['600', '700'], variable: '--font-bricolage', display: 'swap' });

// The 5 steps of every campaign, shown like story bars: Brief, Draft, Approved, Posted, Paid.
const STEP: Record<InvitationStatus, { done: number; fix?: boolean; label: string; tone?: 'gold' | 'coral' | 'leaf' }> = {
  invited: { done: 0, label: 'New invitation', tone: 'gold' },
  accepted: { done: 1, label: 'Send draft' },
  draft_sent: { done: 1, label: 'In review' },
  changes_requested: { done: 1, fix: true, label: 'Fix draft', tone: 'coral' },
  approved: { done: 3, label: 'Ready to post', tone: 'gold' },
  posted: { done: 4, label: 'Bonus counting', tone: 'leaf' },
  bonus_locked: { done: 5, label: 'Complete', tone: 'leaf' },
  declined: { done: 0, label: 'Declined' },
  cancelled: { done: 0, label: 'Cancelled' },
};
const PRIORITY: InvitationStatus[] = ['changes_requested', 'approved', 'invited', 'accepted', 'draft_sent'];

const fmt = (n: number) => new Intl.NumberFormat('en-UG').format(Math.round(n));
const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
const daysUntil = (iso: string) => Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86400_000));
const deadlineText = (iso: string | null) => {
  if (!iso) return '';
  const d = daysUntil(`${iso}T23:59:59`);
  return d === 0 ? 'Post by today' : d === 1 ? 'Post by tomorrow' : `Post by ${shortDate(iso)}`;
};
const pageFor = (inv: Invitation) =>
  inv.status === 'invited' ? `/brief/?id=${inv.id}` : `/draft/?id=${inv.id}`;

/** Counts a number up from 0 once, unless the user prefers reduced motion. */
function useCountUp(target: number, ms = 900) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    const dur = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : ms;
    let raf = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const p = dur ? Math.min(1, (t - start) / dur) : 1;
      setValue(target * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return value;
}

function Segments({ status }: { status: InvitationStatus }) {
  const st = STEP[status];
  return (
    <div className={s.segments} aria-label={`Step ${Math.min(st.done + 1, 5)} of 5`}>
      {Array.from({ length: 5 }, (_, i) => {
        const cls = i < st.done ? s.segmentDone : i === st.done && st.fix ? s.segmentFix : i === st.done ? s.segmentNow : '';
        return <div key={i} className={`${s.segment} ${cls}`}><span /></div>;
      })}
    </div>
  );
}

function StoryCard({ inv }: { inv: Invitation }) {
  const [copied, setCopied] = useState(false);
  const c = inv.campaign!;
  const copy = async () => {
    try { await navigator.clipboard.writeText(c.hashtag); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* blocked */ }
  };

  const copyText: Record<string, { eyebrow: string; title: string; body: string; cta: string }> = {
    changes_requested: { eyebrow: 'Step 2 of 5 · Changes asked', title: 'Two small fixes and you’re there', body: 'See what to change, film it again and send version 2.', cta: 'See the fixes' },
    approved: { eyebrow: `Step 4 of 5 · ${deadlineText(c.post_deadline) || 'Ready to post'}`, title: 'Post your approved video', body: 'Put this hashtag in your caption so we can find your post.', cta: 'Post it' },
    invited: { eyebrow: 'New invitation', title: `Earn UGX ${fmt(c.fee)} + bonus`, body: `${c.tier === 'short' ? '15–30' : '45–90'} second video for ${c.product ?? 'Aiwibi'}. Up to UGX ${fmt(c.max_bonus)} more from likes and shares.`, cta: 'Read the brief' },
    accepted: { eyebrow: 'Step 2 of 5 · Your draft', title: 'Film it and send your draft', body: 'Upload to Google Drive and paste the link. We check it within a day.', cta: 'Send draft' },
    draft_sent: { eyebrow: 'Step 2 of 5 · In review', title: 'We’re watching your draft', body: 'You’ll get a notification as soon as it’s checked.', cta: 'View draft' },
  };
  const t = copyText[inv.status];

  return (
    <article className={`${s.story} ${s.rise}`} aria-label={`${c.name}: your next step`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {c.image_url && <img className={s.storyImg} src={c.image_url} alt="" />}
      <div className={s.storyShade} />
      <Segments status={inv.status} />
      <div className={s.storyHead}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <span className={s.brandChip}><img src="/sm/brand/aiwibi.png" alt="Aiwibi" /></span>
        <span className={s.storyHeadText}><b>{c.name}</b>{c.product}</span>
      </div>
      <div className={s.storyBody}>
        <div className={s.eyebrow}>{t.eyebrow}</div>
        <h2 className={s.storyTitle}>{t.title}</h2>
        <p className={s.storyText}>{t.body}</p>
        <div className={s.storyActions}>
          {inv.status === 'approved' ? (
            <>
              <div className={s.hashtag}>
                <span>{c.hashtag}</span>
                <button type="button" className={`${s.copy} ${s.press}`} onClick={copy} aria-live="polite">{copied ? 'Copied ✓' : 'Copy'}</button>
              </div>
              <Link href={pageFor(inv)} className={`${s.go} ${s.press}`}>{t.cta} →</Link>
            </>
          ) : (
            <Link href={pageFor(inv)} className={`${s.go} ${s.goWide} ${s.press}`}>{t.cta} →</Link>
          )}
        </div>
      </div>
    </article>
  );
}

function Money({ payments }: { payments: Payment[] }) {
  const now = new Date();
  const earned = payments
    .filter((p) => p.status === 'paid' && p.paid_at && new Date(p.paid_at).getMonth() === now.getMonth() && new Date(p.paid_at).getFullYear() === now.getFullYear())
    .reduce((a, p) => a + p.amount, 0);
  const due = payments.filter((p) => p.status === 'due' || p.status === 'review');
  const dueSum = due.reduce((a, p) => a + p.amount, 0);
  const shown = useCountUp(earned);
  const nextDue = due.map((p) => p.due_date).filter(Boolean).sort()[0] ?? null;

  return (
    <section className={s.rise} style={{ animationDelay: '120ms' }} aria-label="Your money">
      <div className={s.money}>
        <div>
          <div className={s.moneyLabel}>Paid to you in {now.toLocaleDateString('en-GB', { month: 'long' })}</div>
          <div className={s.moneyBig}><small>UGX</small>{fmt(shown)}</div>
        </div>
        <Link href="/earnings/" className={s.moneyLink}>Earnings →</Link>
      </div>
      {dueSum > 0 && (
        <div className={s.dueLine}>
          <span className={s.dueDot} aria-hidden="true" />
          <span><b>UGX {fmt(dueSum)}</b> on its way to your MoMo{nextDue ? ` by ${shortDate(nextDue)}` : ''}</span>
        </div>
      )}
    </section>
  );
}

function BonusMeter({ inv }: { inv: Invitation }) {
  const c = inv.campaign!;
  const pts = inv.points ?? 0;
  const amount = Math.min(c.max_bonus, pts * c.point_value);
  const shown = useCountUp(amount, 1200);
  const pct = c.max_bonus ? Math.max(3, (amount / c.max_bonus) * 100) : 0;
  const left = inv.bonus_locks_at ? daysUntil(inv.bonus_locks_at) : null;

  return (
    <section className={`${s.bonus} ${s.rise}`} style={{ animationDelay: '220ms' }} aria-label="Bonus earning now">
      <div className={s.bonusTop}>
        <span className={s.bonusLive}><i aria-hidden="true" />Bonus earning now</span>
        {left != null && <span className={s.bonusLocks}>{left === 0 ? 'Locks today' : `Locks in ${left} day${left === 1 ? '' : 's'}`}</span>}
      </div>
      <div className={s.bonusName}>{c.name}</div>
      <div className={s.bonusAmount}>UGX {fmt(shown)}<span>from {fmt(pts)} points</span></div>
      <div className={s.meter} role="progressbar" aria-valuemin={0} aria-valuemax={c.max_bonus} aria-valuenow={amount}><span style={{ width: `${pct}%` }} /></div>
      <div className={s.bonusFoot}><span>Every like, comment, save and share counts</span><span>max {fmt(c.max_bonus)}</span></div>
    </section>
  );
}

function Rail({ items }: { items: Invitation[] }) {
  return (
    <section className={s.rise} style={{ animationDelay: '300ms' }} aria-label="Your campaigns">
      <div className={s.railHead}>
        <h2 className={s.railTitle}>Your campaigns</h2>
        <span className={s.railCount}>{items.length} active</span>
      </div>
      <div className={s.rail}>
        {items.map((inv) => {
          const st = STEP[inv.status];
          const c = inv.campaign!;
          return (
            <Link key={inv.id} href={pageFor(inv)} className={`${s.poster} ${s.press}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {c.image_url && <img src={c.image_url} alt="" loading="lazy" />}
              <div className={s.posterBars} aria-hidden="true">
                {Array.from({ length: 5 }, (_, i) => <span key={i} className={i < st.done ? s.on : ''} />)}
              </div>
              <div className={s.posterBody}>
                <div className={s.posterName}>{c.name}</div>
                <span className={`${s.status} ${st.tone ? s[`st_${st.tone}`] : ''}`}>{st.label}</span>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

const NAV = [
  { href: '/', label: 'Home', icon: <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" /> },
  { href: '/campaigns/', label: 'Campaigns', icon: <><rect x="4" y="3" width="16" height="18" rx="4" /><path d="M9 3v18" /></> },
  { href: '/earnings/', label: 'Earnings', icon: <><rect x="2" y="6" width="20" height="13" rx="3" /><circle cx="12" cy="12.5" r="2.5" /></> },
  { href: '/profile/', label: 'Me', icon: <><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></> },
];

export default function Home() {
  const state = useSuperMom();
  const data = state.status === 'ready' ? state.data : null;
  const active = data?.invitations.filter((i) => !['declined', 'cancelled', 'bonus_locked'].includes(i.status) && i.campaign) ?? [];
  const next = PRIORITY.map((p) => active.find((i) => i.status === p)).find(Boolean);
  const earning = active.find((i) => i.status === 'posted' && (i.points ?? 0) > 0);
  const firstName = data?.fullName?.split(' ')[0] ?? '';
  const unread = useUnreadCount(!!data, data?.demo);

  return (
    <main className={`${s.screen} ${bricolage.variable}`}>
      <header className={s.top}>
        <span className={s.wordmark}>lumio<i aria-hidden="true" /> <span className={s.tag}>Super Moms</span></span>
        <Link href="/notifications/" className={`${s.bell} ${s.press}`} aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" />
          </svg>
          {!!unread && <span className={s.bellDot} />}
        </Link>
      </header>

      {state.status === 'error' && <p className={s.fail}>Couldn&apos;t load your page: {state.message}. Pull down to try again.</p>}

      {state.status === 'loading' && <><div style={{ height: 96 }} /><div className={s.skel} /></>}

      {data && (
        <>
          <div className={`${s.hello} ${s.rise}`}>
            <span className={s.face}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {data.photoUrl ? <img src={data.photoUrl} alt="" /> : <span className={s.initials}>{initials(data.fullName)}</span>}
            </span>
            <div>
              <div className={s.helloSmall}>{greeting()},</div>
              <h1 className={s.helloName}>{firstName || 'Super Mom'}</h1>
            </div>
          </div>

          {next ? <StoryCard inv={next} /> : (
            <section className={`${s.empty} ${s.rise}`}>
              <div className={s.emptyTitle}>Your first paid campaign is on its way</div>
              <p className={s.emptyText}>When Aiwibi invites you, the brief appears here and your phone buzzes. Meanwhile, keep posting on Lumio: it’s how we pick who to invite first.</p>
            </section>
          )}

          {data.payments.length > 0 && <Money payments={data.payments} />}
          {earning && <BonusMeter inv={earning} />}
          {active.length > 0 && <Rail items={active} />}
        </>
      )}

      <nav className={s.nav} aria-label="Super Moms menu">
        {NAV.map((n, i) => (
          <Link key={n.href} href={n.href} className={`${s.navItem} ${i === 0 ? s.navOn : ''}`} aria-current={i === 0 ? 'page' : undefined}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{n.icon}</svg>
            {n.label}
          </Link>
        ))}
      </nav>
    </main>
  );
}
