'use client';

import { useEffect, useState } from 'react';
import { getSupabase } from './supabase';
import { pickPhoto } from './photo';
import type { Invitation, Payment } from './types';

// Basic Lumio pages live at the site root, outside the /sm app.
export const BASIC_DASHBOARD = '/mothersdas';
export const LOGIN = '/login';

export interface SuperMomData {
  userId: string;
  fullName: string | null;
  photoUrl?: string | null;
  /** Her own uploaded photo (null when the picture comes from her account or initials). */
  ownPhotoUrl?: string | null;
  country: string | null;
  invitations: Invitation[];
  payments: Payment[];
  demo?: boolean;
}

type State =
  | { status: 'loading' }
  | { status: 'ready'; data: SuperMomData }
  | { status: 'error'; message: string };

/**
 * Page guard for creator screens:
 *  - not signed in        -> Lumio login
 *  - admin                -> Lumio admin dashboard
 *  - Basic creator        -> her normal Lumio dashboard
 *  - Super Mom            -> loads her invitations and payments
 * The database rules enforce the same thing; this only decides where to send her.
 */
export function useSuperMom(): State {
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // Local design preview only (npm run dev + ?demo=1 / ?demo=empty). Stripped from the live build.
      if (process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SM_PREVIEW === '1') { // PREVIEW: private Netlify test copy only
        // Remembered for this browser tab, so tapping around the app stays in sample mode.
        const fromUrl = new URLSearchParams(window.location.search).get('demo');
        if (fromUrl) sessionStorage.setItem('sm_demo', fromUrl);
        const demo = fromUrl ?? sessionStorage.getItem('sm_demo');
        if (demo) {
          const { DEMO, DEMO_EMPTY } = await import('./demo');
          if (!cancelled) setState({ status: 'ready', data: demo === 'empty' ? DEMO_EMPTY : DEMO });
          return;
        }
      }
      try {
        const sb = getSupabase();
        const { data: { session } } = await sb.auth.getSession();
        if (!session) { window.location.replace(LOGIN); return; }
        const uid = session.user.id;

        const { data: profile } = await sb.from('profiles').select('full_name, role, country, avatar_url').eq('id', uid).maybeSingle();
        if (profile?.role === 'admin' || profile?.role === 'superadmin') { window.location.replace('/admindash'); return; }

        const { data: isSm, error: smErr } = await sb.rpc('sm_is_super_mom');
        if (smErr) throw smErr;
        if (!isSm) { window.location.replace(BASIC_DASHBOARD); return; }

        const [inv, pay, acc] = await Promise.all([
          sb.from('sm_invitations')
            .select('id, campaign_id, status, post_url, posted_at, bonus_locks_at, campaign:sm_campaigns(*)')
            .neq('status', 'cancelled')
            .order('invited_at', { ascending: false }),
          sb.from('sm_payments')
            .select('id, invitation_id, kind, amount, currency, status, due_date, paid_at, reference')
            .order('created_at', { ascending: false }),
          sb.from('social_accounts').select('platform, avatar_url').eq('user_id', uid),
        ]);
        if (inv.error) throw inv.error;
        if (pay.error) throw pay.error;

        if (!cancelled) {
          setState({
            status: 'ready',
            data: {
              userId: uid,
              fullName: profile?.full_name ?? null,
              photoUrl: pickPhoto(profile?.avatar_url, acc.error ? [] : acc.data ?? []),
              ownPhotoUrl: profile?.avatar_url ?? null,
              country: profile?.country ?? null,
              invitations: (inv.data ?? []) as unknown as Invitation[],
              payments: (pay.data ?? []) as Payment[],
            },
          });
        }
      } catch (e) {
        if (!cancelled) setState({ status: 'error', message: e instanceof Error ? e.message : 'Something went wrong' });
      }
    })();
    return () => { cancelled = true; };
  }, []);

  return state;
}
