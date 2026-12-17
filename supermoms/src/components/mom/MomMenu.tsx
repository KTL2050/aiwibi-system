'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { getSupabase } from '@/lib/supabase';
import { useUnreadCount } from '@/lib/notifications';
import { LOGIN } from '@/lib/useSuperMom';
import { pickPhoto } from '@/lib/photo';
import { HowItWorks, HOW_SEEN_KEY } from './HowItWorks';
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

/** "DENIS NAMUGGA" or "denis" → "Denis": first name, first letter capital. */
export const firstNameOf = (full: string | null | undefined) => {
  const f = (full ?? '').trim().split(/\s+/)[0] ?? '';
  return f ? f.charAt(0).toUpperCase() + f.slice(1).toLowerCase() : '';
};
const initialsOf = (name: string | null) => (name ?? '').trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?';

export function MomMenu({ active, greeting }: { active?: MomKey; greeting?: string }) {
  const [open, setOpen] = useState(false);
  const [me, setMe] = useState<{ name: string | null; photo: string | null } | null>(null);
  const [badPhoto, setBadPhoto] = useState(false);
  const [how, setHow] = useState(false);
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

  // Her name and photo for the menu (her own upload first, then her account photo).
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    (async () => {
      // sample mode (design preview only; never in the live build)
      if ((process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SM_PREVIEW === '1') && demo) { if (!cancelled) setMe({ name: 'Grace Achieng', photo: null }); return; }
      if (demo) return;
      const sb = getSupabase();
      const { data: { session } } = await sb.auth.getSession();
      if (!session) return;
      const [p, acc] = await Promise.all([
        sb.from('profiles').select('full_name, avatar_url').eq('id', session.user.id).maybeSingle(),
        sb.from('social_accounts').select('platform, avatar_url').eq('user_id', session.user.id),
      ]);
      if (!cancelled) setMe({ name: p.data?.full_name ?? null, photo: pickPhoto(p.data?.avatar_url, acc.error ? [] : acc.data ?? []) });
    })();
    return () => { cancelled = true; };
  }, [ready, demo]);

  // "How it works" opens by itself on her first visit on this phone (once we know who she is).
  useEffect(() => {
    if (!me) return;
    let seen = true;
    try { seen = !!localStorage.getItem(HOW_SEEN_KEY); } catch { /* storage blocked: don't nag */ }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once after her profile loads
    if (!seen) setHow(true);
  }, [me]);
  const closeHow = useCallback(() => {
    setHow(false);
    try { localStorage.setItem(HOW_SEEN_KEY, '1'); } catch { /* storage blocked */ }
  }, []);

  // Phone menu: Escape closes it, and the page behind does not scroll while it is open.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = before; };
  }, [open]);

  return (
    <div className={s.frame}>
      {/* Phone only: light top bar with the menu button and the bell (the logo stays in the menu) */}
      <header className={s.mbar}>
        <button type="button" className={s.menuBtn} onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open} aria-controls="mom-menu">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
        </button>
        {greeting ? <span className={s.mgreet}>{greeting}</span> : <span className={s.mspace} />}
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
          <button type="button" className={`${s.navItem} ${s.navBtn}`} onClick={() => { setOpen(false); setHow(true); }}>
            How it works
          </button>
        </nav>
        <div className={s.sideFoot}>
          {me && (
            <Link href="/profile/" className={s.me} onClick={() => setOpen(false)} aria-label={`${me.name ?? 'Your'} profile`}>
              <span className={s.meFace}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {me.photo && !badPhoto ? <img src={me.photo} alt="" onError={() => setBadPhoto(true)} /> : initialsOf(me.name)}
              </span>
              <span className={s.meText}><b>{me.name ?? 'Super Mom'}</b><small>Super Mom</small></span>
            </Link>
          )}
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
      {how && <HowItWorks onClose={closeHow} />}
    </div>
  );
}
