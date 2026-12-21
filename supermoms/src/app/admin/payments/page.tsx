'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AdminShell } from '@/components/admin/AdminShell';
import { Avatar, Button, Card, Pill, Skeleton } from '@/components/ui';
import { getSupabase } from '@/lib/supabase';
import type { AdminProfile } from '@/lib/useAdmin';
import { money, shortDate, type Momo } from '@/lib/types';
import s from './page.module.css';

interface Row {
  id: string;
  user_id: string;
  kind: 'fee' | 'bonus';
  amount: number;
  currency: 'UGX' | 'KES';
  points: number | null;
  status: 'due' | 'review' | 'paid' | 'cancelled';
  due_date: string | null;
  reference: string | null;
  paid_at: string | null;
  invitation: { post_url: string | null; campaign: { name: string } | null } | null;
  creator: { full_name: string | null } | null;
}

const today = () => new Date().toISOString().slice(0, 10);


const spaced = (n: string | null) => n?.replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3') ?? '';

function PayRow({ row, momo, demo, onPaid }: { row: Row; momo?: Momo; demo?: boolean; onPaid: (id: string, ref: string) => void }) {
  const [open, setOpen] = useState(false);
  const [ref, setRef] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const overdue = row.status !== 'paid' && !!row.due_date && row.due_date < today();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ref.trim()) { setError('Enter the mobile money reference from the transfer SMS.'); return; }
    setBusy(true);
    setError(null);
    try {
      if (!demo) {
        const { error: rpcError } = await getSupabase().rpc('sm_mark_paid', { p_payment: row.id, p_reference: ref.trim() });
        if (rpcError) throw rpcError;
      }
      onPaid(row.id, ref.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save. Please try again.');
      setBusy(false);
    }
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(momo?.momo_number ?? ''); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* blocked */ }
  };

  return (
    <div className={`${s.row} ${overdue ? s.rowOverdue : ''}`}>
      <div className={s.who}>
        <Avatar name={row.creator?.full_name} size={34} />
        <div style={{ minWidth: 0 }}>
          <div className={s.name}>{row.creator?.full_name ?? 'Creator'}</div>
          <div className={s.sub}>{row.invitation?.campaign?.name ?? 'Campaign'}</div>
        </div>
      </div>

      <div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <Pill tone={row.kind === 'fee' ? 'brand' : 'gold'}>{row.kind === 'fee' ? 'Video fee' : 'Bonus'}</Pill>
          {row.points != null && <span className={s.sub} style={{ marginTop: 0 }}>{row.points.toLocaleString('en-UG')} pts</span>}
        </div>
        {row.invitation?.post_url && (
          <a className={s.postLink} href={row.invitation.post_url} target="_blank" rel="noopener noreferrer">Check her post ↗</a>
        )}
      </div>

      <div>
        <div className={s.amount}>{money(row.amount, row.currency)}</div>
        {row.status === 'paid'
          ? <div className={s.sub}>Paid {shortDate(row.paid_at)}</div>
          : <div className={`${s.sub} ${overdue ? s.subRed : ''}`}>{overdue ? 'Overdue · ' : 'Due '}{shortDate(row.due_date)}</div>}
      </div>

      <div className={s.momo}>
        {momo?.momo_number ? (
          <>
            <div className={s.momoNum}>
              {momo.momo_network} {spaced(momo.momo_number)}
              {row.status !== 'paid' && <button type="button" className={s.copy} onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>}
            </div>
            <div className={s.sub}>{momo.momo_name}</div>
          </>
        ) : <span className={s.noMomo}>No mobile money number yet</span>}
      </div>

      <div className={s.actionCell}>
        {row.status === 'paid' ? (
          <div className={s.paidRef}><Pill tone="green">Paid</Pill><span>Ref {row.reference}</span></div>
        ) : open ? (
          <form className={s.payForm} onSubmit={submit}>
            <input className={s.ref} autoFocus value={ref} onChange={(e) => { setRef(e.target.value); setError(null); }}
              placeholder="MoMo reference" aria-label={`Mobile money reference for ${row.creator?.full_name ?? 'creator'}`} />
            <Button type="submit" className={s.small} disabled={busy}>{busy ? '…' : 'Save'}</Button>
            <button type="button" className={s.cancel} onClick={() => { setOpen(false); setError(null); }} aria-label="Cancel">×</button>
          </form>
        ) : (
          <Button variant="secondary" className={s.small} onClick={() => setOpen(true)} disabled={!momo?.momo_number}
            title={!momo?.momo_number ? 'She needs to add her mobile money number first' : undefined}>
            Mark as paid
          </Button>
        )}
      </div>
      {error && <p role="alert" className={s.rowError}>{error}</p>}
    </div>
  );
}

function Payments({ admin }: { admin: AdminProfile }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [momo, setMomo] = useState<Record<string, Momo>>({});
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'open' | 'paid'>('open');
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    if ((process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SM_PREVIEW === '1') && admin.demo) { const d = await import('@/demo/payments'); setRows(d.DEMO_ROWS as unknown as Row[]); setMomo(d.DEMO_MOMO as unknown as Record<string, Momo>); return; }
    const sb = getSupabase();
    const { data, error: e } = await sb
      .from('sm_payments')
      .select(`id, user_id, kind, amount, currency, points, status, due_date, reference, paid_at,
        invitation:sm_invitations(post_url, campaign:sm_campaigns(name)),
        creator:profiles!sm_payments_user_id_fkey(full_name)`)
      .neq('status', 'cancelled')
      .eq('is_test', false) // the test account is never paid out
      .order('due_date', { ascending: true, nullsFirst: false });
    if (e) { setError(e.message); return; }
    const list = (data ?? []) as unknown as Row[];
    const ids = [...new Set(list.map((r) => r.user_id))];
    const map: Record<string, Momo> = {};
    if (ids.length) {
      const { data: m } = await sb.from('sm_members').select('user_id, momo_network, momo_number, momo_name').in('user_id', ids);
      (m ?? []).forEach((x) => { map[x.user_id] = x as Momo; });
    }
    setMomo(map);
    setRows(list);
  }, [admin.demo]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load() sets state after the request returns
    load();
  }, [load]);

  if (error) return <Card style={{ padding: 18, color: 'var(--red-text)' }}>Couldn&apos;t load payments: {error}</Card>;
  if (!rows) return <div className={s.wrap}><Skeleton height={90} /><Skeleton height={320} /></div>;

  const open = rows.filter((r) => r.status !== 'paid');
  const paid = rows.filter((r) => r.status === 'paid').sort((a, b) => (b.paid_at ?? '').localeCompare(a.paid_at ?? ''));
  const overdue = open.filter((r) => r.due_date && r.due_date < today());
  const now = new Date();
  const paidMonth = paid.filter((r) => r.paid_at && new Date(r.paid_at).getMonth() === now.getMonth() && new Date(r.paid_at).getFullYear() === now.getFullYear());
  const currency = rows[0]?.currency ?? 'UGX';
  const sum = (list: Row[]) => list.reduce((a, r) => a + r.amount, 0);

  const q = search.trim().toLowerCase();
  const shown = (tab === 'open' ? open : paid).filter((r) =>
    !q || (r.creator?.full_name ?? '').toLowerCase().includes(q) || (r.invitation?.campaign?.name ?? '').toLowerCase().includes(q));

  const onPaid = (id: string, reference: string) => {
    const row = rows.find((r) => r.id === id);
    setRows(rows.map((r) => (r.id === id ? { ...r, status: 'paid', reference, paid_at: new Date().toISOString() } : r)));
    setToast(`Marked paid. ${row?.creator?.full_name ?? 'She'} gets a notification with ref ${reference}.`);
  };

  return (
    <div className={s.wrap}>
      {toast && <Card className={s.toast}><span role="status">{toast}</span></Card>}
      <div className={s.tiles}>
        <Card className={s.tile}>
          <div className={s.tileLabel}>To pay</div>
          <div className={s.tileValue}>{money(sum(open), currency)}</div>
          <div className={s.tileSub}>{open.length} payment{open.length === 1 ? '' : 's'}</div>
        </Card>
        <Card className={`${s.tile} ${overdue.length ? s.tileRed : ''}`}>
          <div className={s.tileLabel}>Overdue</div>
          <div className={s.tileValue}>{money(sum(overdue), currency)}</div>
          <div className={s.tileSub}>{overdue.length ? `${overdue.length} past the due date` : 'Nothing late'}</div>
        </Card>
        <Card className={s.tile}>
          <div className={s.tileLabel}>Paid in {now.toLocaleDateString('en-GB', { month: 'long' })}</div>
          <div className={s.tileValue}>{money(sum(paidMonth), currency)}</div>
          <div className={s.tileSub}>{paidMonth.length} payment{paidMonth.length === 1 ? '' : 's'}</div>
        </Card>
      </div>

      <div className={s.bar}>
        <div className={s.tabs} role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'open'} className={`${s.tab} ${tab === 'open' ? s.tabOn : ''}`} onClick={() => setTab('open')}>
            To pay<span className={s.count}>{open.length}</span>
          </button>
          <button type="button" role="tab" aria-selected={tab === 'paid'} className={`${s.tab} ${tab === 'paid' ? s.tabOn : ''}`} onClick={() => setTab('paid')}>
            Paid<span className={s.count}>{paid.length}</span>
          </button>
        </div>
        <input className={s.search} placeholder="Search creator or campaign" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search payments" />
      </div>

      <Card className={s.table}>
        <div className={s.head}><span>Creator</span><span>What for</span><span>Amount</span><span>Mobile money</span><span style={{ textAlign: 'right' }}>{tab === 'open' ? 'Action' : 'Reference'}</span></div>
        {shown.length === 0
          ? <p className={s.empty}>{tab === 'open' ? 'Nothing to pay right now.' : 'No payments made yet.'}</p>
          : shown.map((r) => <PayRow key={r.id} row={r} momo={momo[r.user_id]} demo={admin.demo} onPaid={onPaid} />)}
      </Card>
    </div>
  );
}

export default function PaymentsPage() {
  return (
    <AdminShell section="payments" title="Payments" sub="Send the money by mobile money first, then record the reference here.">
      {(admin) => <Payments admin={admin} />}
    </AdminShell>
  );
}
