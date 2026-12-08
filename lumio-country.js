/* ═══════════════════════════════════════════════════════════════════════════
   LUMIO — COUNTRY SCOPE FOR ADMIN PAGES
   Uganda and Kenya are run separately. Every admin page shows one country:

   · Superadmin: a 🇺🇬 Uganda / 🇰🇪 Kenya / All selector in the top bar. The
     choice is shared by all admin pages (same saved setting as the dashboard's
     selector) and changing it reloads the page in that country.
   · Admin: locked to their own country (a fixed chip). If they have no
     country assigned they see nothing.

   Brands (Aiwibi Parents, Uncle Bills, …) work the same way, one level up:
   the superadmin gets a brand selector next to the country one; an admin is
   locked to their own brand. inCountry() and motherIdsIn() filter by both.

   The database rules (supabase/country_separation.sql, brand_separation.sql)
   enforce the same thing server-side; this file keeps the pages in step.

       const { initCountry, motherIdsIn, inCountry } = await import('./lumio-country.js')
       const scope = await initCountry(supabase)   // { role, country, brand, isSuper }
       // scope.country: 'all' | 'uganda' | 'kenya' | 'none'
       // scope.brand:   'all' | <brand key> | 'none'
   ═══════════════════════════════════════════════════════════════════════════ */

const STORAGE_KEY = 'aiwibi_admin_country_filter';
const BRAND_KEY = 'lumio_admin_brand_filter';
let BRANDS = [];            // [{ key, name }] — loaded by initCountry
let currentBrand = 'all';   // set by initCountry; used by inCountry / motherIdsIn
const LABELS = { all: 'All Countries', uganda: '🇺🇬 Uganda', kenya: '🇰🇪 Kenya', none: 'No country assigned' };

const STYLES = `
  .lc-chip{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:8px;
    background:var(--brand-bg,#f3ecfb);color:var(--brand-dark,#6c3fa0);
    font:600 12px 'Inter',system-ui,sans-serif;white-space:nowrap;}
  .lc-chip select{border:none;background:transparent;font:inherit;color:inherit;cursor:pointer;outline:none;}
  .lc-chip select:disabled{cursor:default;-webkit-appearance:none;appearance:none;}
`;

function readSaved(key = STORAGE_KEY) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function save(value, key = STORAGE_KEY) {
  try { localStorage.setItem(key, value); } catch {}
}

function renderChip(scope) {
  const right = document.querySelector('.topbar-right');
  if (!right || document.getElementById('lc-chip')) return;
  if (!document.getElementById('lc-styles')) {
    const style = document.createElement('style');
    style.id = 'lc-styles';
    style.textContent = STYLES;
    document.head.appendChild(style);
  }
  const chip = document.createElement('div');
  chip.className = 'lc-chip';
  chip.id = 'lc-chip';
  const options = scope.pickCountry ? [...scope.allowedCountries, 'all'] : [scope.country];
  chip.innerHTML = `<i class="ti ti-map-pin" style="font-size:13px"></i>
    <select aria-label="Country"${scope.pickCountry ? '' : ' disabled'}>
      ${options.map(c => `<option value="${c}"${c === scope.country ? ' selected' : ''}>${LABELS[c] || c}</option>`).join('')}
    </select>`;
  if (scope.pickCountry) {
    chip.querySelector('select').addEventListener('change', e => {
      save(e.target.value);
      window.location.reload();
    });
  }
  right.insertBefore(chip, right.firstChild);
}

function renderBrandChip(scope) {
  const right = document.querySelector('.topbar-right');
  if (!right || document.getElementById('lb-chip')) return;
  const chip = document.createElement('div');
  chip.className = 'lc-chip';
  chip.id = 'lb-chip';
  const options = scope.pickBrand
    ? [['all', 'All brands'], ...BRANDS.filter(b => scope.allowedBrands.includes(b.key)).map(b => [b.key, b.name])]
    : [[scope.brand, brandLabel(scope.brand)]];
  chip.innerHTML = `<i class="ti ti-building-store" style="font-size:13px"></i>
    <select aria-label="Brand"${scope.pickBrand ? '' : ' disabled'}>
      ${options.map(([v, l]) => `<option value="${v}"${v === scope.brand ? ' selected' : ''}>${l}</option>`).join('')}
    </select>`;
  if (scope.pickBrand) {
    chip.querySelector('select').addEventListener('change', e => {
      save(e.target.value, BRAND_KEY);
      window.location.reload();
    });
  }
  right.insertBefore(chip, right.firstChild);
}

/**
 * Works out which country this page shows and draws the selector/chip.
 * @returns {Promise<{ role: string|null, country: 'all'|'uganda'|'kenya'|'none', isSuper: boolean }>}
 */
export async function initCountry(supabase) {
  const { data: { session } } = await supabase.auth.getSession();
  let role = null, own = null, ownBrand = null, ownCountries = null, ownBrands = null;
  if (session) {
    const { data } = await supabase.from('profiles').select('role, country, brand, admin_countries, admin_brands').eq('id', session.user.id).maybeSingle();
    role = data?.role || null;
    own = data?.country || null;
    ownBrand = data?.brand || null;
    ownCountries = data?.admin_countries || null;
    ownBrands = data?.admin_brands || null;
  }
  const isSuper = role === 'superadmin';
  // Admins may have several (or all) countries/brands (admin_countries / admin_brands;
  // empty = their own one). With more than one they get a working selector, like the superadmin.
  const listOf = (l, single) => (l && l.length) ? l : (single ? [single] : []);
  const cList = isSuper ? ['all'] : listOf(ownCountries, own);
  const allowedCountries = cList.includes('all') ? ['uganda', 'kenya'] : cList;
  const pickCountry = isSuper || allowedCountries.length > 1;
  let country;
  if (pickCountry) {
    const saved = readSaved();
    country = saved === 'all' || allowedCountries.includes(saved) ? saved : 'all';
  } else {
    country = allowedCountries[0] || 'none';
  }

  // Brand: superadmin picks (saved, shared by all admin pages); admin is locked to their own.
  const { data: brands } = await supabase.from('brands').select('key, name').order('sort_order');
  BRANDS = brands || [];
  const bList = isSuper ? ['all'] : listOf(ownBrands, ownBrand);
  const allowedBrands = bList.includes('all') ? BRANDS.map(b => b.key) : bList;
  const pickBrand = isSuper || allowedBrands.length > 1;
  let brand;
  if (pickBrand) {
    const savedBrand = readSaved(BRAND_KEY);
    brand = savedBrand === 'all' || allowedBrands.includes(savedBrand) ? savedBrand : 'all';
  } else {
    brand = allowedBrands[0] || 'none';
  }
  currentBrand = brand;

  const scope = { role, country, brand, isSuper, pickCountry, pickBrand, allowedCountries, allowedBrands };
  renderChip(scope);
  renderBrandChip(scope);
  return scope;
}

/** Display name of a brand key, e.g. 'unclebills' → 'Uncle Bills'. */
export function brandLabel(brand) {
  if (brand === 'all') return 'All brands';
  if (brand === 'none') return 'No brand assigned';
  return BRANDS.find(b => b.key === brand)?.name || brand;
}

/** The brands list loaded by initCountry: [{ key, name }]. */
export function brandList() {
  return BRANDS;
}

/** Display name, e.g. for empty states: "No mothers in 🇰🇪 Kenya yet". */
export function countryLabel(country) {
  return LABELS[country] || country;
}

/**
 * IDs of the mothers in a country (and the selected brand) — for filtering
 * tables that only store user_id (submitted_content, reward_redemptions,
 * social_accounts). Returns null for all countries and brands (no filter),
 * [] for 'none'.
 */
export async function motherIdsIn(supabase, country) {
  if (country === 'all' && currentBrand === 'all') return null;
  if (country === 'none' || currentBrand === 'none') return [];
  let q = supabase.from('profiles').select('id').eq('role', 'mother');
  if (country !== 'all') q = q.eq('country', country);
  if (currentBrand !== 'all') q = q.eq('brand', currentBrand);
  const { data, error } = await q;
  if (error) { console.error('Failed to load mothers for country:', error); return []; }
  return (data || []).map(p => p.id);
}

/** Adds .eq('country', …) and .eq('brand', …) to a query unless showing all. */
export function inCountry(query, country) {
  if (country !== 'all') query = query.eq('country', country);
  return currentBrand === 'all' ? query : query.eq('brand', currentBrand);
}

/** Adds .in('user_id', ids) unless ids is null (all countries). */
export function forMothers(query, ids, column = 'user_id') {
  if (ids === null) return query;
  // An empty list must match nothing (not everything).
  return query.in(column, ids.length ? ids : ['00000000-0000-0000-0000-000000000000']);
}
