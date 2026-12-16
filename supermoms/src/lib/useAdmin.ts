'use client';

import { useEffect, useState } from 'react';
import { getSupabase } from './supabase';
import { LOGIN } from './useSuperMom';

export const COUNTRIES = ['uganda', 'kenya'] as const;
export const BRANDS = ['aiwibi', 'unclebills'] as const;

export interface AdminProfile {
  userId: string;
  fullName: string | null;
  role: 'admin' | 'superadmin';
  countries: string[];
  brands: string[];
  demo?: boolean;
}

type State =
  | { status: 'loading' }
  | { status: 'ready'; admin: AdminProfile }
  | { status: 'error'; message: string };

const DEMO_ADMIN: AdminProfile = {
  userId: 'demo-admin', fullName: 'Demo Admin', role: 'admin', countries: ['uganda', 'kenya'], brands: ['aiwibi'], demo: true,
};

/** Admin page guard: not signed in -> login, not an admin -> creator dashboard. */
export function useAdmin(): State {
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if ((process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SM_PREVIEW === '1') && new URLSearchParams(window.location.search).get('demo')) {
        // ?demo=1&super=1 previews the superadmin's view (Team, brand hashtags).
        setState({ status: 'ready', admin: new URLSearchParams(window.location.search).get('super') ? { ...DEMO_ADMIN, role: 'superadmin', brands: [...BRANDS] } : DEMO_ADMIN });
        return;
      }
      try {
        const sb = getSupabase();
        const { data: { session } } = await sb.auth.getSession();
        if (!session) { window.location.replace(LOGIN); return; }

        // Moving between admin pages: show the page straight away with the profile
        // remembered for this browser tab, and re-check it below. (The database
        // checks the admin's rights on every request anyway.)
        const key = `sm-admin:${session.user.id}`;
        try {
          const saved = sessionStorage.getItem(key);
          if (saved && !cancelled) setState({ status: 'ready', admin: JSON.parse(saved) as AdminProfile });
        } catch { /* no saved profile */ }

        const { data: p, error } = await sb
          .from('profiles').select('full_name, role, country, brand, admin_countries, admin_brands')
          .eq('id', session.user.id).maybeSingle();
        if (error) throw error;
        if (p?.role !== 'admin' && p?.role !== 'superadmin') {
          try { sessionStorage.removeItem(key); } catch { /* ignore */ }
          window.location.replace('/mothersdas'); return;
        }

        const all = (list: string[] | null, own: string | null, options: readonly string[]) =>
          p.role === 'superadmin' || list?.includes('all') ? [...options] : (list ?? (own ? [own] : []));

        const admin: AdminProfile = {
          userId: session.user.id,
          fullName: p.full_name,
          role: p.role,
          countries: all(p.admin_countries, p.country, COUNTRIES),
          brands: all(p.admin_brands, p.brand, BRANDS),
        };
        const fresh = JSON.stringify(admin);
        let same = false;
        try { same = sessionStorage.getItem(key) === fresh; sessionStorage.setItem(key, fresh); } catch { /* ignore */ }
        if (!cancelled && !same) setState({ status: 'ready', admin });
      } catch (e) {
        if (!cancelled) setState({ status: 'error', message: e instanceof Error ? e.message : 'Something went wrong' });
      }
    })();
    return () => { cancelled = true; };
  }, []);

  return state;
}

export const titleCase = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);
