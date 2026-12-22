'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { onAskLumioUse, setAskLumioContext } from '@/lib/askLumio';
import { AdminShell } from '@/components/admin/AdminShell';
import { Button, Card } from '@/components/ui';
import { getSupabase } from '@/lib/supabase';
import { titleCase, type AdminProfile } from '@/lib/useAdmin';
import { isHttpUrl, money } from '@/lib/types';
import s from './page.module.css';

const SITE = 'https://lumio.ug';
const PHOTOS = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `${SITE}/image${n}.jpg`);
/**
 * Pay per country. Kenya is converted from the Uganda amounts at about 0.030 KES per UGX
 * (21 Dec 2026), rounded: UGX 40,000 → KES 1,200, UGX 50 a point → KES 1.5.
 */
const PAY = {
  UGX: { cap: 150000, point: 50, step: 1000, short: { fee: 25000, bonus: 125000 }, long: { fee: 40000, bonus: 110000 } },
  KES: { cap: 4500, point: 1.5, step: 50, short: { fee: 750, bonus: 3800 }, long: { fee: 1200, bonus: 3300 } },
};
const currencyOf = (country: string) => (country === 'kenya' ? 'KES' : 'UGX');
const TIERS = {
  short: { label: '15–30 sec', fee: 25000, bonus: 125000 },
  long: { label: '45–90 sec', fee: 40000, bonus: 110000 },
};

interface SuperMomRow { user_id: string; full_name: string | null; country: string | null; brand: string | null }

const lines = (v: string) => v.split('\n').map((l) => l.trim()).filter(Boolean);
const MAX_PHOTO = 5 * 1024 * 1024;
/** Moms in these states have said yes, so a change to the campaign is sent to them. */
const SAID_YES = ['accepted', 'draft_sent', 'changes_requested', 'approved', 'posted', 'bonus_locked'];
const today = () => new Date().toISOString().slice(0, 10);

function CreateCampaign({ admin, editId }: { admin: AdminProfile; editId: string | null }) {
  const [name, setName] = useState('');
  const [product, setProduct] = useState('');
  const [country, setCountry] = useState(admin.countries[0] ?? 'uganda');
  const [brand, setBrand] = useState(admin.brands[0] ?? 'aiwibi');
  const [platform, setPlatform] = useState<'instagram' | 'tiktok' | 'both'>('instagram');
  const [tier, setTier] = useState<'short' | 'long'>('short');
  const [fee, setFee] = useState(() => PAY[currencyOf(admin.countries[0] ?? 'uganda')].short.fee);
  const [bonus, setBonus] = useState(() => PAY[currencyOf(admin.countries[0] ?? 'uganda')].short.bonus);
  const [image, setImage] = useState<string>('');
  const [brief, setBrief] = useState('');
  const [dos, setDos] = useState('');
  const [donts, setDonts] = useState('');
  const [hashtag, setHashtag] = useState('#');

  // Ask Lumio (the floating chat) sees what's typed so far, and its "Use this"
  // buttons fill the Brief / Do's / Don'ts boxes.
  useEffect(() => {
    setAskLumioContext({ page: 'campaign_form', campaign: { name, product, brief, dos, donts, country, brand, platform } });
  }, [name, product, brief, dos, donts, country, brand, platform]);
  useEffect(() => onAskLumioUse((field, text) => {
    const clean = field === 'brief' ? text : text.split('\n').map((l) => l.replace(/^\s*[-•*]\s*/, '').trim()).filter(Boolean).join('\n');
    if (field === 'brief') setBrief(clean); else if (field === 'dos') setDos(clean); else setDonts(clean);
    document.getElementById(field)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }), []);
  const [deadline, setDeadline] = useState('');

  const [moms, setMoms] = useState<SuperMomRow[] | null>(null);
  const [momsError, setMomsError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');

  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState<'draft' | 'live' | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ status: 'draft' | 'live'; invited: number; notified?: number } | null>(null);

  // Edit mode (?id=): the campaign's current details, and the moms already invited to it.
  const [loaded, setLoaded] = useState(!editId);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [current, setCurrent] = useState<{ status: 'draft' | 'live' | 'ended'; deadline: string; saidYes: number } | null>(null);
  const [invited, setInvited] = useState<Set<string>>(new Set());
  // Country and brand can't change once moms are invited: they'd fall outside the campaign and their pay currency would switch.
  const placeLocked = !!editId && invited.size > 0;

  // Photo: upload one, and catch links that aren't a picture.
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [badImage, setBadImage] = useState<string | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);

  const currency = currencyOf(country);
  const pay = PAY[currency];

  useEffect(() => {
    if (!editId) return;
    let cancelled = false;
    (async () => {
      type Loaded = {
        name: string; product: string | null; brief: string | null; dos: string[] | null; donts: string[] | null; image_url: string | null;
        hashtag: string; platform: 'instagram' | 'tiktok' | 'both' | null; tier: 'short' | 'long'; fee: number; max_bonus: number;
        post_deadline: string | null; country: string | null; brand: string | null; status: 'draft' | 'live' | 'ended';
        invitations: { user_id: string; status: string }[];
      };
      let c: Loaded | null = null;
      if ((process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SM_PREVIEW === '1') && admin.demo) {
        const [{ DEMO_ROWS }, { DEMO_MOMS }] = await Promise.all([import('@/demo/campaigns'), import('@/demo/campaignNew')]);
        const row = DEMO_ROWS.find((r) => r.id === editId);
        if (row) {
          const idOf = (n: string) => DEMO_MOMS.find((m) => m.full_name === n)?.user_id ?? n;
          c = { ...row, brief: 'Show a quick, gentle moment with your baby. Film at home in natural light and talk in your own words.',
            dos: ['Show the pack clearly in the first 3 seconds', 'Film in natural light'], donts: ['No other brands in the video'],
            platform: 'instagram', brand: 'aiwibi', tier: row.tier as 'short' | 'long', status: row.status as Loaded['status'],
            invitations: row.invitations.map((i) => ({ user_id: idOf(i.creator.full_name), status: i.status })) };
        }
      } else {
        const { data, error } = await getSupabase().from('sm_campaigns')
          .select('name, product, brief, dos, donts, image_url, hashtag, platform, tier, fee, max_bonus, post_deadline, country, brand, status, invitations:sm_invitations(user_id, status)')
          .eq('id', editId).maybeSingle();
        if (error) { if (!cancelled) setLoadError(error.message); return; }
        c = data as unknown as Loaded | null;
      }
      if (cancelled) return;
      if (!c) { setLoadError('This campaign wasn\u2019t found, or you can\u2019t manage it.'); return; }
      setName(c.name); setProduct(c.product ?? ''); setBrief(c.brief ?? ''); setDos((c.dos ?? []).join('\n')); setDonts((c.donts ?? []).join('\n'));
      setImage(c.image_url ?? ''); setHashtag(c.hashtag); setPlatform(c.platform ?? 'instagram'); setTier(c.tier); setFee(c.fee); setBonus(c.max_bonus);
      setDeadline(c.post_deadline ?? ''); if (c.country) setCountry(c.country); if (c.brand) setBrand(c.brand);
      setInvited(new Set(c.invitations.map((i) => i.user_id)));
      setCurrent({ status: c.status, deadline: c.post_deadline ?? '', saidYes: c.invitations.filter((i) => SAID_YES.includes(i.status)).length });
      setLoaded(true);
    })();
    return () => { cancelled = true; };
  }, [editId, admin.demo]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if ((process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SM_PREVIEW === '1') && admin.demo) { setMoms((await import('@/demo/campaignNew')).DEMO_MOMS); return; }
      const { data, error } = await getSupabase()
        .from('sm_members')
        .select('user_id, profile:profiles!sm_members_user_id_fkey(full_name, country, brand)')
        .eq('level', 'super_mom')
        .eq('is_test', false); // the test account is invited to every campaign automatically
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
  // In edit mode these are the NEW invitations only; moms already invited stay as they are.
  const selected = eligible.filter((m) => picked.has(m.user_id) && !invited.has(m.user_id)).map((m) => m.user_id);

  const chooseTier = (t: 'short' | 'long') => { setTier(t); setFee(pay[t].fee); setBonus(pay[t].bonus); };
  // A new country means a new currency: fill in that country's amounts.
  const chooseCountry = (c: string) => { setCountry(c); setFee(PAY[currencyOf(c)][tier].fee); setBonus(PAY[currencyOf(c)][tier].bonus); };
  const toggle = (id: string) => setPicked((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const total = fee + bonus;
  const errors = {
    name: name.trim().length < 3 ? 'Give the campaign a name' : null,
    hashtag: !/^#[A-Za-z0-9_]{3,}$/.test(hashtag.trim()) ? 'Start with # and use letters, numbers or _ only (no spaces)' : null,
    // An existing campaign whose deadline has already passed can still be saved if the deadline isn't changed.
    deadline: deadline && deadline < today() && deadline !== current?.deadline ? 'The deadline is in the past' : null,
    pay: total > pay.cap ? `Fee + bonus is ${money(total, currency)}, over the ${money(pay.cap, currency)} cap` : fee < 0 || bonus < 0 ? 'Amounts can’t be negative' : null,
    image: image && !isHttpUrl(image) && !image.startsWith('blob:') ? 'Pick a photo or paste a full https:// link'
      : image && image === badImage ? 'This link isn\u2019t a picture (it may be a shop page). Upload a photo or pick one above.' : null,
  };
  const liveErrors = { ...errors, brief: brief.trim().length < 20 ? 'Write the brief (at least a sentence or two)' : null };
  const show = (key: keyof typeof liveErrors) => (tried ? liveErrors[key] : null);

  const uploadPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setPhotoError(null);
    if (!f.type.startsWith('image/')) { setPhotoError('Please choose a photo.'); return; }
    if (f.size > MAX_PHOTO) { setPhotoError('This photo is bigger than 5 MB. Please choose a smaller one.'); return; }
    if (admin.demo) { setImage(URL.createObjectURL(f)); setBadImage(null); return; } // sample mode: shown locally, not uploaded
    setUploading(true);
    try {
      const sb = getSupabase();
      const ext = (f.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'jpg';
      const path = `super-moms/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error } = await sb.storage.from('campaign-banners').upload(path, f, { contentType: f.type, upsert: false });
      if (error) throw error;
      setImage(sb.storage.from('campaign-banners').getPublicUrl(path).data.publicUrl);
      setBadImage(null);
    } catch (err) {
      setPhotoError(err instanceof Error ? `Upload failed: ${err.message}` : 'Upload failed. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  const saveChanges = async () => {
    setTried(true);
    setFormError(null);
    const check = current?.status === 'draft' ? errors : liveErrors;
    if (Object.values(check).some(Boolean)) { setFormError('Fix the fields marked in red.'); return; }
    setBusy('live');
    try {
      let notified = 0;
      if (!admin.demo) {
        const sb = getSupabase();
        const { error } = await sb.from('sm_campaigns').update({
          name: name.trim(), product: product.trim() || null, brief: brief.trim() || null,
          dos: lines(dos), donts: lines(donts), image_url: image || null, hashtag: hashtag.trim(),
          platform, tier, fee, max_bonus: bonus, currency, post_deadline: deadline || null,
          total_cap: pay.cap, point_value: pay.point,
          ...(placeLocked ? {} : { country, brand }),
        }).eq('id', editId);
        if (error) throw error;
        if (selected.length > 0) {
          const { error: invError } = await sb.from('sm_invitations')
            .insert(selected.map((user_id) => ({ campaign_id: editId, user_id })));
          if (invError) throw new Error(`Changes saved, but the new invitations failed: ${invError.message}`);
        }
        if (current?.status === 'live' && current.saidYes > 0) {
          const { data, error: nError } = await sb.rpc('sm_campaign_updated', { p_campaign: editId });
          if (nError) throw new Error(`Changes saved, but the moms couldn\u2019t be notified: ${nError.message}`);
          notified = (data as number) ?? 0;
        }
      } else if (current?.status === 'live') {
        notified = current.saidYes;
      }
      setSaved({ status: current?.status === 'draft' ? 'draft' : 'live', invited: selected.length, notified });
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Could not save. Please try again.');
    } finally {
      setBusy(null);
    }
  };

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
          total_cap: pay.cap, point_value: pay.point,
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

  if (loadError) return <Card className={s.done}><h2 className={s.doneTitle}>Can&apos;t edit this campaign</h2><p className={s.doneText}>{loadError}</p></Card>;
  if (!loaded) return <Card className={s.done}><p className={s.doneText}>Loading the campaign…</p></Card>;

  if (saved && editId) {
    return (
      <Card className={s.done}>
        <h2 className={s.doneTitle}>Changes saved</h2>
        <p className={s.doneText}>
          {saved.notified ? `${saved.notified} mom${saved.notified === 1 ? ' who has' : 's who have'} said yes ${saved.notified === 1 ? 'was' : 'were'} told the campaign changed.` : 'No moms needed a notification.'}
          {saved.invited ? ` ${saved.invited} more mom${saved.invited === 1 ? '' : 's'} invited.` : ''}
        </p>
        <div className={s.doneActions}>
          <Link href={`/admin/campaigns/${admin.demo ? '?demo=1' : ''}`}><Button>All campaigns</Button></Link>
        </div>
      </Card>
    );
  }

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
              <select id="country" className={s.select} value={country} onChange={(e) => chooseCountry(e.target.value)} disabled={admin.countries.length < 2 || placeLocked}>
                {admin.countries.map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}
              </select>
              <p className={s.hint}>Paid in {currency}{placeLocked ? '. Country and brand can\u2019t change once moms are invited.' : ''}</p>
            </div>
            <div className={s.field}>
              <label htmlFor="brand" className={s.label}>Brand</label>
              <select id="brand" className={s.select} value={brand} onChange={(e) => setBrand(e.target.value)} disabled={admin.brands.length < 2 || placeLocked}>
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
          <p className={s.sectionSub}>Shown at the top of the brief. Upload your own, pick one of the Lumio photos, or paste a link to a picture.</p>
          <div className={s.uploadRow}>
            <input ref={photoInput} type="file" accept="image/*" hidden onChange={uploadPhoto} />
            <Button variant="secondary" onClick={() => photoInput.current?.click()} disabled={uploading}>{uploading ? 'Uploading…' : 'Upload photo'}</Button>
            <span className={s.hint}>JPG or PNG, up to 5 MB</span>
          </div>
          {photoError && <p className={s.error}>{photoError}</p>}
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
            {(show('image') || (image && image === badImage)) && <p className={s.error}>{errors.image}</p>}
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
              <input id="fee" type="number" min={0} step={pay.step} className={`${s.input} ${show('pay') ? s.bad : ''}`} value={fee} onChange={(e) => setFee(Math.max(0, Number(e.target.value) || 0))} />
            </div>
            <div className={s.field}>
              <label htmlFor="bonus" className={s.label}>Max bonus ({currency})</label>
              <input id="bonus" type="number" min={0} step={pay.step} className={`${s.input} ${show('pay') ? s.bad : ''}`} value={bonus} onChange={(e) => setBonus(Math.max(0, Number(e.target.value) || 0))} />
            </div>
          </div>
          <div className={s.cap}>
            <div className={s.capBar} aria-hidden="true">
              <span className={s.capFee} style={{ width: `${Math.min(100, (fee / pay.cap) * 100)}%` }} />
              <span className={s.capBonus} style={{ width: `${Math.max(0, Math.min(100 - (fee / pay.cap) * 100, (bonus / pay.cap) * 100))}%` }} />
            </div>
            <div className={s.capText}>
              <span className={total > pay.cap ? s.capOver : ''}>Total {money(total, currency)}</span>
              <span>Cap {money(pay.cap, currency)}</span>
            </div>
            {show('pay') && <p className={s.error}>{show('pay')}</p>}
          </div>
          <div className={s.pointsRow}>
            <span className={s.pointChip}>Like 1 pt</span><span className={s.pointChip}>Comment 3 pts</span>
            <span className={s.pointChip}>Save 4 pts</span><span className={s.pointChip}>Share 5 pts</span>
            <span className={s.pointChip}>1 pt = {money(pay.point, currency)}</span>
          </div>
        </Card>

        <Card className={s.section}>
          <div className={s.momsHead}>
            <div>
              <h2 className={s.sectionTitle}>Invite Super Moms</h2>
              <p className={s.sectionSub}>{titleCase(country)} · {brand === 'unclebills' ? 'Uncle Bills' : titleCase(brand)} · {editId ? `${invited.size} invited${selected.length ? `, ${selected.length} more selected` : ''}` : `${selected.length} selected`}</p>
            </div>
            {eligible.length > 0 && (
              <button type="button" className={s.linkBtn}
                onClick={() => setPicked(selected.length === eligible.length - eligible.filter((m) => invited.has(m.user_id)).length ? new Set() : new Set(eligible.map((m) => m.user_id)))}>
                {selected.length > 0 && selected.length === eligible.length - eligible.filter((m) => invited.has(m.user_id)).length ? 'Clear all' : 'Select all'}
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
                <input type="checkbox" checked={invited.has(m.user_id) || picked.has(m.user_id)} disabled={invited.has(m.user_id)} onChange={() => toggle(m.user_id)} />
                <span className={s.momName}>{m.full_name ?? 'No name'}</span>
                {invited.has(m.user_id) && <span className={s.hint}>Invited</span>}
              </label>
            ))}
          </div>
        </Card>
      </div>

      <aside className={s.side}>
        <Card className={s.preview}>
          <div className={s.previewImg}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {image && (isHttpUrl(image) || image.startsWith('blob:')) && image !== badImage ? <img key={image} src={image} alt="" onError={() => setBadImage(image)} /> : (product || 'No photo yet')}
          </div>
          <div className={s.previewBody}>
            <div className={s.previewName}>{name || 'Campaign name'}</div>
            <div className={s.previewMeta}>{TIERS[tier].label} · {hashtag.length > 1 ? hashtag : '#hashtag'}</div>
            <div className={s.previewPay}><b>{money(fee, currency)}</b> + up to {money(bonus, currency)}</div>
          </div>
        </Card>
        <div className={s.actions}>
          {formError && <p role="alert" className={s.formError}>{formError}</p>}
          {editId ? (
            <>
              <Button block onClick={saveChanges} disabled={!!busy || uploading}>
                {busy ? 'Saving…' : selected.length ? `Save changes and invite ${selected.length}` : 'Save changes'}
              </Button>
              {current?.status === 'live' && current.saidYes > 0 && (
                <p className={s.hint}>The {current.saidYes} mom{current.saidYes === 1 ? ' who has' : 's who have'} said yes will get a notification to check the brief again.</p>
              )}
              <Link href={`/admin/campaigns/${admin.demo ? '?demo=1' : ''}`}><Button block variant="secondary" disabled={!!busy}>Cancel</Button></Link>
            </>
          ) : (<>
          <Button block onClick={() => save('live')} disabled={!!busy}>
            {busy === 'live' ? 'Publishing…' : `Publish and invite${selected.length ? ` ${selected.length}` : ''}`}
          </Button>
          <Button block variant="secondary" onClick={() => save('draft')} disabled={!!busy}>{busy === 'draft' ? 'Saving…' : 'Save as draft'}</Button>
          </>)}
        </div>
      </aside>
    </div>
  );
}

function CampaignForm() {
  const editId = useSearchParams().get('id');
  return (
    <AdminShell section="campaigns" title={editId ? 'Edit campaign' : 'New campaign'}
      sub={editId ? 'Change the brief, pay or photo, or invite more Super Moms.' : 'Write the brief, set the pay and invite Super Moms.'}>
      {(admin) => <CreateCampaign admin={admin} editId={editId} />}
    </AdminShell>
  );
}

export default function NewCampaignPage() {
  return (
    <Suspense fallback={null}>
      <CampaignForm />
    </Suspense>
  );
}
