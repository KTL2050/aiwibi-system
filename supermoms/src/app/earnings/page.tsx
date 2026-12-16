'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { BottomNav, Button, Card, Celebrate, Pill, Skeleton, useOnce, type PillTone } from '@/components/ui';
import { getSupabase } from '@/lib/supabase';
import { useSuperMom } from '@/lib/useSuperMom';
import { isPhoneNumber, money, networksFor, shortDate, type Momo, type MomoNetwork, type Payment } from '@/lib/types';
import s from './page.module.css';

const STATUS: Record<Payment['status'], { label: string; tone: PillTone }> = {
  due: { label: 'Due', tone: 'amber' },
  review: { label: 'Checking', tone: 'grey' },
  paid: { label: 'Paid', tone: 'green' },
  cancelled: { label: 'Cancelled', tone: 'grey' },
};

const BADGE: Record<MomoNetwork, { text: string; className: string }> = {
  MTN: { text: 'MTN', className: s.mtn },
  Airtel: { text: 'airtel', className: s.airtel },
  'M-Pesa': { text: 'M-PESA', className: s.mpesa },
};

function MomoForm({ initial, country, demo, onSaved, onCancel }: {
  initial: Momo; country: string | null; demo?: boolean; onSaved: (m: Momo) => void; onCancel?: () => void;
}) {
  const networks = networksFor(country);
  const [network, setNetwork] = useState<MomoNetwork>(initial.momo_network ?? networks[0]);
  const [number, setNumber] = useState(initial.momo_number ?? '');
  const [name, setName] = useState(initial.momo_name ?? '');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const numberOk = isPhoneNumber(number);
  const nameOk = name.trim().length >= 3;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!numberOk || !nameOk) return;
    setBusy(true);
    setError(null);
    const next: Momo = { momo_network: network, momo_number: number.replace(/[\s-]/g, ''), momo_name: name.trim() };
    try {
      if (!demo) {
        const { error: rpcError } = await getSupabase().rpc('sm_set_momo', {
          p_network: next.momo_network, p_number: next.momo_number, p_name: next.momo_name,
        });
        if (rpcError) throw rpcError;
      }
      onSaved(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save. Please try again.');
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} noValidate>
      <span className={s.label} id="net-label">Network</span>
      <div className={s.networks} role="radiogroup" aria-labelledby="net-label">
        {networks.map((n) => (
          <button key={n} type="button" role="radio" aria-checked={network === n}
            className={`${s.network} ${network === n ? s.networkOn : ''}`} onClick={() => setNetwork(n)}>
            {n}
          </button>
        ))}
      </div>

      <label htmlFor="momo-number" className={s.label}>Mobile money number</label>
      <input id="momo-number" type="tel" inputMode="tel" autoComplete="tel" placeholder={country === 'kenya' ? '0712 345 678' : '0772 123 456'}
        className={`${s.input} ${touched && !numberOk ? s.inputError : ''}`} value={number}
        onChange={(e) => setNumber(e.target.value)} aria-invalid={touched && !numberOk} />
      {touched && !numberOk && <p className={s.error}>Enter a 10-digit number, like {country === 'kenya' ? '0712 345 678' : '0772 123 456'}</p>}

      <label htmlFor="momo-name" className={s.label}>Name on the account</label>
      <input id="momo-name" type="text" autoComplete="name" className={`${s.input} ${touched && !nameOk ? s.inputError : ''}`}
        value={name} onChange={(e) => setName(e.target.value)} aria-invalid={touched && !nameOk} />
      {touched && !nameOk
        ? <p className={s.error}>Enter the name the account is registered in</p>
        : <p className={s.hint}>We check this name before sending money.</p>}

      {error && <p role="alert" className={s.error}>{error}</p>}
      <div className={s.actions}>
        {onCancel && <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>Cancel</Button>}
        <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button>
      </div>
    </form>
  );
}

export default function EarningsPage() {
  const state = useSuperMom();
  const [momo, setMomo] = useState<Momo | null>(null);
  const [editing, setEditing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const ready = state.status === 'ready' ? state.data : null;
  // Newest payment marked paid: celebrate it once on this phone.
  const newestPaid = ready?.payments.filter((p) => p.status === 'paid' && p.paid_at)
    .sort((a, b) => (b.paid_at ?? '').localeCompare(a.paid_at ?? ''))[0];
  const [showPaid, paidSeen] = useOnce(newestPaid ? `sm_seen_paid_${newestPaid.id}` : null, ready?.demo);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    (async () => {
      if ((process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SM_PREVIEW === '1') && ready.demo) {
        const { DEMO_MOMO } = await import('@/lib/demo');
        if (!cancelled) setMomo(DEMO_MOMO);
        return;
      }
      const { data, error } = await getSupabase()
        .from('sm_members').select('momo_network, momo_number, momo_name').eq('user_id', ready.userId).maybeSingle();
      if (cancelled) return;
      if (error) setLoadError(error.message);
      else setMomo(data ?? { momo_network: null, momo_number: null, momo_name: null });
    })();
    return () => { cancelled = true; };
  }, [ready]);

  if (state.status === 'error' || loadError) {
    return <main className="phone"><Card className={s.fail}>Couldn&apos;t load your earnings: {loadError ?? (state.status === 'error' ? state.message : '')}</Card><BottomNav active="earnings" /></main>;
  }

  if (!ready || !momo) {
    return (
      <main className="phone">
        <div className={s.head}><h1 className={s.title}>Earnings</h1></div>
        <div className={s.body}><Skeleton height={150} style={{ borderRadius: 22 }} /><Skeleton height={110} /><Skeleton height={200} /></div>
        <BottomNav active="earnings" />
      </main>
    );
  }

  const { payments, invitations } = ready;
  const currency = payments[0]?.currency ?? invitations[0]?.campaign?.currency ?? (ready.country === 'kenya' ? 'KES' : 'UGX');
  const live = payments.filter((p) => p.status !== 'cancelled');
  const paid = live.filter((p) => p.status === 'paid').reduce((a, p) => a + p.amount, 0);
  const due = live.filter((p) => p.status !== 'paid').reduce((a, p) => a + p.amount, 0);
  const bonusPending = invitations.filter((i) => i.status === 'posted').reduce((a, i) => a + (i.campaign?.max_bonus ?? 0), 0);
  const campaignName = (p: Payment) => invitations.find((i) => i.id === p.invitation_id)?.campaign?.name ?? 'Past campaign';
  const hasMomo = !!momo.momo_number;

  return (
    <main className="phone">
      <div className={s.head}><h1 className={s.title}>Earnings</h1></div>

      <div className={s.body}>
        <section className={s.total} aria-label="Totals">
          <div className={s.totalLabel}>Paid to you so far</div>
          <div className={s.totalValue}>{money(paid, currency)}</div>
          <div className={s.totalRow}>
            <div className={s.totalCell}><div className={s.totalCellLabel}>Due to you</div><div className={s.totalCellValue}>{money(due, currency)}</div></div>
            <div className={s.totalCell}><div className={s.totalCellLabel}>Bonus still counting</div><div className={s.totalCellValue}>up to {money(bonusPending, currency)}</div></div>
          </div>
        </section>

        <Card className={`${s.panel} ${!hasMomo ? s.warn : ''}`}>
          <div className={s.panelHead}>
            <h2 className={s.panelTitle}>Where we pay you</h2>
            {hasMomo && !editing && <button type="button" className={s.linkBtn} onClick={() => setEditing(true)}>Change</button>}
          </div>
          {!hasMomo && !editing && <p className={s.text}>Add your mobile money number so we can send your fee and bonus.</p>}

          {hasMomo && !editing && momo.momo_network && (
            <div className={s.momoLine}>
              <span className={`${s.momoBadge} ${BADGE[momo.momo_network].className}`} aria-hidden="true">{BADGE[momo.momo_network].text}</span>
              <div>
                <div className={s.momoNumber}>{momo.momo_number?.replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3')}</div>
                <div className={s.momoName}>{momo.momo_name} · {momo.momo_network}</div>
              </div>
            </div>
          )}

          {(editing || !hasMomo) && (
            <MomoForm initial={momo} country={ready.country} demo={ready.demo}
              onSaved={(m) => { setMomo(m); setEditing(false); }}
              onCancel={hasMomo ? () => setEditing(false) : undefined} />
          )}
        </Card>

        <h2 className={s.listTitle}>Payments</h2>
        <Card className={s.list}>
          {live.length === 0 ? (
            <p className={s.empty}>No payments yet. Your fee shows here as soon as your post is in.</p>
          ) : live.map((p) => {
            const st = STATUS[p.status];
            const when = p.status === 'paid'
              ? `Paid ${shortDate(p.paid_at)}${p.reference ? ` · Ref ${p.reference}` : ''}`
              : p.due_date ? `Due by ${shortDate(p.due_date)}` : 'Being prepared';
            return (
              <div key={p.id} className={s.row}>
                <div>
                  <div className={s.rowName}>{p.kind === 'fee' ? 'Video fee' : 'Bonus'} · {campaignName(p)}</div>
                  <div className={s.rowMeta}>{when}</div>
                </div>
                <div className={s.rowRight}>
                  <div className={s.rowAmount}>{money(p.amount, p.currency)}</div>
                  <Pill tone={st.tone}>{st.label}</Pill>
                </div>
              </div>
            );
          })}
        </Card>
      </div>

      <BottomNav active="earnings" />

      {showPaid && newestPaid && (
        <Celebrate icon="money" eyebrow={`${newestPaid.kind === 'fee' ? 'Video fee' : 'Bonus'}${campaignName(newestPaid) === 'Past campaign' ? '' : ` · ${campaignName(newestPaid)}`}`}
          title="You’ve been paid!" amount={newestPaid.amount} currency={newestPaid.currency}
          text={`Sent to your ${momo.momo_network ?? 'mobile money'}${momo.momo_number ? ` ${momo.momo_number}` : ''}${newestPaid.reference ? `. Reference ${newestPaid.reference}` : ''}.`}
          action="Lovely, thank you" onDone={paidSeen} />
      )}
    </main>
  );
}
