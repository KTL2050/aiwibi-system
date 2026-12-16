'use client';

import { useCallback, useEffect, useState } from 'react';
import { AdminShell } from '@/components/admin/AdminShell';
import { Avatar, Button, Card, Pill, Skeleton, StarIcon } from '@/components/ui';
import { pickPhoto } from '@/lib/photo';
import { getSupabase } from '@/lib/supabase';
import { titleCase, type AdminProfile } from '@/lib/useAdmin';
import { shortDate } from '@/lib/types';
import { ProfilePanel } from './ProfilePanel';
import s from './page.module.css';

interface Creator {
  id: string;
  full_name: string | null;
  email: string | null;
  country: string | null;
  brand: string | null;
  created_at: string;
  /** Her own uploaded photo. */
  avatar_url?: string | null;
  /** What her round picture shows: her upload, else her account photo. */
  photo?: string | null;
}
interface Member {
  user_id: string;
  level: 'super_mom' | 'basic';
  method: 'admin' | 'auto';
  upgraded_at: string;
  downgraded_at: string | null;
  downgrade_reason: string | null;
  momo_number: string | null;
}
type Tab = 'super' | 'basic' | 'downgraded';


const OPEN_STATUSES = ['invited', 'accepted', 'draft_sent', 'changes_requested', 'approved', 'posted'];

function MemberRow({ creator, member, social, open, demo, adminId, onChange, onOpen }: {
  creator: Creator; member?: Member; social: string[]; open: number; demo?: boolean; adminId: string;
  onChange: (m: Member, message: string) => void;
  onOpen: () => void;
}) {
  const [confirm, setConfirm] = useState<'up' | 'down' | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isSuper = member?.level === 'super_mom';
  const first = creator.full_name?.split(' ')[0] ?? 'She';

  const save = async () => {
    setError(null);
    if (confirm === 'down' && reason.trim().length < 5) { setError('Write a short reason. It is kept on her record.'); return; }
    setBusy(true);
    const now = new Date().toISOString();
    const next: Member = confirm === 'up'
      ? { user_id: creator.id, level: 'super_mom', method: 'admin', upgraded_at: now, downgraded_at: null, downgrade_reason: null, momo_number: member?.momo_number ?? null }
      : { ...(member as Member), level: 'basic', downgraded_at: now, downgrade_reason: reason.trim() };
    try {
      if (!demo) {
        const sb = getSupabase();
        const { error: e } = confirm === 'up'
          ? await sb.from('sm_members').upsert({
              user_id: creator.id, level: 'super_mom', method: 'admin', upgraded_by: adminId, upgraded_at: now,
              downgraded_at: null, downgrade_reason: null, updated_at: now,
            }, { onConflict: 'user_id' })
          : await sb.from('sm_members').update({ level: 'basic', downgraded_at: now, downgrade_reason: reason.trim(), updated_at: now })
              .eq('user_id', creator.id);
        if (e) throw e;
      }
      onChange(next, confirm === 'up' ? `${creator.full_name ?? 'She'} is now a Super Mom.` : `${creator.full_name ?? 'She'} is back on Basic Lumio.`);
      setConfirm(null);
      setReason('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={s.rowWrap}>
      <div className={s.row}>
        <button type="button" className={`${s.who} ${s.whoBtn}`} onClick={onOpen} aria-label={`Open ${creator.full_name ?? 'creator'}'s profile`}>
          <Avatar name={creator.full_name} size={36} gold={isSuper} photo={creator.photo} />
          <div style={{ minWidth: 0 }}>
            <div className={s.name}>
              {creator.full_name ?? 'No name'}
              {isSuper && <StarIcon size={12} />}
            </div>
            <div className={s.sub}>{creator.email}</div>
          </div>
        </button>

        <div className={s.cell}>
          {creator.country ? titleCase(creator.country) : '—'}
          <div className={s.sub}>Joined {shortDate(creator.created_at)}</div>
        </div>

        <div className={s.cell}>
          {social.length
            ? <div className={s.chips}>{social.map((p) => <Pill key={p} tone="grey">{p === 'tiktok' ? 'TikTok' : titleCase(p)}</Pill>)}</div>
            : <span className={s.warn}>No account connected</span>}
        </div>

        <div className={s.cell}>
          {isSuper ? (
            <>
              Since {shortDate(member!.upgraded_at)}{member!.method === 'auto' ? ' · by performance' : ''}
              <div className={s.sub}>
                {open} open campaign{open === 1 ? '' : 's'}
                {!member!.momo_number && <span className={s.warn}> · no MoMo yet</span>}
              </div>
            </>
          ) : member?.downgraded_at ? (
            <>
              Downgraded {shortDate(member.downgraded_at)}
              <div className={s.sub} title={member.downgrade_reason ?? ''}>{member.downgrade_reason}</div>
            </>
          ) : <span className={s.sub}>Basic creator</span>}
        </div>

        <div className={s.actions}>
          {!confirm && (isSuper
            ? <Button variant="secondary" className={`${s.small} ${s.danger}`} onClick={() => setConfirm('down')}>Downgrade</Button>
            : <Button className={s.small} onClick={() => setConfirm('up')} disabled={!social.length}
                title={!social.length ? 'She needs a connected social account first' : undefined}>
                <StarIcon size={12} color="#fff" />{member ? 'Upgrade again' : 'Make Super Mom'}
              </Button>)}
        </div>
      </div>

      {confirm && (
        <div className={s.confirm}>
          {confirm === 'up' ? (
            <>
              <div className={s.confirmTitle}>Make {creator.full_name} a Super Mom?</div>
              <p className={s.confirmText}>
                She gets the Super Moms area: paid campaign invitations, draft review and mobile money payouts.
                You can invite her to campaigns straight away.
              </p>
            </>
          ) : (
            <>
              <div className={s.confirmTitle}>Downgrade {creator.full_name} to Basic Lumio?</div>
              <p className={s.confirmText}>
                {first} loses the Super Moms area and won&apos;t get new invitations.
                {open > 0 && <> She has <b>{open} open campaign{open === 1 ? '' : 's'}</b>: she won&apos;t be able to see {open === 1 ? 'it' : 'them'} any more. </>}
                Money already due to her stays on the Payments page.
              </p>
              <input className={s.input} value={reason} onChange={(e) => { setReason(e.target.value); setError(null); }} autoFocus
                placeholder="Reason, e.g. missed two post deadlines" aria-label="Reason for downgrade" maxLength={200} />
            </>
          )}
          {error && <p role="alert" className={s.error}>{error}</p>}
          <div className={s.confirmActions}>
            <Button variant="secondary" className={s.small} onClick={() => { setConfirm(null); setError(null); }} disabled={busy}>Cancel</Button>
            <Button className={s.small} onClick={save} disabled={busy} style={confirm === 'down' ? { background: 'var(--red-text)' } : undefined}>
              {busy ? 'Saving…' : confirm === 'up' ? 'Yes, make Super Mom' : 'Yes, downgrade'}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Members({ admin }: { admin: AdminProfile }) {
  const [creators, setCreators] = useState<Creator[] | null>(null);
  const [members, setMembers] = useState<Record<string, Member>>({});
  const [social, setSocial] = useState<Record<string, string[]>>({});
  const [open, setOpen] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('super');
  const [search, setSearch] = useState('');
  const [country, setCountry] = useState('all');
  const [toast, setToast] = useState<string | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if ((process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SM_PREVIEW === '1') && admin.demo) {
      const d = await import('@/demo/members');
      setCreators(d.DEMO_CREATORS as unknown as Creator[]);
      setMembers(Object.fromEntries((d.DEMO_MEMBERS as unknown as Member[]).map((m) => [m.user_id, m])));
      setSocial(d.DEMO_SOCIAL);
      setOpen(d.DEMO_OPEN);
      return;
    }
    const sb = getSupabase();
    const [c, m, so, inv] = await Promise.all([
      sb.from('profiles').select('id, full_name, email, country, brand, created_at, avatar_url').eq('role', 'mother').order('full_name'),
      sb.from('sm_members').select('user_id, level, method, upgraded_at, downgraded_at, downgrade_reason, momo_number'),
      sb.from('social_accounts').select('user_id, platform, avatar_url'),
      sb.from('sm_invitations').select('user_id, status').in('status', OPEN_STATUSES),
    ]);
    if (c.error || m.error) { setError((c.error ?? m.error)!.message); return; }
    const soc: Record<string, string[]> = {};
    (so.data ?? []).forEach((r) => { soc[r.user_id] = [...new Set([...(soc[r.user_id] ?? []), r.platform])]; });
    const opn: Record<string, number> = {};
    (inv.data ?? []).forEach((r) => { opn[r.user_id] = (opn[r.user_id] ?? 0) + 1; });
    const accounts = (so.data ?? []) as { user_id: string; platform: string; avatar_url: string | null }[];
    setCreators(((c.data ?? []) as Creator[]).map((x) => ({ ...x, photo: pickPhoto(x.avatar_url, accounts.filter((a) => a.user_id === x.id)) })));
    setMembers(Object.fromEntries(((m.data ?? []) as Member[]).map((x) => [x.user_id, x])));
    setSocial(soc);
    setOpen(opn);
  }, [admin.demo]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load() sets state after the request returns
    load();
  }, [load]);

  if (error) return <Card style={{ padding: 18, color: 'var(--red-text)' }}>Couldn&apos;t load creators: {error}</Card>;
  if (!creators) return <div className={s.wrap}><Skeleton height={50} /><Skeleton height={360} /></div>;

  const group = (c: Creator): Tab => {
    const m = members[c.id];
    return m?.level === 'super_mom' ? 'super' : m?.downgraded_at ? 'downgraded' : 'basic';
  };
  const counts = { super: 0, basic: 0, downgraded: 0 };
  creators.forEach((c) => { counts[group(c)] += 1; });

  const q = search.trim().toLowerCase();
  const shown = creators.filter((c) => group(c) === tab
    && (country === 'all' || c.country === country)
    && (!q || (c.full_name ?? '').toLowerCase().includes(q) || (c.email ?? '').toLowerCase().includes(q)));

  const changed = (m: Member, message: string) => {
    setMembers({ ...members, [m.user_id]: m });
    setToast(message);
  };

  const TABS: { key: Tab; label: string }[] = [
    { key: 'super', label: 'Super Moms' },
    { key: 'basic', label: 'Basic creators' },
    { key: 'downgraded', label: 'Downgraded' },
  ];

  return (
    <div className={s.wrap}>
      {toast && <Card className={s.toast}><span role="status">{toast}</span></Card>}
      <div className={s.bar}>
        <div className={s.tabs} role="tablist">
          {TABS.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={`${s.tab} ${tab === t.key ? s.tabOn : ''}`}
              onClick={() => { setTab(t.key); setToast(null); }}>
              {t.label}<span className={s.count}>{counts[t.key]}</span>
            </button>
          ))}
        </div>
        <div className={s.filters}>
          {admin.countries.length > 1 && (
            <select className={s.select} value={country} onChange={(e) => setCountry(e.target.value)} aria-label="Country">
              <option value="all">All countries</option>
              {admin.countries.map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}
            </select>
          )}
          <input className={s.search} placeholder="Search name or email" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search creators" />
        </div>
      </div>

      <Card className={s.table}>
        <div className={s.head}><span>Creator</span><span>Country</span><span>Accounts</span><span>Super Moms</span><span style={{ textAlign: 'right' }}>Action</span></div>
        {shown.length === 0 ? (
          <p className={s.empty}>
            {tab === 'super' ? 'No Super Moms yet. Upgrade creators from the Basic creators tab.' : tab === 'basic' ? 'No creators match.' : 'Nobody has been downgraded.'}
          </p>
        ) : shown.map((c) => (
          <MemberRow key={c.id} creator={c} member={members[c.id]} social={social[c.id] ?? []} open={open[c.id] ?? 0}
            demo={admin.demo} adminId={admin.userId} onChange={changed} onOpen={() => setProfileId(c.id)} />
        ))}
      </Card>

      {profileId && (() => {
        const c = creators.find((x) => x.id === profileId);
        return c ? <ProfilePanel creator={c} member={members[c.id]} platforms={social[c.id] ?? []} demo={admin.demo} onClose={() => setProfileId(null)} /> : null;
      })()}
    </div>
  );
}

export default function MembersPage() {
  return (
    <AdminShell section="members" title="Members" sub="Choose who gets the Super Moms area. Only creators with a connected account can be upgraded.">
      {(admin) => <Members admin={admin} />}
    </AdminShell>
  );
}
