'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { AdminShell } from '@/components/admin/AdminShell';
import { Avatar, Button, Card, Pill, Skeleton, type PillTone } from '@/components/ui';
import { getSupabase } from '@/lib/supabase';
import { titleCase, type AdminProfile } from '@/lib/useAdmin';
import { money, shortDate, type InvitationStatus } from '@/lib/types';
import s from './page.module.css';

type CampaignStatus = 'draft' | 'live' | 'ended';
interface Invite { id: string; status: InvitationStatus; user_id: string; is_test?: boolean; creator: { full_name: string | null } | null }
interface Row {
  id: string;
  name: string;
  product: string | null;
  image_url: string | null;
  hashtag: string;
  tier: 'short' | 'long';
  fee: number;
  max_bonus: number;
  currency: 'UGX' | 'KES';
  post_deadline: string | null;
  country: string | null;
  status: CampaignStatus;
  created_at: string;
  invitations: Invite[];
}

/** The five steps every invited mom moves through, as counts on each campaign. */
const FUNNEL: { label: string; reached: InvitationStatus[] }[] = [
  { label: 'Invited', reached: ['invited', 'declined', 'accepted', 'draft_sent', 'changes_requested', 'approved', 'posted', 'bonus_locked'] },
  { label: 'Said yes', reached: ['accepted', 'draft_sent', 'changes_requested', 'approved', 'posted', 'bonus_locked'] },
  { label: 'Draft in', reached: ['draft_sent', 'changes_requested', 'approved', 'posted', 'bonus_locked'] },
  { label: 'Approved', reached: ['approved', 'posted', 'bonus_locked'] },
  { label: 'Posted', reached: ['posted', 'bonus_locked'] },
];
const MOM_STATUS: Record<InvitationStatus, { label: string; tone: PillTone }> = {
  invited: { label: 'Not answered', tone: 'grey' },
  accepted: { label: 'Filming', tone: 'brand' },
  draft_sent: { label: 'Draft to review', tone: 'amber' },
  changes_requested: { label: 'Fixing draft', tone: 'amber' },
  approved: { label: 'Approved', tone: 'green' },
  posted: { label: 'Posted', tone: 'green' },
  bonus_locked: { label: 'Complete', tone: 'green' },
  declined: { label: 'Said not now', tone: 'grey' },
  cancelled: { label: 'Cancelled', tone: 'grey' },
};
const TABS: { key: CampaignStatus; label: string }[] = [
  { key: 'live', label: 'Live' },
  { key: 'draft', label: 'Drafts' },
  { key: 'ended', label: 'Ended' },
];


function CampaignRow({ row, demo, onChange }: { row: Row; demo?: boolean; onChange: (id: string, status: CampaignStatus, cancelled: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState<'live' | 'end' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Everyone on the campaign (test account included) is listed under "See moms";
  // the counts only use real moms, so tests never look like real progress.
  const listed = row.invitations.filter((i) => i.status !== 'cancelled');
  const counted = listed.filter((i) => !i.is_test);
  const declined = counted.filter((i) => i.status === 'declined').length;
  const waiting = listed.filter((i) => i.status === 'draft_sent').length;
  const late = row.status === 'live' && row.post_deadline && row.post_deadline < new Date().toISOString().slice(0, 10)
    && counted.some((i) => !['posted', 'bonus_locked', 'declined'].includes(i.status));
  // Ending: moms who never answered are cancelled; moms who said yes can still finish and get paid.
  const unanswered = listed.filter((i) => i.status === 'invited');
  const stillWorking = counted.filter((i) => ['accepted', 'draft_sent', 'changes_requested', 'approved'].includes(i.status)).length;

  const goLive = async () => {
    setBusy(true);
    setError(null);
    try {
      if (!demo) {
        const { error: e } = await getSupabase().from('sm_campaigns').update({ status: 'live' }).eq('id', row.id);
        if (e) throw e;
      }
      onChange(row.id, 'live', []);
      setConfirm(null);
      setBusy(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not put it live. Please try again.');
      setBusy(false);
    }
  };

  const endCampaign = async () => {
    setBusy(true);
    setError(null);
    try {
      const ids = unanswered.map((i) => i.id);
      if (!demo) {
        const sb = getSupabase();
        if (ids.length) {
          const { error: e } = await sb.from('sm_invitations').update({ status: 'cancelled' }).in('id', ids).eq('status', 'invited');
          if (e) throw e;
        }
        const { error: e2 } = await sb.from('sm_campaigns').update({ status: 'ended' }).eq('id', row.id);
        if (e2) throw e2;
      }
      onChange(row.id, 'ended', ids);
      setConfirm(null);
      setBusy(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not end the campaign. Please try again.');
      setBusy(false);
    }
  };

  return (
    <Card className={s.card}>
      <div className={s.main}>
        <div className={s.photo}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {row.image_url ? <img src={row.image_url} alt="" /> : <span>No photo</span>}
        </div>

        <div className={s.info}>
          <div className={s.nameLine}>
            <h2 className={s.name}>{row.name}</h2>
            {waiting > 0 && <Pill tone="amber">{waiting} draft{waiting === 1 ? '' : 's'} to review</Pill>}
            {late && <Pill tone="red">Past deadline</Pill>}
          </div>
          <div className={s.meta}>
            {row.product} · {row.tier === 'short' ? '15–30 sec' : '45–90 sec'} · {money(row.fee, row.currency)} + bonus up to {money(row.max_bonus, row.currency)}
          </div>
          <div className={s.meta}>
            {row.country ? titleCase(row.country) : ''} · {row.hashtag} · {row.post_deadline ? `Post by ${shortDate(row.post_deadline)}` : 'No deadline set'}
          </div>
        </div>

        <div className={s.funnel} aria-label="Progress of invited moms">
          {FUNNEL.map((step) => {
            const n = counted.filter((i) => step.reached.includes(i.status)).length;
            return (
              <div key={step.label} className={`${s.step} ${n ? s.stepOn : ''}`}>
                <div className={s.stepValue}>{n}</div>
                <div className={s.stepLabel}>{step.label}</div>
              </div>
            );
          })}
          {declined > 0 && <div className={s.declined}>{declined} said not now</div>}
        </div>

        <div className={s.actions}>
          {row.status === 'draft' && !confirm && (
            <Button onClick={() => setConfirm('live')} disabled={listed.length === 0} title={listed.length === 0 ? 'Invite at least one Super Mom first' : undefined}>Go live</Button>
          )}
          {row.status === 'live' && !confirm && (
            <Button variant="secondary" onClick={() => setConfirm('end')}>End campaign</Button>
          )}
          {!confirm && (
            <Link href={`/admin/campaigns/new/?id=${row.id}${demo ? '&demo=1' : ''}`} className={s.editLink}>Edit campaign</Link>
          )}
          <button type="button" className={s.toggle} onClick={() => setOpen((v) => !v)} aria-expanded={open}>
            {open ? 'Hide moms' : `See moms (${listed.length})`}
          </button>
        </div>
      </div>

      {confirm === 'live' && (
        <div className={s.confirm}>
          <p><b>Put “{row.name}” live?</b> The {counted.length} invited Super Mom{counted.length === 1 ? '' : 's'} will get a notification and can accept it straight away.</p>
          {error && <p className={s.error}>{error}</p>}
          <div className={s.confirmBtns}>
            <Button variant="secondary" onClick={() => { setConfirm(null); setError(null); }} disabled={busy}>Cancel</Button>
            <Button onClick={goLive} disabled={busy}>{busy ? 'Putting it live…' : 'Yes, go live'}</Button>
          </div>
        </div>
      )}
      {confirm === 'end' && (
        <div className={`${s.confirm} ${s.confirmEnd}`}>
          <p><b>End “{row.name}”?</b> No one new can join it.</p>
          <ul className={s.endList}>
            <li>{unanswered.length ? <><b>{unanswered.length}</b> mom{unanswered.length === 1 ? '' : 's'} who never answered will have the invite cancelled{unanswered.length <= 4 ? ` (${unanswered.map((i) => i.creator?.full_name?.split(' ')[0] ?? 'one mom').join(', ')})` : ''}.</> : 'Everyone invited has already answered, so no invites are cancelled.'}</li>
            <li>{stillWorking ? <><b>{stillWorking}</b> mom{stillWorking === 1 ? ' who is' : 's who are'} still working on it can finish, post and get paid as normal.</> : 'No one is still working on it.'}</li>
          </ul>
          {error && <p className={s.error}>{error}</p>}
          <div className={s.confirmBtns}>
            <Button variant="secondary" onClick={() => { setConfirm(null); setError(null); }} disabled={busy}>Keep it live</Button>
            <Button onClick={endCampaign} disabled={busy}>{busy ? 'Ending…' : 'Yes, end campaign'}</Button>
          </div>
        </div>
      )}

      {open && (
        <div className={s.moms}>
          {listed.length === 0 ? <p className={s.empty}>No Super Moms invited to this campaign yet.</p> : listed.map((i) => (
            <div key={i.id} className={s.mom}>
              <Avatar name={i.creator?.full_name} size={30} />
              <span className={s.momName}>{i.creator?.full_name ?? 'No name'}{i.is_test && <span className={s.testTag}>Test</span>}</span>
              <Pill tone={MOM_STATUS[i.status].tone}>{MOM_STATUS[i.status].label}</Pill>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function Campaigns({ admin }: { admin: AdminProfile }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<CampaignStatus>('live');
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    if ((process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SM_PREVIEW === '1') && admin.demo) { setRows((await import('@/demo/campaigns')).DEMO_ROWS as unknown as Row[]); return; }
    const { data, error: e } = await getSupabase()
      .from('sm_campaigns')
      .select(`id, name, product, image_url, hashtag, tier, fee, max_bonus, currency, post_deadline, country, status, created_at,
        invitations:sm_invitations(id, status, user_id, is_test, creator:profiles!sm_invitations_user_id_fkey(full_name))`)
      .order('created_at', { ascending: false });
    if (e) { setError(e.message); return; }
    setRows((data ?? []) as unknown as Row[]);
  }, [admin.demo]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load() sets state after the request returns
    load();
  }, [load]);

  if (error) return <Card style={{ padding: 18, color: 'var(--red-text)' }}>Couldn&apos;t load campaigns: {error}</Card>;
  if (!rows) return <div className={s.wrap}><Skeleton height={60} /><Skeleton height={140} /><Skeleton height={140} /></div>;

  const onChange = (id: string, status: CampaignStatus, cancelled: string[]) => {
    const name = rows.find((r) => r.id === id)?.name;
    setRows(rows.map((r) => (r.id !== id ? r : {
      ...r, status,
      invitations: r.invitations.map((i) => (cancelled.includes(i.id) ? { ...i, status: 'cancelled' as const } : i)),
    })));
    setTab(status);
    setToast(status === 'live'
      ? `“${name}” is live. The invited moms have been notified.`
      : `“${name}” has ended.${cancelled.length ? ` ${cancelled.length} unanswered invite${cancelled.length === 1 ? '' : 's'} cancelled.` : ''}`);
    setTimeout(() => setToast(null), 5000);
  };

  const q = search.trim().toLowerCase();
  const shown = rows.filter((r) => r.status === tab && (!q || `${r.name} ${r.product ?? ''} ${r.hashtag}`.toLowerCase().includes(q)));
  const live = rows.filter((r) => r.status === 'live');
  const real = (r: Row) => r.invitations.filter((i) => !i.is_test); // the test account isn't counted
  const active = live.flatMap(real).filter((i) => !['declined', 'cancelled', 'bonus_locked'].includes(i.status));
  const toReview = rows.flatMap((r) => r.invitations).filter((i) => i.status === 'draft_sent').length; // ended campaigns can still have drafts to review; test drafts too, so they can be reviewed
  const posted = rows.flatMap(real).filter((i) => i.status === 'posted' || i.status === 'bonus_locked').length;

  return (
    <div className={s.wrap}>
      <div className={s.tiles}>
        <Card className={s.tile}><div className={s.tileLabel}>Live campaigns</div><div className={s.tileValue}>{live.length}</div><div className={s.tileSub}>{active.length} moms working on them</div></Card>
        <Card className={s.tile}><div className={s.tileLabel}>Drafts to review</div><div className={s.tileValue}>{toReview}</div>
          <div className={s.tileSub}>{toReview ? <Link href={`/admin/review/${admin.demo ? '?demo=1' : ''}`} className={s.tileLink}>Open Draft review →</Link> : 'All caught up'}</div></Card>
        <Card className={s.tile}><div className={s.tileLabel}>Videos posted</div><div className={s.tileValue}>{posted}</div><div className={s.tileSub}>across all campaigns</div></Card>
      </div>

      <div className={s.bar}>
        <div className={s.tabs} role="tablist" aria-label="Campaign status">
          {TABS.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={`${s.tab} ${tab === t.key ? s.tabOn : ''}`} onClick={() => setTab(t.key)}>
              {t.label}<span className={s.count}>{rows.filter((r) => r.status === t.key).length}</span>
            </button>
          ))}
        </div>
        <input className={s.search} type="search" placeholder="Search campaign, product or hashtag" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search campaigns" />
      </div>

      {toast && <div className={s.toast} role="status">{toast}</div>}

      {shown.length === 0 ? (
        <Card className={s.emptyCard}>
          {q ? 'No campaigns match your search.'
            : tab === 'live' ? 'No campaigns are live right now.'
            : tab === 'draft' ? 'No drafts. Campaigns you save without putting live will wait here.'
            : 'No ended campaigns yet.'}
          {!q && tab !== 'ended' && <div style={{ marginTop: 12 }}><Link href={`/admin/campaigns/new/${admin.demo ? '?demo=1' : ''}`}><Button>New campaign</Button></Link></div>}
        </Card>
      ) : (
        <div className={s.list}>{shown.map((r) => <CampaignRow key={r.id} row={r} demo={admin.demo} onChange={onChange} />)}</div>
      )}
    </div>
  );
}

function NewButton() {
  // Keeps sample mode when moving to the form.
  const [keep, setKeep] = useState('');
  useEffect(() => {
    const demo = new URLSearchParams(window.location.search).get('demo');
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the address after load
    if (demo) setKeep(`?demo=${demo}`);
  }, []);
  return <Link href={`/admin/campaigns/new/${keep}`}><Button>+ New campaign</Button></Link>;
}

export default function CampaignsPage() {
  return (
    <AdminShell section="campaigns" title="Campaigns" sub="Every Super Moms campaign, and how far each invited mom has got." action={<NewButton />}>
      {(admin) => <Campaigns admin={admin} />}
    </AdminShell>
  );
}
