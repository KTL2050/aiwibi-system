'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { Card, Skeleton } from '@/components/ui';
import { getSupabase } from '@/lib/supabase';
import { useAdmin, type AdminProfile } from '@/lib/useAdmin';
import s from './admin.module.css';

export type AdminSection = 'campaigns' | 'review' | 'payments' | 'members' | 'reports';

const NAV: { key: AdminSection; label: string; href: string }[] = [
  { key: 'campaigns', label: 'Campaigns', href: '/admin/campaigns/' },
  { key: 'review', label: 'Draft review', href: '/admin/review/' },
  { key: 'payments', label: 'Payments', href: '/admin/payments/' },
  { key: 'members', label: 'Members', href: '/admin/members/' },
  { key: 'reports', label: 'Reports', href: '/admin/reports/' },
];

/** Numbers for the menu: drafts waiting for a decision, and payments still to send. */
function useBadges(ready: boolean, demo: boolean) {
  const [counts, setCounts] = useState<{ review?: number; payments?: number }>({});
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    (async () => {
      if (demo) { if (!cancelled) setCounts({ review: 7, payments: 6 }); return; }
      const sb = getSupabase();
      const [r, p] = await Promise.all([
        sb.from('sm_drafts').select('id', { count: 'exact', head: true }).is('decision', null),
        sb.from('sm_payments').select('id', { count: 'exact', head: true }).in('status', ['due', 'review']),
      ]);
      if (!cancelled) setCounts({ review: r.count ?? undefined, payments: p.count ?? undefined });
    })();
    return () => { cancelled = true; };
  }, [ready, demo]);
  return counts;
}

/** Admin page frame: guard, side menu and page title. Children get the signed-in admin. */
export function AdminShell({ section, title, sub, action, children }: {
  section: AdminSection;
  title: string;
  sub?: string;
  action?: ReactNode;
  children: (admin: AdminProfile) => ReactNode;
}) {
  const state = useAdmin();
  // Sample mode (localhost only): keep ?demo=1 when moving between admin pages.
  const demo = state.status === 'ready' && !!state.admin.demo;
  const keep = demo ? '?demo=1' : '';
  const [menuOpen, setMenuOpen] = useState(false);
  const badges = useBadges(state.status === 'ready', demo);
  const waitingTotal = (badges.review ?? 0) + (badges.payments ?? 0);

  // Phone menu: Escape closes it, and the page behind does not scroll while it is open.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false); };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [menuOpen]);

  return (
    <div className={s.shell}>
      {/* Phone only: sticky bar with the menu button and the page title */}
      <header className={s.mbar}>
        <button type="button" className={s.menuBtn} onClick={() => setMenuOpen(true)} aria-label={`Open menu${waitingTotal ? `, ${waitingTotal} things waiting` : ''}`} aria-expanded={menuOpen} aria-controls="admin-menu">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
          {waitingTotal > 0 && <span className={s.menuDot} aria-hidden="true" />}
        </button>
        <span className={s.mtitle}>{title}</span>
        <span className={s.mbrand} aria-hidden="true">lumio<i /></span>
      </header>
      {menuOpen && <div className={s.scrim} onClick={() => setMenuOpen(false)} aria-hidden="true" />}

      <aside id="admin-menu" className={`${s.side} ${menuOpen ? s.sideOpen : ''}`} aria-label="Admin menu">
        <div className={s.brand}>
          <span className={s.wordmark}>lumio<i aria-hidden="true" /></span> <span className={s.brandTag}>Super Moms</span>
          <button type="button" className={s.closeBtn} onClick={() => setMenuOpen(false)} aria-label="Close menu">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
        {NAV.map((n) => {
          const count = n.key === 'review' ? badges.review : n.key === 'payments' ? badges.payments : undefined;
          return (
            <Link key={n.key} href={n.href + keep} onClick={() => setMenuOpen(false)} className={`${s.navItem} ${n.key === section ? s.navOn : ''}`}
              aria-current={n.key === section ? 'page' : undefined}>
              <span className={s.navLabel}>{n.label}</span>
              {!!count && <span className={s.navCount} aria-label={`${count} waiting`}>{count}</span>}
            </Link>
          );
        })}
        <div className={s.sideFoot}><a href="/admindash">Back to Lumio admin</a></div>
      </aside>

      <main className={s.main}>
        <div className={s.head}>
          <div>
            <h1 className={s.title}>{title}</h1>
            {sub && <p className={s.sub}>{sub}</p>}
          </div>
          {action}
        </div>
        {state.status === 'loading' && <div style={{ display: 'grid', gap: 12, maxWidth: 720 }}><Skeleton height={60} /><Skeleton height={320} /></div>}
        {state.status === 'error' && <Card className={s.fail}>Couldn&apos;t load: {state.message}</Card>}
        {state.status === 'ready' && children(state.admin)}
      </main>
    </div>
  );
}
