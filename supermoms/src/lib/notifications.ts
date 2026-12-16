'use client';

import { useEffect, useState } from 'react';
import { getSupabase } from './supabase';

export interface Notice {
  id: string;
  kind: string | null;
  title: string;
  body: string | null;
  link: string | null;
  read_at: string | null;
  created_at: string;
}

// Notification links are stored as Lumio page names (see lumio-notify.js). Super Moms ones,
// and admin pages that moved into Lumio Admin, open inside this app.
const IN_APP: Record<string, string> = {
  'sm-brief.html': '/brief/',
  'sm-draft.html': '/draft/',
  'sm-earnings.html': '/earnings/',
  'admindash.html': '/admin/',
  'admincont.html': '/admin/members/', // "new mom joined"
  'adminreward.html': '/admin/rewards/', // "reward requested"
  'admin-sm-review.html': '/admin/review/',
  'admin-sm-payments.html': '/admin/payments/',
};

/** Returns { href, inApp }: an /sm page for Super Moms links, otherwise the Lumio page at the site root. */
export function linkFor(link: string | null): { href: string; inApp: boolean } | null {
  if (!link || !/^[a-z0-9-]+\.html(\?[\w=&-]*)?$/.test(link)) return null; // same rule as lumio-notify.js
  const [page, query] = link.split('?');
  if (IN_APP[page]) return { href: IN_APP[page] + (query ? `?${query}` : ''), inApp: true };
  return { href: `/${link}`, inApp: false };
}

export async function loadNotices(demo?: boolean): Promise<Notice[]> {
  if ((process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SM_PREVIEW === '1') && demo) {
    const { DEMO_NOTICES } = await import('./demo');
    return DEMO_NOTICES;
  }
  const { data, error } = await getSupabase()
    .from('notifications')
    .select('id, kind, title, body, link, read_at, created_at')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []) as Notice[];
}

export async function markRead(ids: string[], demo?: boolean) {
  if (!ids.length || demo) return;
  await getSupabase().from('notifications').update({ read_at: new Date().toISOString() }).in('id', ids);
}

/** Unread count for the bell dot. Null until loaded or when signed out. */
export function useUnreadCount(ready: boolean, demo?: boolean) {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    loadNotices(demo)
      .then((list) => { if (!cancelled) setCount(list.filter((n) => !n.read_at).length); })
      .catch(() => { /* the bell just shows no dot */ });
    return () => { cancelled = true; };
  }, [ready, demo]);
  return count;
}
