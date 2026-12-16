'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { AdminShell } from '@/components/admin/AdminShell';
import { Button, Card } from '@/components/ui';
import { getSupabase } from '@/lib/supabase';
import { titleCase, type AdminProfile } from '@/lib/useAdmin';
import { isHttpUrl, money } from '@/lib/types';
import s from './page.module.css';

const CAP = 150000;
const SITE = 'https://lumio.ug';
const PHOTOS = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `${SITE}/image${n}.jpg`);
const TIERS = {
  short: { label: '15–30 sec', fee: 25000, bonus: 125000 },
  long: { label: '45–90 sec', fee: 40000, bonus: 110000 },
};

interface SuperMomRow { user_id: string; full_name: string | null; country: string | null; brand: string | null }

const lines = (v: string) => v.split('\n').map((l) => l.trim()).filter(Boolean);
const today = () => new Date().toISOString().slice(0, 10);

function CreateCampaign({ admin }: { admin: AdminProfile }) {
  const [name, setName] = useState('');
  const [product, setProduct] = useState('');
  const [country, setCountry] = useState(admin.countries[0] ?? 'uganda');
  const [brand, setBrand] = useState(admin.brands[0] ?? 'aiwibi');
  const [platform, setPlatform] = useState<'instagram' | 'tiktok' | 'both'>('instagram');
  const [tier, setTier] = useState<'short' | 'long'>('short');
  const [fee, setFee] = useState(TIERS.short.fee);
  const [bonus, setBonus] = useState(TIERS.short.bonus);
  const [image, setImage] = useState<string>('');
  const [brief, setBrief] = useState('');
  const [dos, setDos] = useState('');
  const [donts, setDonts] = useState('');
  const [hashtag, setHashtag] = useState('#');
  const [deadline, setDeadline] = useState('');

  const [moms, setMoms] = useState<SuperMomRow[] | null>(null);
  const [momsError, setMomsError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');

  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState<'draft' | 'live' | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ status: 'draft' | 'live'; invited: number } | null>(null);

  const currency = country === 'kenya' ? 'KES' : 'UGX';

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if ((process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SM_PREVIEW === '1') && admin.demo) { setMoms((await import('@/demo/campaignNew')).DEMO_MOMS); return; }
      const { data, error } = await getSupabase()
        .from('sm_members')
        .select('user_id, profile:profiles!sm_members_user_id_fkey(full_name, country, brand)')
        .eq('level', 'super_mom');
      if (cancelled) return;
      if (error) { setMomsError(error.message); return; }
      type Row = { user_id: string; profile: { full_name: string | null; country: string | null; brand: string | null } | null };
      setMoms(((data ?? []) as unknown as Row[]).map((r) => ({ user_id: r.user_id, ...(r.profile ?? { full_name: null, country: null, brand: null }) })));
    })();
    return () => { cancelled = true; };
  }, [admin.demo]);

  const eligible = useMemo(
    () => (moms ?? []).filter((m) => m.country === country && m.brand === brand)
      .sort((a, b) => (a.full_name ?? '').localeCompare(b.full_name ?? '')),
    [moms, country, brand],
  );
  const shown = eligible.filter((m) => (m.full_name ?? '').toLowerCase().includes(search.trim().toLowerCase()));

  // Only creators in the campaign's country and brand can be invited, even if picked before a switch.
  const selected = eligible.filter((m) => picked.has(m.user_id)).map((m) => m.user_id);

  const chooseTier = (t: 'short' | 'long') => { setTier(t); setFee(TIERS[t].fee); setBonus(TIERS[t].bonus); };
  const toggle = (id: string) => setPicked((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const total = fee + bonus;
  const errors = {
    name: name.trim().length < 3 ? 'Give the campaign a name' : null,
    hashtag: !/^#[A-Za-z0-9_]{3,}$/.test(hashtag.trim()) ? 'Start with # and use letters, numbers or _ only (no spaces)' : null,
    deadline: deadline && deadline < today() ? 'The deadline is in the past' : null,
    pay: total > CAP ? `Fee + bonus is ${money(total, currency)}, over the ${money(CAP, currency)} cap` : fee < 0 || bonus < 0 ? 'Amounts can’t be negative' : null,
    image: image && !isHttpUrl(image) ? 'Pick a photo or paste a full https:// link' : null,
  };
  const liveErrors = { ...errors, brief: brief.trim().length < 20 ? 'Write the brief (at least a sentence or two)' : null };
  const show = (key: keyof typeof liveErrors) => (tried ? liveErrors[key] : null);

  const save = async (status: 'draft' | 'live') => {
    setTried(true);
    setFormError(null);
    const check = status === 'live' ? liveErrors : errors;
    if (Object.values(check).some(Boolean)) { setFormError('Fix the fields marked in red.'); return; }
    if (status === 'live' && selected.length === 0) { setFormError('Pick at least one Super Mom to invite, or save as draft.'); return; }

    setBusy(status);
    try {
      if (!admin.demo) {
        const sb = getSupabase();
        const { data: row, error } = await sb.from('sm_campaigns').insert({
          name: name.trim(), product: product.trim() || null, brief: brief.trim() || null,
          dos: lines(dos), donts: lines(donts), image_url: image || null, hashtag: hashtag.trim(),
          platform, tier, fee, max_bonus: bonus, currency, post_deadline: deadline || null,
          country, brand, status,
        }).select('id').single();
        if (error) throw error;
        if (selected.length > 0) {
          const { error: invError } = await sb.from('sm_invitations')
            .insert(selected.map((user_id) => ({ campaign_id: row.id, user_id })));
          if (invError) throw new Error(`Campaign saved, but invitations failed: ${invError.message}`);
        }
      }
      setSaved({ status, invited: selected.length });
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Could not save. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  if (saved) {
    return (
      <Card className={s.done}>
        <h2 className={s.doneTitle}>{saved.status === 'live' ? 'Campaign is live' : 'Saved as draft'}</h2>
        <p className={s.doneText}>
          {saved.status === 'live'
            ? `${saved.invited} Super Mom${saved.invited === 1 ? '' : 's'} invited. They'll see it on their Super Moms home page.`
            : `Creators can't see it yet.${saved.invited ? ` ${saved.invited} invitation${saved.invited === 1 ? '' : 's'} saved and will show once it goes live.` : ''}`}
        </p>
        <div className={s.doneActions}>
          <Link href={`/admin/campaigns/${admin.demo ? "?demo=1" : ""}`}><Button variant="secondary">All campaigns</Button></Link>
          <Button onClick={() => window.location.reload()}>Create another</Button>
        </div>
      </Card>
    );
  }

  return (
    <div className={s.layout}>
      <div className={s.col}>
        <Card className={s.section}>
          <h2 className={s.sectionTitle}>Basics</h2>
          <div className={s.grid2}>
            <div className={s.field}>
              <label htmlFor="name" className={s.label}>Campaign name</label>
              <input id="name" className={`${s.input} ${show('name') ? s.bad : ''}`} value={name} onChange={(e) => setName(e.target.value)} placeholder="Wipe-time routine" />
              {show('name') && <p className={s.error}>{show('name')}</p>}
            </div>
            <div className={s.field}>
              <label htmlFor="product" className={s.label}>Product <span className={s.optional}>(optional)</span></label>
              <input id="product" className={s.input} value={product} onChange={(e) => setProduct(e.target.value)} placeholder="Aiwibi water wipes" />
            </div>
            <div className={s.field}>
              <label htmlFor="country" className={s.label}>Country</label>
              <select id="country" className={s.select} value={country} onChange={(e) => setCountry(e.target.value)} disabled={admin.countries.length < 2}>
                {admin.countries.map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}
              </select>
              <p className={s.hint}>Paid in {currency}</p>
            </div>
            <div className={s.field}>
              <label htmlFor="brand" className={s.label}>Brand</label>
              <select id="brand" className={s.select} value={brand} onChange={(e) => setBrand(e.target.value)} disabled={admin.brands.length < 2}>
                {admin.brands.map((b) => <option key={b} value={b}>{b === 'unclebills' ? 'Uncle Bills' : titleCase(b)}</option>)}
              </select>
            </div>
          </div>
          <div className={s.grid2}>
            <div className={s.field}>
              <span className={s.label}>Video length</span>
              <div className={s.segment}>
                {(['short', 'long'] as const).map((t) => (
                  <button key={t} type="button" className={`${s.segBtn} ${tier === t ? s.segOn : ''}`} aria-pressed={tier === t} onClick={() => chooseTier(t)}>{TIERS[t].label}</button>
                ))}
              </div>
            </div>
            <div className={s.field}>
              <span className={s.label}>Where to post</span>
              <div className={s.segment}>
                {(['instagram', 'tiktok', 'both'] as const).map((p) => (
                  <button key={p} type="button" className={`${s.segBtn} ${platform === p ? s.segOn : ''}`} aria-pressed={platform === p} onClick={() => setPlatform(p)}>
                    {p === 'both' ? 'Both' : p === 'tiktok' ? 'TikTok' : 'Instagram'}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </Card>

        <Card className={s.section}>
          <h2 className={s.sectionTitle}>Product photo</h2>
          <p className={s.sectionSub}>Shown at the top of the brief. Pick one of the Lumio photos or paste a link.</p>
          <div className={s.photos}>
            {PHOTOS.map((url, i) => (
              <button key={url} type="button" className={`${s.photo} ${image === url ? s.photoOn : ''}`} onClick={() => setImage(image === url ? '' : url)}
                aria-pressed={image === url} aria-label={`Photo ${i + 1}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt="" loading="lazy" />
              </button>
            ))}
          </div>
          <div className={s.field}>
            <label htmlFor="image" className={s.label}>Or photo link <span className={s.optional}>(optional)</span></label>
            <input id="image" className={`${s.input} ${show('image') ? s.bad : ''}`} value={image} onChange={(e) => setImage(e.target.value.trim())} placeholder="https://…" />
            {show('image') && <p className={s.error}>{show('image')}</p>}
          </div>
        </Card>

        <Card className={s.section}>
          <h2 className={s.sectionTitle}>The brief</h2>
          <div className={s.field}>
            <label htmlFor="brief" className={s.label}>What should the video show?</label>
            <textarea id="brief" className={`${s.textarea} ${show('brief') ? s.bad : ''}`} value={brief} onChange={(e) => setBrief(e.target.value)}
              placeholder="Show a quick, gentle wipe-time moment with your baby…" />
            {show('brief') && <p className={s.error}>{show('brief')}</p>}
          </div>
          <div className={s.grid2}>
            <div className={s.field}>
              <label htmlFor="dos" className={s.label}>Do&apos;s <span className={s.optional}>(one per line)</span></label>
              <textarea id="dos" className={s.textarea} value={dos} onChange={(e) => setDos(e.target.value)} placeholder={'Show the pack in the first 3 seconds\nFilm in natural light'} />
            </div>
            <div className={s.field}>
              <label htmlFor="donts" className={s.label}>Don&apos;ts <span className={s.optional}>(one per line)</span></label>
              <textarea id="donts" className={s.textarea} value={donts} onChange={(e) => setDonts(e.target.value)} placeholder={'No other wipe brands\nNo copyrighted music'} />
            </div>
          </div>
          <div className={s.grid2}>
            <div className={s.field}>
              <label htmlFor="hashtag" className={s.label}>Hashtag</label>
              <input id="hashtag" className={`${s.input} ${show('hashtag') ? s.bad : ''}`} value={hashtag}
                onChange={(e) => setHashtag(e.target.value.startsWith('#') ? e.target.value : `#${e.target.value}`)} />
              {show('hashtag') ? <p className={s.error}>{show('hashtag')}</p> : <p className={s.hint}>We use it to find her post.</p>}
            </div>
            <div className={s.field}>
              <label htmlFor="deadline" className={s.label}>Post by <span className={s.optional}>(optional)</span></label>
              <input id="deadline" type="date" min={today()} className={`${s.input} ${show('deadline') ? s.bad : ''}`} value={deadline} onChange={(e) => setDeadline(e.target.value)} />
              {show('deadline') && <p className={s.error}>{show('deadline')}</p>}
            </div>
          </div>
        </Card>

        <Card className={s.section}>
          <h2 className={s.sectionTitle}>Pay</h2>
          <p className={s.sectionSub}>Fee is paid when she posts. Bonus is earned from points over 14 days.</p>
          <div className={s.grid2}>
            <div className={s.field}>
              <label htmlFor="fee" className={s.label}>Fee ({currency})</label>
              <input id="fee" type="number" min={0} step={1000} className={`${s.input} ${show('pay') ? s.bad : ''}`} value={fee} onChange={(e) => setFee(Math.max(0, Number(e.target.value) || 0))} />
            </div>
            <div className={s.field}>
              <label htmlFor="bonus" className={s.label}>Max bonus ({currency})</label>
              <input id="bonus" type="number" min={0} step={1000} className={`${s.input} ${show('pay') ? s.bad : ''}`} value={bonus} onChange={(e) => setBonus(Math.max(0, Number(e.target.value) || 0))} />
            </div>
          </div>
          <div className={s.cap}>
            <div className={s.capBar} aria-hidden="true">
              <span className={s.capFee} style={{ width: `${Math.min(100, (fee / CAP) * 100)}%` }} />
              <span className={s.capBonus} style={{ width: `${Math.max(0, Math.min(100 - (fee / CAP) * 100, (bonus / CAP) * 100))}%` }} />
            </div>
            <div className={s.capText}>
              <span className={total > CAP ? s.capOver : ''}>Total {money(total, currency)}</span>
              <span>Cap {money(CAP, currency)}</span>
            </div>
            {show('pay') && <p className={s.error}>{show('pay')}</p>}
          </div>
          <div className={s.pointsRow}>
            <span className={s.pointChip}>Like 1 pt</span><span className={s.pointChip}>Comment 3 pts</span>
            <span className={s.pointChip}>Save 4 pts</span><span className={s.pointChip}>Share 5 pts</span>
            <span className={s.pointChip}>1 pt = {money(50, currency)}</span>
          </div>
        </Card>

        <Card className={s.section}>
          <div className={s.momsHead}>
            <div>
              <h2 className={s.sectionTitle}>Invite Super Moms</h2>
              <p className={s.sectionSub}>{titleCase(country)} · {brand === 'unclebills' ? 'Uncle Bills' : titleCase(brand)} · {selected.length} selected</p>
            </div>
            {eligible.length > 0 && (
              <button type="button" className={s.linkBtn}
                onClick={() => setPicked(selected.length === eligible.length ? new Set() : new Set(eligible.map((m) => m.user_id)))}>
                {selected.length === eligible.length ? 'Clear all' : 'Select all'}
              </button>
            )}
          </div>
          {momsError && <p className={s.error}>Couldn&apos;t load Super Moms: {momsError}</p>}
          {moms && eligible.length > 5 && (
            <input className={`${s.input} ${s.search}`} placeholder="Search by name" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search Super Moms" />
          )}
          {moms === null && !momsError && <p className={s.empty}>Loading…</p>}
          {moms && eligible.length === 0 && <p className={s.empty}>No Super Moms in {titleCase(country)} yet. Upgrade creators on the Members page first.</p>}
          <div className={s.moms}>
            {shown.map((m) => (
              <label key={m.user_id} className={s.mom}>
                <input type="checkbox" checked={picked.has(m.user_id)} onChange={() => toggle(m.user_id)} />
                <span className={s.momName}>{m.full_name ?? 'No name'}</span>
              </label>
            ))}
          </div>
        </Card>
      </div>

      <aside className={s.side}>
        <Card className={s.preview}>
          <div className={s.previewImg}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {image && isHttpUrl(image) ? <img src={image} alt="" /> : (product || 'No photo yet')}
          </div>
          <div className={s.previewBody}>
            <div className={s.previewName}>{name || 'Campaign name'}</div>
            <div className={s.previewMeta}>{TIERS[tier].label} · {hashtag.length > 1 ? hashtag : '#hashtag'}</div>
            <div className={s.previewPay}><b>{money(fee, currency)}</b> + up to {money(bonus, currency)}</div>
          </div>
        </Card>
        <div className={s.actions}>
          {formError && <p role="alert" className={s.formError}>{formError}</p>}
          <Button block onClick={() => save('live')} disabled={!!busy}>
            {busy === 'live' ? 'Publishing…' : `Publish and invite${selected.length ? ` ${selected.length}` : ''}`}
          </Button>
          <Button block variant="secondary" onClick={() => save('draft')} disabled={!!busy}>{busy === 'draft' ? 'Saving…' : 'Save as draft'}</Button>
        </div>
      </aside>
    </div>
  );
}

export default function NewCampaignPage() {
  return (
    <AdminShell section="campaigns" title="New campaign" sub="Write the brief, set the pay and invite Super Moms.">
      {(admin) => <CreateCampaign admin={admin} />}
    </AdminShell>
  );
}
