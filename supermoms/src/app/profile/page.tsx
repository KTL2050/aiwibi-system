'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { BottomNav, Card, initials, Skeleton, StarIcon } from '@/components/ui';
import { removePhoto, uploadPhoto } from '@/lib/photo';
import { getSupabase } from '@/lib/supabase';
import { BASIC_DASHBOARD, LOGIN, useSuperMom } from '@/lib/useSuperMom';
import { money, shortDate, type Momo } from '@/lib/types';
import s from './page.module.css';

interface Social { platform: string; auth_status: string | null }
interface Extra { social: Social[]; momo: Momo; since: string | null }

const Chevron = () => (
  <svg className={s.chev} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
);
const MOMO_ICON = { MTN: s.mtn, Airtel: s.airtel, 'M-Pesa': s.mpesa } as const;

export default function ProfilePage() {
  const router = useRouter();
  const state = useSuperMom();
  const ready = state.status === 'ready' ? state.data : null;
  const [extra, setExtra] = useState<Extra | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  // Photo changes made on this page (undefined = not changed yet).
  const [own, setOwn] = useState<string | null | undefined>(undefined);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [badPhoto, setBadPhoto] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    (async () => {
      if ((process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SM_PREVIEW === '1') && ready.demo) {
        const { DEMO_SOCIAL, DEMO_MOMO, DEMO_MEMBER } = await import('@/lib/demo');
        if (!cancelled) setExtra({ social: DEMO_SOCIAL, momo: DEMO_MOMO, since: DEMO_MEMBER.upgraded_at });
        return;
      }
      const sb = getSupabase();
      const [so, me] = await Promise.all([
        sb.from('social_accounts').select('platform, auth_status').eq('user_id', ready.userId),
        sb.from('sm_members').select('momo_network, momo_number, momo_name, upgraded_at').eq('user_id', ready.userId).maybeSingle(),
      ]);
      if (cancelled) return;
      if (so.error || me.error) { setError((so.error ?? me.error)!.message); return; }
      setExtra({
        social: (so.data ?? []) as Social[],
        momo: { momo_network: me.data?.momo_network ?? null, momo_number: me.data?.momo_number ?? null, momo_name: me.data?.momo_name ?? null },
        since: me.data?.upgraded_at ?? null,
      });
    })();
    return () => { cancelled = true; };
  }, [ready]);

  const choosePhoto = async (file: File | undefined) => {
    if (!file || !ready) return;
    setPhotoBusy(true); setPhotoError(null);
    try {
      if (ready.demo) setOwn(URL.createObjectURL(file));
      else setOwn(await uploadPhoto(ready.userId, file));
    } catch {
      setPhotoError('Could not save that photo. Please try a different one.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const dropPhoto = async () => {
    if (!ready) return;
    setPhotoBusy(true); setPhotoError(null);
    try {
      if (!ready.demo) await removePhoto(ready.userId);
      setOwn(null);
    } catch {
      setPhotoError('Could not remove your photo. Please try again.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const signOut = async () => {
    setSigningOut(true);
    if (ready?.demo) { router.push('/'); return; }
    await getSupabase().auth.signOut();
    window.location.href = LOGIN;
  };

  if (state.status === 'error' || error) {
    return <main className="phone"><Card className={s.fail}>Couldn&apos;t load your profile: {error ?? (state.status === 'error' ? state.message : '')}</Card><BottomNav active="profile" /></main>;
  }
  if (!ready || !extra) {
    return (
      <main className="phone">
        <div className={s.hero}><Skeleton height={104} width={104} style={{ borderRadius: '50%' }} /></div>
        <div style={{ padding: '20px 14px', display: 'grid', gap: 12 }}><Skeleton height={80} /><Skeleton height={140} /></div>
        <BottomNav active="profile" />
      </main>
    );
  }

  const done = ready.invitations.filter((i) => i.status === 'posted' || i.status === 'bonus_locked').length;
  const paid = ready.payments.filter((p) => p.status === 'paid').reduce((a, p) => a + p.amount, 0);
  const currency = ready.payments[0]?.currency ?? (ready.country === 'kenya' ? 'KES' : 'UGX');
  const active = ready.invitations.filter((i) => !['bonus_locked', 'declined', 'cancelled'].includes(i.status)).length;
  const social = ['instagram', 'tiktok'].map((p) => ({ platform: p, account: extra.social.find((a) => a.platform === p) }));
  const momo = extra.momo;
  const ownPhoto = own === undefined ? ready.ownPhotoUrl ?? null : own;
  // Her upload, else the account photo the page loaded with (when it wasn't her upload).
  const accountPhoto = ready.photoUrl && ready.photoUrl !== ready.ownPhotoUrl ? ready.photoUrl : null;
  const photo = [ownPhoto, accountPhoto].find((u) => u && u !== badPhoto) ?? null;

  return (
    <main className="phone">
      <section className={s.hero}>
        <button type="button" className={`${s.face} ${s.faceBtn}`} onClick={() => fileRef.current?.click()} disabled={photoBusy} aria-label="Change your photo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {photo ? <img src={photo} alt="" onError={() => setBadPhoto(photo)} /> : <span className={s.initials}>{initials(ready.fullName)}</span>}
        </button>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; choosePhoto(f); }} />
        <div className={s.photoLinks}>
          <button type="button" className={s.photoLink} onClick={() => fileRef.current?.click()} disabled={photoBusy}>
            {photoBusy ? 'Saving…' : 'Change photo'}
          </button>
          {ownPhoto && !photoBusy && <button type="button" className={s.photoLink} onClick={dropPhoto}>Remove photo</button>}
        </div>
        {photoError && <p className={s.photoError} role="alert">{photoError}</p>}
        <h1 className={s.name}>{ready.fullName ?? 'Super Mom'}</h1>
        <span className={s.badge}><StarIcon size={13} color="var(--marigold-deep)" />Super Mom{extra.since ? ` since ${shortDate(extra.since)}` : ''}</span>
        {ready.country && <div className={s.place}>{ready.country === 'kenya' ? 'Kenya' : 'Uganda'}</div>}
      </section>

      <section className={s.stats} aria-label="Your Super Moms record">
        <div className={s.stat}><div className={s.statValue}>{done}</div><div className={s.statLabel}>Videos posted</div></div>
        <div className={s.stat}><div className={s.statValue}>{active}</div><div className={s.statLabel}>Active now</div></div>
        <div className={s.stat}><div className={`${s.statValue} ${s.statGold}`}>{money(paid, currency).replace(/^[A-Z]+ /, '')}</div><div className={s.statLabel}>{currency} earned</div></div>
      </section>

      <h2 className={s.sectionTitle}>Your accounts</h2>
      <div className={s.group}>
        {social.map(({ platform, account }) => {
          const needsFix = account?.auth_status === 'reconnect_required';
          return (
            <a key={platform} href={BASIC_DASHBOARD} className={s.row}>
              <span className={`${s.icon} ${platform === 'instagram' ? s.ig : s.tt}`} aria-hidden="true">{platform === 'instagram' ? 'IG' : 'TT'}</span>
              <span className={s.rowText}>
                <span className={s.rowTitle}>{platform === 'instagram' ? 'Instagram' : 'TikTok'}</span>
                <span className={s.rowSub} style={{ display: 'block' }}>
                  {!account ? 'Not connected. Connect it in Lumio.'
                    : needsFix ? <span className={s.warn}>Needs reconnecting in Lumio</span>
                      : <span className={s.ok}>Connected</span>}
                </span>
              </span>
              <Chevron />
            </a>
          );
        })}
      </div>

      <h2 className={s.sectionTitle}>Getting paid</h2>
      <div className={s.group}>
        <Link href="/earnings/" className={s.row}>
          <span className={`${s.icon} ${momo.momo_network ? MOMO_ICON[momo.momo_network] : s.plain}`} aria-hidden="true">{momo.momo_network === 'M-Pesa' ? 'M-P' : momo.momo_network ?? '—'}</span>
          <span className={s.rowText}>
            <span className={s.rowTitle} style={{ display: 'block' }}>
              {momo.momo_number ? momo.momo_number.replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3') : 'Add your mobile money'}
            </span>
            <span className={s.rowSub} style={{ display: 'block' }}>{momo.momo_number ? `${momo.momo_name ?? ''} · ${momo.momo_network}` : 'So we can send your fees and bonuses'}</span>
          </span>
          <Chevron />
        </Link>
      </div>

      <h2 className={s.sectionTitle}>Lumio</h2>
      <div className={s.group}>
        <a href={BASIC_DASHBOARD} className={s.row}>
          <span className={`${s.icon} ${s.plain}`} aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
          </span>
          <span className={s.rowText}>
            <span className={s.rowTitle} style={{ display: 'block' }}>Back to Lumio</span>
            <span className={s.rowSub} style={{ display: 'block' }}>Your videos, hashtag posts and Star of the Day</span>
          </span>
          <Chevron />
        </a>
      </div>

      <button type="button" className={s.signOut} onClick={signOut} disabled={signingOut}>{signingOut ? 'Signing out…' : 'Sign out'}</button>

      <BottomNav active="profile" />
    </main>
  );
}
