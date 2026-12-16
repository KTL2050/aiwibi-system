'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { linkFor, loadNotices, markRead, type Notice } from '@/lib/notifications';
import s from './admin.module.css';

/*
  The admin's notification bell, the same notices the old Lumio admin bell showed
  (made by database triggers, see supabase/notifications.sql): unread count, the
  latest 20 in a drop-down, "Mark all read". Opening one marks it read and goes
  to its page. The list refreshes each time the bell is opened.
*/

function ago(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/** One list of notices for the page, shared by the computer and phone bells. */
export function useAdminNotices(ready: boolean, demo: boolean) {
  const [list, setList] = useState<Notice[] | null>(null);
  const refresh = useCallback(() => {
    loadNotices(demo).then((l) => setList(l.slice(0, 20))).catch(() => setList((prev) => prev ?? []));
  }, [demo]);
  useEffect(() => {
    if (!ready) return;
    refresh();
  }, [ready, refresh]);
  const read = useCallback(async (ids: string[]) => {
    const now = new Date().toISOString();
    setList((prev) => prev?.map((n) => (ids.includes(n.id) ? { ...n, read_at: now } : n)) ?? prev);
    await markRead(ids, demo);
  }, [demo]);
  return { list, refresh, read };
}

export function AdminBell({ notices, keep, className }: {
  notices: ReturnType<typeof useAdminNotices>; keep: string; className?: string;
}) {
  const { list, refresh, read } = notices;
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const unread = (list ?? []).filter((n) => !n.read_at);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const onClick = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onClick);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('mousedown', onClick); };
  }, [open]);

  const go = async (n: Notice) => {
    if (!n.read_at) await read([n.id]);
    const to = linkFor(n.link);
    setOpen(false);
    if (!to) return;
    if (to.inApp) router.push(to.href + keep);
    else window.location.assign(to.href);
  };

  return (
    <div ref={box} className={`${s.bellWrap} ${className ?? ''}`}>
      <button type="button" className={s.bell} aria-expanded={open} aria-haspopup="true"
        aria-label={`Notifications${unread.length ? `, ${unread.length} unread` : ''}`}
        onClick={() => { if (!open) refresh(); setOpen((o) => !o); }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {unread.length > 0 && <span className={s.bellCount} aria-hidden="true">{unread.length > 9 ? '9+' : unread.length}</span>}
      </button>
      {open && (
        <div className={s.bellPanel} role="dialog" aria-label="Notifications">
          <div className={s.bellHead}>
            <b>Notifications</b>
            <button type="button" className={s.bellAll} disabled={!unread.length} onClick={() => read(unread.map((n) => n.id))}>Mark all read</button>
          </div>
          <div className={s.bellList}>
            {list === null ? <p className={s.bellEmpty}>Loading…</p>
              : list.length === 0 ? <p className={s.bellEmpty}>No notifications yet.</p>
                : list.map((n) => (
                  <button key={n.id} type="button" className={`${s.bellItem} ${n.read_at ? '' : s.bellUnread}`} onClick={() => go(n)}>
                    <span className={s.bellDot} aria-hidden="true" />
                    <span className={s.bellText}>
                      <b>{n.title}</b>
                      {n.body && <span>{n.body}</span>}
                      <em>{ago(n.created_at)}</em>
                    </span>
                  </button>
                ))}
          </div>
        </div>
      )}
    </div>
  );
}
