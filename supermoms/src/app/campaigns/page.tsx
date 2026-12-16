'use client';

import Link from 'next/link';
import { useState } from 'react';
import { BottomNav, Card, Skeleton } from '@/components/ui';
import { useSuperMom } from '@/lib/useSuperMom';
import { DONE_STATUSES, pageFor, STEP } from '@/lib/steps';
import { money, shortDate, type Invitation } from '@/lib/types';
import s from './page.module.css';

function CampaignCard({ inv, index }: { inv: Invitation; index: number }) {
  const c = inv.campaign!;
  const st = STEP[inv.status];
  const finished = DONE_STATUSES.includes(inv.status);
  const when = inv.status === 'posted' && inv.bonus_locks_at
    ? `Bonus locks ${shortDate(inv.bonus_locks_at)}`
    : inv.status === 'bonus_locked' ? `Posted ${shortDate(inv.posted_at)}`
      : finished ? '' : c.post_deadline ? `Post by ${shortDate(c.post_deadline)}` : '';

  return (
    <Link href={pageFor(inv)} className={`${s.card} ${inv.status === 'declined' ? s.faded : ''}`} style={{ animationDelay: `${index * 60}ms` }}
      aria-label={`${c.name}: ${st.label}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {c.image_url && <img className={s.img} src={c.image_url} alt="" loading="lazy" />}
      <div className={s.bars} aria-hidden="true">
        {Array.from({ length: 5 }, (_, i) => (
          <span key={i} className={`${s.bar} ${i < st.done ? s.barOn : i === st.done && st.fix ? s.barFix : i === st.done && !finished ? s.barNow : ''}`} />
        ))}
      </div>
      <div className={s.body}>
        <div className={s.product}>{c.product}</div>
        <div className={s.name}>{c.name}</div>
        <div className={s.meta}>
          <span className={`${s.status} ${st.tone ? s[`st_${st.tone}`] : ''}`}>{st.label}</span>
          <span className={s.money}>
            {money(c.fee, c.currency)} + bonus
            {when && <span>{when}</span>}
          </span>
        </div>
      </div>
    </Link>
  );
}

export default function CampaignsPage() {
  const state = useSuperMom();
  const [tab, setTab] = useState<'active' | 'done'>('active');

  if (state.status === 'error') {
    return <main className="phone"><Card className={s.fail}>Couldn&apos;t load your campaigns: {state.message}</Card><BottomNav active="campaigns" /></main>;
  }

  const all = state.status === 'ready' ? state.data.invitations.filter((i) => i.campaign) : [];
  const active = all.filter((i) => !DONE_STATUSES.includes(i.status));
  const done = all.filter((i) => DONE_STATUSES.includes(i.status));
  const shown = tab === 'active' ? active : done;

  return (
    <main className="phone">
      <header className={s.head}>
        <h1 className={s.title}>All campaigns</h1>
      </header>

      <div className={s.tabs} role="tablist" aria-label="Campaigns">
        <button type="button" role="tab" aria-selected={tab === 'active'} className={`${s.tab} ${tab === 'active' ? s.tabOn : ''}`} onClick={() => setTab('active')}>
          Active<span className={s.tabCount}>{active.length}</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'done'} className={`${s.tab} ${tab === 'done' ? s.tabOn : ''}`} onClick={() => setTab('done')}>
          Done<span className={s.tabCount}>{done.length}</span>
        </button>
      </div>

      {state.status === 'loading' ? (
        <div className={s.list}><Skeleton height={230} style={{ borderRadius: 24 }} /><Skeleton height={230} style={{ borderRadius: 24 }} /></div>
      ) : shown.length === 0 ? (
        <div className={s.empty}>
          <div className={s.emptyTitle}>{tab === 'active' ? 'No campaigns right now' : 'Nothing finished yet'}</div>
          <p className={s.emptyText}>
            {tab === 'active'
              ? 'When Aiwibi invites you to a paid campaign, it shows here and your phone buzzes.'
              : 'Campaigns move here once your bonus is locked in, or if you said not now.'}
          </p>
        </div>
      ) : (
        <div className={s.list}>{shown.map((inv, i) => <CampaignCard key={inv.id} inv={inv} index={i} />)}</div>
      )}

      <BottomNav active="campaigns" />
    </main>
  );
}
