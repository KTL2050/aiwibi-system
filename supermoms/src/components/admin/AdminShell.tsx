'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { Card, Skeleton } from '@/components/ui';
import { getSupabase } from '@/lib/supabase';
import { useAdmin, type AdminProfile } from '@/lib/useAdmin';
import { LOGIN } from '@/lib/useSuperMom';
import { AdminBell, useAdminNotices } from './AdminBell';
import s from './admin.module.css';

export type AdminSection = 'dashboard' | 'campaigns' | 'review' | 'payments' | 'members' | 'reports' | 'rewards' | 'settings';

// `old: true` = still on the old Lumio admin page until its new version is built
// (a full page load to the site root, outside this app).
type NavItem = { key: AdminSection; label: string; href: string; old?: boolean };
const NAV: { group: string; items: NavItem[] }[] = [
  {
    group: 'Lumio',
    items: [
      { key: 'dashboard', label: 'Dashboard', href: '/admin/' },
      { key: 'members', label: 'Members', href: '/admin/members/' },
      { key: 'reports', label: 'Reports', href: '/admin/reports/' },
      { key: 'rewards', label: 'Rewards', href: '/admin/rewards/' },
      { key: 'settings', label: 'Settings', href: '/admin/settings/' },
    ],
  },
  {
    group: 'Super Moms',
    items: [
      { key: 'campaigns', label: 'Campaigns', href: '/admin/campaigns/' },
      { key: 'review', label: 'Draft review', href: '/admin/review/' },
      { key: 'payments', label: 'Payments', href: '/admin/payments/' },
    ],
  },
];

/** Numbers for the menu: drafts waiting for a decision, and payments still to send. */
function useBadges(ready: boolean, demo: boolean) {
  const [counts, setCounts] = useState<{ review?: number; payments?: number; rewards?: number }>({});
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    (async () => {
      if (demo) { if (!cancelled) setCounts({ review: 7, payments: 6, rewards: 3 }); return; }
      const sb = getSupabase();
      const [r, p, w] = await Promise.all([
        sb.from('sm_drafts').select('id', { count: 'exact', head: true }).is('decision', null),
        sb.from('sm_payments').select('id', { count: 'exact', head: true }).in('status', ['due', 'review']).eq('is_test', false),
        sb.from('reward_redemptions').select('id', { count: 'exact', head: true }).not('status', 'in', '("Delivered","Cancelled")'),
      ]);
      if (!cancelled) setCounts({ review: r.count ?? undefined, payments: p.count ?? undefined, rewards: w.count ?? undefined });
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
  const notices = useAdminNotices(state.status === 'ready', demo);
  const waitingTotal = (badges.review ?? 0) + (badges.payments ?? 0) + (badges.rewards ?? 0);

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
        {state.status === 'ready' && <AdminBell notices={notices} keep={keep} />}
      </header>
      {menuOpen && <div className={s.scrim} onClick={() => setMenuOpen(false)} aria-hidden="true" />}

      <aside id="admin-menu" className={`${s.side} ${menuOpen ? s.sideOpen : ''}`} aria-label="Admin menu">
        <div className={s.brand}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className={s.logo} src="/sm/lumio-logo-white.png" alt="Lumio" width={596} height={183} /> <span className={s.brandTag}>Admin</span>
          <button type="button" className={s.closeBtn} onClick={() => setMenuOpen(false)} aria-label="Close menu">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
        {NAV.map((g) => (
          <div key={g.group} className={s.navGroup}>
            <div className={s.navGroupLabel}>{g.group}</div>
            {g.items.map((n) => {
              if (n.old) {
                return (
                  <a key={n.key} href={n.href} className={s.navItem} title="Opens the old Lumio admin page">
                    <span className={s.navLabel}>{n.label}</span>
                    <span className={s.navOld} aria-label="old page">↗</span>
                  </a>
                );
              }
              const count = n.key === 'review' ? badges.review : n.key === 'payments' ? badges.payments : n.key === 'rewards' ? badges.rewards : undefined;
              return (
                <Link key={n.key} href={n.href + keep} onClick={() => setMenuOpen(false)} className={`${s.navItem} ${n.key === section ? s.navOn : ''}`}
                  aria-current={n.key === section ? 'page' : undefined}>
                  <span className={s.navLabel}>{n.label}</span>
                  {!!count && <span className={s.navCount} aria-label={`${count} waiting`}>{count}</span>}
                </Link>
              );
            })}
          </div>
        ))}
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

      <main className={s.main}>
        <div className={s.head}>
          <div>
            <h1 className={s.title}>{title}</h1>
            {sub && <p className={s.sub}>{sub}</p>}
          </div>
          <div className={s.headRight}>
            {action}
            {state.status === 'ready' && <AdminBell notices={notices} keep={keep} className={s.bellDesk} />}
          </div>
        </div>
        {state.status === 'loading' && <div style={{ display: 'grid', gap: 12, maxWidth: 720 }}><Skeleton height={60} /><Skeleton height={320} /></div>}
        {state.status === 'error' && <Card className={s.fail}>Couldn&apos;t load: {state.message}</Card>}
        {state.status === 'ready' && children(state.admin)}
      </main>
    </div>
  );
}
