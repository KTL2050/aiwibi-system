'use client';

import { useEffect, useState } from 'react';
import { AdminShell } from '@/components/admin/AdminShell';
import { getSupabase } from '@/lib/supabase';
import { BRANDS, titleCase, type AdminProfile } from '@/lib/useAdmin';
import { AskLumioSection } from './AskLumioSection';
import { IdeasSection } from './IdeasSection';
import { RewardsSection } from './RewardsSection';
import { TeamSection } from './TeamSection';
import { TiersSection } from './TiersSection';
import type { Brand, Scope } from './shared';
import s from './settings.module.css';

/*
  Settings (it replaces the old Lumio admin Settings page): points & tiers and brand
  hashtags, the rewards catalogue, video ideas, and the team (superadmin only).
  Everything is kept per country + brand; admins who manage more than one pick
  which one they're editing at the top.
*/

type Tab = 'tiers' | 'rewards' | 'ideas' | 'asklumio' | 'team';
const TABS: { key: Tab; label: string; sub: string }[] = [
  { key: 'tiers', label: 'Points & tiers', sub: 'Bronze, Silver, Gold' },
  { key: 'rewards', label: 'Rewards catalogue', sub: 'What moms can request' },
  { key: 'ideas', label: 'Video ideas', sub: 'Categories and examples' },
  { key: 'asklumio', label: 'Ask Lumio', sub: 'What the chat knows about products' },
  { key: 'team', label: 'Team', sub: 'Admins and their access' },
];

function Settings({ admin }: { admin: AdminProfile }) {
  const isSuper = admin.role === 'superadmin';
  const demo = !!admin.demo;
  const tabs = TABS.filter((t) => t.key !== 'team' || isSuper);
  const [tab, setTab] = useState<Tab>(() => {
    const t = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('tab') : null;
    return tabs.some((x) => x.key === t) ? (t as Tab) : 'tiers';
  });
  const [brands, setBrands] = useState<Brand[]>(BRANDS.map((k) => ({ key: k, name: titleCase(k) })));
  const [scope, setScope] = useState<Scope>({ country: admin.countries[0] ?? 'uganda', brand: admin.brands[0] ?? 'aiwibi' });

  // Brand names ("Uncle Bill's") from the brands table.
  useEffect(() => {
    (async () => {
      try {
        const rows: Brand[] = (process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SM_PREVIEW === '1') && demo ? (await import('@/demo/settings')).demoBrands() : await (async () => {
          const { data, error } = await getSupabase().from('brands').select('key, name').order('sort_order');
          if (error) throw error;
          return (data ?? []) as Brand[];
        })();
        if (rows.length) setBrands(rows.map((b) => ({ key: b.key, name: b.name })));
      } catch { /* keep the built-in names */ }
    })();
  }, [demo]);

  const pick = (t: Tab) => {
    setTab(t);
    const u = new URL(window.location.href);
    u.searchParams.set('tab', t);
    window.history.replaceState(null, '', u);
  };
  const brandName = (k: string) => brands.find((b) => b.key === k)?.name ?? titleCase(k);
  const scopeLabel = `${titleCase(scope.country)} · ${brandName(scope.brand)}`;
  const many = admin.countries.length > 1 || admin.brands.length > 1;

  return (
    <div className={s.wrap}>
      <nav className={s.tabs} aria-label="Settings sections">
        {tabs.map((t) => (
          <button key={t.key} type="button" aria-current={tab === t.key ? 'page' : undefined} className={`${s.tab} ${tab === t.key ? s.tabOn : ''}`} onClick={() => pick(t.key)}>
            <b>{t.label}</b><span>{t.sub}</span>
          </button>
        ))}
      </nav>

      <div className={s.body}>
        {many && tab !== 'team' && (
          <div className={s.scope}>
            <span>Editing</span>
            {admin.countries.length > 1 ? (
              <select value={scope.country} onChange={(e) => setScope({ ...scope, country: e.target.value })} aria-label="Country">
                {admin.countries.map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}
              </select>
            ) : <b>{titleCase(scope.country)}</b>}
            {admin.brands.length > 1 ? (
              <select value={scope.brand} onChange={(e) => setScope({ ...scope, brand: e.target.value })} aria-label="Brand">
                {admin.brands.map((b) => <option key={b} value={b}>{brandName(b)}</option>)}
              </select>
            ) : <b>{brandName(scope.brand)}</b>}
            <em>Each country and brand has its own tiers, rewards, ideas and product notes.</em>
          </div>
        )}

        {tab === 'tiers' && <TiersSection scope={scope} scopeLabel={scopeLabel} isSuper={isSuper} demo={demo} />}
        {tab === 'rewards' && <RewardsSection scope={scope} scopeLabel={scopeLabel} userId={admin.userId} demo={demo} />}
        {tab === 'ideas' && <IdeasSection scope={scope} scopeLabel={scopeLabel} demo={demo} />}
        {tab === 'asklumio' && <AskLumioSection scope={scope} scopeLabel={scopeLabel} userId={admin.userId} demo={demo} />}
        {tab === 'team' && isSuper && <TeamSection brands={brands} userId={admin.userId} demo={demo} />}
        {demo && <p className={s.hint}>Sample data: changes stay on this screen.</p>}
      </div>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <AdminShell section="settings" title="Settings" sub="Tiers, rewards, video ideas and your team, for each country and brand.">
      {(admin) => <Settings admin={admin} />}
    </AdminShell>
  );
}
