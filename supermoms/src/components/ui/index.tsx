'use client';

import Link from 'next/link';
import * as React from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import s from './ui.module.css';

const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(' ');

export function Card({ children, className, style }: { children: ReactNode; className?: string; style?: React.CSSProperties }) {
  return <div className={cx(s.card, className)} style={style}>{children}</div>;
}

export type PillTone = 'brand' | 'gold' | 'green' | 'amber' | 'red' | 'grey';
export function Pill({ tone = 'brand', children }: { tone?: PillTone; children: ReactNode }) {
  return <span className={cx(s.pill, s[`pill_${tone}`])}>{children}</span>;
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'white'; block?: boolean };
export function Button({ variant = 'primary', block, className, ...rest }: BtnProps) {
  return <button className={cx(s.btn, s[`btn_${variant}`], block && s.btn_block, className)} {...rest} />;
}

/** 5-segment progress bar. `done` filled purple, `attentionAt` (0-based) shown amber. */
export function ProgressSteps({ done, attentionAt, total = 5 }: { done: number; attentionAt?: number; total?: number }) {
  return (
    <div className={s.steps} aria-label={`Step ${Math.min(done + 1, total)} of ${total}`}>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={cx(s.step, i < done && s.step_done, i === attentionAt && s.step_attention)} />
      ))}
    </div>
  );
}

export function initials(name?: string | null) {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || '?';
}

export function Avatar({ name, size = 44, gold, photo }: { name?: string | null; size?: number; gold?: boolean; photo?: string | null }) {
  const [bad, setBad] = React.useState<string | null>(null); // a broken photo link falls back to initials
  const inner = (
    <span className={s.avatar} style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {photo && photo !== bad ? <img src={photo} alt="" className={s.avatarImg} onError={() => setBad(photo)} /> : initials(name)}
    </span>
  );
  return gold ? <span className={s.avatar_ring}>{inner}</span> : inner;
}

export function Skeleton({ height, width = '100%', style }: { height: number; width?: number | string; style?: React.CSSProperties }) {
  return <div className={s.skeleton} style={{ height, width, ...style }} />;
}

const ICONS = {
  home: <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />,
  campaigns: <><rect x="4" y="3" width="16" height="18" rx="4" /><path d="M9 3v18" /></>,
  earnings: <><rect x="2" y="6" width="20" height="13" rx="3" /><circle cx="12" cy="12.5" r="2.5" /></>,
  profile: <><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></>,
};
export type NavKey = keyof typeof ICONS;
const NAV: { key: NavKey; label: string; href: string }[] = [
  { key: 'home', label: 'Home', href: '/' },
  { key: 'campaigns', label: 'Campaigns', href: '/campaigns/' },
  { key: 'earnings', label: 'Earnings', href: '/earnings/' },
  { key: 'profile', label: 'Me', href: '/profile/' },
];

export function BottomNav({ active }: { active?: NavKey }) {
  return (
    <nav className={s.nav} aria-label="Super Moms menu">
      {NAV.map((n) => {
        const on = n.key === active;
        return (
          <Link key={n.key} href={n.href} className={cx(s.nav_item, on && s.nav_active)} aria-current={on ? 'page' : undefined}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9}
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[n.key]}</svg>
            {n.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function StarIcon({ size = 12, color = 'var(--gold-star)' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.4"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3l2.6 5.5 6 .8-4.4 4.2 1.1 6L12 16.6 6.7 19.5l1.1-6L3.4 9.3l6-.8z" />
    </svg>
  );
}

const CONFETTI = ['var(--marigold)', '#fff', 'var(--violet)', 'var(--coral)', '#f7d27f'];

/** Full-screen celebration for the big moments: brief accepted, draft approved, money paid. */
export function Celebrate({ eyebrow, title, amount, currency, text, action, onDone, icon = 'star' }: {
  eyebrow: string; title: string; amount?: number; currency?: string; text?: string;
  action: string; onDone: () => void; icon?: 'star' | 'check' | 'money';
}) {
  const pieces = Array.from({ length: 36 }, (_, i) => {
    const r = (n: number) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1; // fixed pattern, no Math.random in render
    return {
      left: `${r(1) * 100}%`, background: CONFETTI[i % CONFETTI.length],
      animationDuration: `${2.2 + r(2) * 1.8}s`, animationDelay: `${r(3) * 0.6}s`,
      '--dx': `${(r(4) - 0.5) * 160}px`, '--spin': `${360 + r(5) * 720}deg`,
    } as React.CSSProperties;
  });
  const glyph = icon === 'check'
    ? <path d="M5 12.5l4.5 4.5L19 7.5" />
    : icon === 'money'
      ? <><rect x="2.5" y="6" width="19" height="12.5" rx="3" /><circle cx="12" cy="12.25" r="2.6" /></>
      : <path d="M12 3l2.6 5.5 6 .8-4.4 4.2 1.1 6L12 16.6 6.7 19.5l1.1-6L3.4 9.3l6-.8z" />;
  return (
    <div className={s.party} role="dialog" aria-modal="true" aria-labelledby="party-title">
      <div className={s.confetti} aria-hidden="true">{pieces.map((st, i) => <i key={i} style={st} />)}</div>
      <div className={s.partyBadge}>
        <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{glyph}</svg>
      </div>
      <div className={s.partyEyebrow}>{eyebrow}</div>
      <h2 id="party-title" className={s.partyTitle}>{title}</h2>
      {amount != null && <div className={s.partyAmount}><small>{currency}</small>{new Intl.NumberFormat('en-UG').format(amount)}</div>}
      {text && <p className={s.partyText}>{text}</p>}
      <button type="button" className={s.partyBtn} onClick={onDone} autoFocus>{action}</button>
    </div>
  );
}

/** Shows a celebration once per thing (kept in this phone's storage). Demo mode shows it every time. */
export function useOnce(key: string | null, demo?: boolean) {
  const [seen, setSeen] = React.useState(true);
  React.useEffect(() => {
    if (!key) return;
    const id = requestAnimationFrame(() => setSeen(!demo && localStorage.getItem(key) === '1'));
    return () => cancelAnimationFrame(id);
  }, [key, demo]);
  const done = () => { if (key) localStorage.setItem(key, '1'); setSeen(true); };
  return [!seen, done] as const;
}
