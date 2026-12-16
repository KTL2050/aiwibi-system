'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { BottomNav, Card, Skeleton } from '@/components/ui';
import { useSuperMom } from '@/lib/useSuperMom';
import { linkFor, loadNotices, markRead, type Notice } from '@/lib/notifications';
import s from './page.module.css';

// Icon and colour by kind of notice; anything else gets the plain bell.
function look(kind: string | null): { tone: string; icon: React.ReactNode } {
  const k = kind ?? '';
  if (k.includes('paid')) return { tone: s.ic_leaf, icon: <><rect x="2.5" y="6" width="19" height="12.5" rx="3" /><circle cx="12" cy="12.25" r="2.6" /></> };
  if (k.includes('approved')) return { tone: s.ic_leaf, icon: <path d="M5 12.5l4.5 4.5L19 7.5" /> };
  if (k.includes('change')) return { tone: s.ic_coral, icon: <><path d="M12 8v5" /><path d="M12 16.5v.5" /><circle cx="12" cy="12" r="9" /></> };
  if (k.includes('invited')) return { tone: s.ic_gold, icon: <path d="M12 3l2.6 5.5 6 .8-4.4 4.2 1.1 6L12 16.6 6.7 19.5l1.1-6L3.4 9.3l6-.8z" /> };
  return { tone: s.ic_violet, icon: <><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" /></> };
}

function ago(iso: string) {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

const dayOf = (iso: string) => {
  const d = new Date(iso), today = new Date();
  const days = Math.floor((new Date(today.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86400_000);
  return days === 0 ? 'Today' : days === 1 ? 'Yesterday' : 'Earlier';
};

export default function NotificationsPage() {
  const router = useRouter();
  const state = useSuperMom();
  const ready = state.status === 'ready' ? state.data : null;
  const [items, setItems] = useState<Notice[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    loadNotices(ready.demo)
      .then((list) => { if (!cancelled) setItems(list); })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : 'Something went wrong'); });
    return () => { cancelled = true; };
  }, [ready]);

  const readNow = (ids: string[]) => {
    const now = new Date().toISOString();
    setItems((list) => list?.map((n) => (ids.includes(n.id) ? { ...n, read_at: n.read_at ?? now } : n)) ?? null);
    markRead(ids, ready?.demo).catch(() => { /* stays unread on the server; shown read here */ });
  };

  const open = (n: Notice) => {
    if (!n.read_at) readNow([n.id]);
    const target = linkFor(n.link);
    if (!target) return;
    if (target.inApp) router.push(target.href);
    else window.location.assign(target.href); // a Lumio page outside this app
  };

  if (state.status === 'error' || error) {
    return <main className="phone"><Card className={s.fail}>Couldn&apos;t load your notifications: {error ?? (state.status === 'error' ? state.message : '')}</Card><BottomNav /></main>;
  }

  const unread = items?.filter((n) => !n.read_at).map((n) => n.id) ?? [];
  const groups = (items ?? []).reduce<Record<string, Notice[]>>((g, n) => { (g[dayOf(n.created_at)] ??= []).push(n); return g; }, {});

  return (
    <main className="phone">
      <header className={s.top}>
        <Link href="/" className={s.back} aria-label="Back to home">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
        </Link>
        <h1 className={s.title}>Notifications</h1>
        {unread.length > 0 && <button type="button" className={s.markAll} onClick={() => readNow(unread)}>Mark all read</button>}
      </header>

      {!items ? (
        <div style={{ padding: '18px 14px', display: 'grid', gap: 10 }}><Skeleton height={76} /><Skeleton height={76} /><Skeleton height={76} /></div>
      ) : items.length === 0 ? (
        <div className={s.empty}>
          <div className={s.emptyTitle}>You&apos;re all caught up</div>
          <p className={s.emptyText}>New invitations, draft feedback and payments will show up here.</p>
        </div>
      ) : (
        ['Today', 'Yesterday', 'Earlier'].filter((d) => groups[d]).map((d) => (
          <section key={d} aria-label={d}>
            <h2 className={s.day}>{d}</h2>
            <div className={s.group}>
              {groups[d].map((n) => {
                const l = look(n.kind);
                return (
                  <button key={n.id} type="button" className={`${s.item} ${!n.read_at ? s.unread : ''}`} onClick={() => open(n)}>
                    <span className={`${s.icon} ${l.tone}`} aria-hidden="true">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{l.icon}</svg>
                    </span>
                    <span className={s.text}>
                      <span className={s.itemTitle} style={{ display: 'block' }}>{n.title}</span>
                      {n.body && <span className={s.itemBody} style={{ display: 'block' }}>{n.body}</span>}
                      <span className={s.time} style={{ display: 'block' }}>{!n.read_at && <span className="sr-only">Unread. </span>}{ago(n.created_at)}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        ))
      )}

      <BottomNav />
    </main>
  );
}
