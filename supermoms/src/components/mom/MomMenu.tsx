'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { getSupabase } from '@/lib/supabase';
import { useUnreadCount } from '@/lib/notifications';
import { LOGIN } from '@/lib/useSuperMom';
import s from './mom.module.css';

/*
  The Super Moms menu, in the same look as Lumio Admin: a dark side menu with the
  Lumio logo on a computer, a top bar with a slide-in drawer on a phone, and the bell.
  Each page puts <BottomNav active="…" /> (components/ui) at the end, which draws this.
*/

export type MomKey = 'dashboard' | 'mycampaigns' | 'campaigns' | 'earnings' | 'profile';
const NAV: { key: MomKey; label: string; href: string }[] = [
  { key: 'dashboard', label: 'Dashboard', href: '/' },
  { key: 'mycampaigns', label: 'My campaigns', href: '/my-campaigns/' },
  { key: 'campaigns', label: 'All campaigns', href: '/campaigns/' },
  { key: 'earnings', label: 'Earnings', href: '/earnings/' },
  { key: 'profile', label: 'Me', href: '/profile/' },
];

const Bell = ({ unread, className }: { unread: number | null; className: string }) => (
  <Link href="/notifications/" className={className} aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" />
    </svg>
    {!!unread && <span className={s.bellCount}>{unread > 9 ? '9+' : unread}</span>}
  </Link>
);

export function MomMenu({ active }: { active?: MomKey }) {
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [demo, setDemo] = useState(false);
  const unread = useUnreadCount(ready, demo);

  useEffect(() => {
    // Sample mode is the local design preview only (same rule as useSuperMom).
    const preview = process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SM_PREVIEW === '1';
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once after the page is in the browser
    setDemo(preview && !!(new URLSearchParams(window.location.search).get('demo') || sessionStorage.getItem('sm_demo')));
    setReady(true);
  }, []);

  // Phone menu: Escape closes it, and the page behind does not scroll while it is open.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [open]);

  return (
    <div className={s.frame}>
      {/* Phone only: top bar with the menu button, the logo and the bell */}
      <header className={s.mbar}>
        <button type="button" className={s.menuBtn} onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open} aria-controls="mom-menu">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
        </button>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={s.mlogo} src="/sm/lumio-logo-white.png" alt="Lumio" width={596} height={183} />
        <Bell unread={unread} className={s.bell} />
      </header>
      {open && <div className={s.scrim} onClick={() => setOpen(false)} aria-hidden="true" />}

      {/* Computer only: the bell, top right */}
      <Bell unread={unread} className={`${s.bell} ${s.bellDesk}`} />

      <aside id="mom-menu" className={`${s.side} ${open ? s.sideOpen : ''}`} aria-label="Super Moms menu">
        <div className={s.brand}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className={s.logo} src="/sm/lumio-logo-white.png" alt="Lumio" width={596} height={183} /> <span className={s.brandTag}>Super Moms</span>
          <button type="button" className={s.closeBtn} onClick={() => setOpen(false)} aria-label="Close menu">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
        <nav className={s.nav}>
          {NAV.map((n) => (
            <Link key={n.key} href={n.href} onClick={() => setOpen(false)} className={`${s.navItem} ${n.key === active ? s.navOn : ''}`}
              aria-current={n.key === active ? 'page' : undefined}>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className={s.sideFoot}>
          <button type="button" className={s.signOut} onClick={async () => {
            if (!demo) await getSupabase().auth.signOut();
            window.location.href = LOGIN;
          }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" />
            </svg>
            Sign out
          </button>
        </div>
      </aside>
    </div>
  );
}
