'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button, Card, Skeleton } from '@/components/ui';
import { getSupabase } from '@/lib/supabase';
import { COUNTRIES, titleCase } from '@/lib/useAdmin';
import { errText, type Brand, type Note } from './shared';
import s from './settings.module.css';

/*
  Team (superadmin only): invite an admin, choose which countries and brands each
  admin manages, or remove admin access (the account stays, as a normal account).
  All of it goes through the manage-admins function, as on the old Settings page.
*/

interface Admin { id: string; full_name: string | null; email: string | null; role: string; country: string | null; brand: string | null; admin_countries: string[] | null; admin_brands: string[] | null }
type InviteReply = { status: 'emailed' | 'invited' | 'promoted'; email?: string; link?: string | null };

async function callTeam<T>(action: string, payload: Record<string, unknown>): Promise<T> {
  const { data, error } = await getSupabase().functions.invoke('manage-admins', { body: { action, ...payload } });
  if (error) {
    let msg = error.message || 'Something went wrong';
    const ctx = (error as { context?: Response }).context;
    try { const body = await ctx?.json(); msg = body?.error || body?.message || msg; } catch { /* keep msg */ }
    if (ctx?.status === 404) msg = 'The manage-admins function is not deployed';
    throw new Error(msg);
  }
  return data as T;
}

const scopeOf = (list: string[] | null, single: string | null) => (list && list.length ? list : single ? [single] : []);

export function TeamSection({ brands, userId, demo }: { brands: Brand[]; userId: string; demo: boolean }) {
  const [admins, setAdmins] = useState<Admin[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<Note>(null);
  const [link, setLink] = useState<string | null>(null);
  const [open, setOpen] = useState<{ id: string; mode: 'access' | 'remove'; countries: string[]; brands: string[] } | null>(null);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [country, setCountry] = useState<string>(COUNTRIES[0]);
  const [brand, setBrand] = useState('');
  const brandName = (k: string) => brands.find((b) => b.key === k)?.name ?? titleCase(k);
  const shownBrand = brand || brands[0]?.key || '';

  const load = useCallback(async () => {
    try {
      const rows: Admin[] = (process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SM_PREVIEW === '1') && demo ? (await import('@/demo/settings')).demoAdmins() : await (async () => {
        const { data, error: e } = await getSupabase().from('profiles')
          .select('id, full_name, email, role, country, brand, admin_countries, admin_brands')
          .in('role', ['admin', 'superadmin']).order('role', { ascending: false }).order('full_name');
        if (e) throw e;
        return (data ?? []) as Admin[];
      })();
      setAdmins(rows);
    } catch (e) { setError(errText(e)); }
  }, [demo]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load() sets state after the request returns
    load();
  }, [load]);

  const invite = async () => {
    const em = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { setNote({ ok: false, text: 'Enter a valid email address.' }); return; }
    if (!shownBrand) { setNote({ ok: false, text: 'Choose a brand.' }); return; }
    setBusy('invite'); setNote(null); setLink(null);
    try {
      const res: InviteReply = demo ? { status: 'emailed', email: em } : await callTeam<InviteReply>('invite', { email: em, full_name: name.trim(), country, brand: shownBrand });
      if (res.status === 'invited' && res.link) { setLink(res.link); setNote({ ok: false, text: "The invitation email couldn't be sent. Copy the link below and send it yourself." }); }
      else setNote({ ok: true, text: res.status === 'promoted' ? `${em} already had an account and is now an admin.` : `Invitation emailed to ${res.email ?? em}.` });
      setEmail(''); setName('');
      if (!demo) await load();
    } catch (e) { setNote({ ok: false, text: `Couldn't invite: ${errText(e)}` }); }
    finally { setBusy(null); }
  };

  const tick = (list: string[], value: string, on: boolean) => {
    if (value === 'all') return on ? ['all'] : [];
    const rest = list.filter((x) => x !== 'all' && x !== value);
    return on ? [...rest, value] : rest;
  };

  const saveAccess = async (a: Admin) => {
    if (!open) return;
    if (!open.countries.length || !open.brands.length) { setNote({ ok: false, text: 'Choose at least one country and one brand.' }); return; }
    setBusy(a.id); setNote(null);
    try {
      if (!demo) await callTeam('set_scope', { userId: a.id, countries: open.countries, brands: open.brands });
      setAdmins((l) => l && l.map((x) => (x.id === a.id ? { ...x, admin_countries: open.countries, admin_brands: open.brands } : x)));
      setNote({ ok: true, text: `Access updated for ${a.full_name || a.email}.` });
      setOpen(null);
    } catch (e) { setNote({ ok: false, text: `Couldn't save: ${errText(e)}` }); }
    finally { setBusy(null); }
  };

  const revoke = async (a: Admin) => {
    setBusy(a.id); setNote(null);
    try {
      if (!demo) await callTeam('revoke', { userId: a.id });
      setAdmins((l) => l && l.filter((x) => x.id !== a.id));
      setNote({ ok: true, text: `${a.full_name || a.email} is no longer an admin. Their account stays, as a normal account.` });
      setOpen(null);
    } catch (e) { setNote({ ok: false, text: `Couldn't remove: ${errText(e)}` }); }
    finally { setBusy(null); }
  };

  const label = (list: string[], all: string, nameOf: (k: string) => string) => (list.includes('all') ? all : list.map(nameOf).join(', ') || 'None');

  return (
    <>
      <Card className={s.panel}>
        <div className={s.panelHead}><div><h2>Invite an admin</h2><p>If the person already has an account (for example they signed up as a creator), they become an admin straight away. Otherwise they get an email to set a password.</p></div></div>
        <div className={s.inviteGrid}>
          <label className={s.field}>Email<input type="email" autoComplete="off" value={email} placeholder="name@company.com" onChange={(e) => setEmail(e.target.value)} /></label>
          <label className={s.field}>Full name (optional)<input autoComplete="off" value={name} maxLength={80} placeholder="e.g. Grace Wanjiku" onChange={(e) => setName(e.target.value)} /></label>
          <label className={s.field}>Country<select value={country} onChange={(e) => setCountry(e.target.value)}>{COUNTRIES.map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}</select></label>
          <label className={s.field}>Brand<select value={shownBrand} onChange={(e) => setBrand(e.target.value)}>{brands.map((b) => <option key={b.key} value={b.key}>{b.name}</option>)}</select></label>
        </div>
        {link && (
          <div className={s.linkBox}>
            <input readOnly value={link} aria-label="Invitation link" onFocus={(e) => e.target.select()} />
            <Button variant="secondary" className={s.small} onClick={async () => {
              try { await navigator.clipboard.writeText(link); setNote({ ok: true, text: 'Link copied. It works once and expires after a while; if it does, invite the same email again.' }); }
              catch { setNote({ ok: false, text: 'Select the link and copy it.' }); }
            }}>Copy link</Button>
          </div>
        )}
        <div className={s.saveBar}><Button className={s.small} disabled={busy === 'invite'} onClick={invite}>{busy === 'invite' ? 'Inviting…' : 'Invite admin'}</Button></div>
      </Card>

      {note && <p role="status" className={note.ok ? s.ok : s.bad}>{note.text}</p>}

      <Card className={s.panel}>
        <div className={s.panelHead}><div><h2>Admins</h2><p>Change which countries and brands an admin manages, or remove their admin access.</p></div></div>
        {error ? <p className={s.bad}>Couldn&apos;t load admins: {error}</p> : !admins ? <Skeleton height={160} /> : (
          <div className={s.list}>
            {admins.map((a) => {
              const isSuper = a.role === 'superadmin';
              const cs = scopeOf(a.admin_countries, a.country); const bs = scopeOf(a.admin_brands, a.brand);
              const editing = open?.id === a.id;
              return (
                <div key={a.id} className={s.adminRow}>
                  <div className={s.adminWho}>
                    <b>{a.full_name || a.email || 'Admin'}</b>
                    <em>{a.email} · {isSuper ? 'Superadmin' : 'Admin'}</em>
                  </div>
                  <div className={s.adminScope}>
                    {isSuper ? 'All countries · All brands' : `${label(cs, 'All countries', titleCase)} · ${label(bs, 'All brands', brandName)}`}
                  </div>
                  {!isSuper && a.id !== userId && !editing && (
                    <div className={s.rowActions}>
                      <Button variant="secondary" className={s.small} onClick={() => setOpen({ id: a.id, mode: 'access', countries: cs, brands: bs })}>Change access</Button>
                      <button type="button" className={s.removeBtn} onClick={() => setOpen({ id: a.id, mode: 'remove', countries: cs, brands: bs })}>Remove admin</button>
                    </div>
                  )}
                  {editing && open.mode === 'access' && (
                    <div className={s.confirm}>
                      <b>What {a.full_name || 'this admin'} manages</b>
                      <fieldset className={s.ticks}><legend>Countries</legend>
                        {['all', ...COUNTRIES].map((c) => (
                          <label key={c} className={s.check}><input type="checkbox" checked={open.countries.includes(c)} onChange={(e) => setOpen({ ...open, countries: tick(open.countries, c, e.target.checked) })} /> {c === 'all' ? 'All countries' : titleCase(c)}</label>
                        ))}
                      </fieldset>
                      <fieldset className={s.ticks}><legend>Brands</legend>
                        {[{ key: 'all', name: 'All brands' }, ...brands].map((b) => (
                          <label key={b.key} className={s.check}><input type="checkbox" checked={open.brands.includes(b.key)} onChange={(e) => setOpen({ ...open, brands: tick(open.brands, b.key, e.target.checked) })} /> {b.name}</label>
                        ))}
                      </fieldset>
                      <div className={s.confirmActions}>
                        <Button variant="secondary" className={s.small} disabled={busy === a.id} onClick={() => setOpen(null)}>Cancel</Button>
                        <Button className={s.small} disabled={busy === a.id} onClick={() => saveAccess(a)}>{busy === a.id ? 'Saving…' : 'Save access'}</Button>
                      </div>
                    </div>
                  )}
                  {editing && open.mode === 'remove' && (
                    <div className={s.confirm}>
                      <b>Remove admin access for {a.full_name || a.email}?</b>
                      <p>They can no longer open Lumio Admin. Their account stays, as a normal account. You can invite them again later.</p>
                      <div className={s.confirmActions}>
                        <Button variant="secondary" className={s.small} disabled={busy === a.id} onClick={() => setOpen(null)}>Cancel</Button>
                        <Button className={s.small} style={{ background: 'var(--red-text)' }} disabled={busy === a.id} onClick={() => revoke(a)}>{busy === a.id ? 'Removing…' : 'Yes, remove admin'}</Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </>
  );
}
