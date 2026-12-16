/* ═══════════════════════════════════════════════════════════════════════════
   LUMIO — SIDEBAR
   The live parts of the sidebar. Its look lives in lumio-tracker.css.

     · Profile menu: tapping the name pill shows / hides Logout.
     · Mother: a points card with her balance and tier (same sums as Rewards).
     · Admin: a red count on Rewards for redemptions not yet delivered.
     · Brand: the person's brand logo and name (see applyBrand).

   Each page passes in the Supabase client it already has, so no keys live here:

       import('./lumio-sidebar.js').then(m => m.initSidebar(supabase))
   ═══════════════════════════════════════════════════════════════════════════ */

const POINTS_PER_LINK = 100;
const DEFAULT_TIERS = [
  { name: 'Bronze', min: 1000 },
  { name: 'Silver', min: 2500 },
  { name: 'Gold',   min: 5000 }
];

// Same rule as the Rewards page, so the card always matches it.
function normalizeUrl(u) {
  if (!u) return '';
  return u.split('?')[0].replace(/\/$/, '').toLowerCase();
}

function setupProfileMenu() {
  const bottom = document.querySelector('.sidebar .sidebar-bottom');
  const pill = bottom && bottom.querySelector('.user-pill');
  if (!pill || pill.querySelector('.sb-chev')) return;
  const chev = document.createElement('i');
  chev.className = 'ti ti-chevron-up sb-chev';
  pill.appendChild(chev);
  pill.addEventListener('click', () => bottom.classList.toggle('menu-open'));
}

async function loadMotherPoints(supabase, userId) {
  const [content, redemptions, tiers] = await Promise.all([
    supabase.from('submitted_content').select('video_url').eq('user_id', userId),
    supabase.from('reward_redemptions').select('points_cost').eq('user_id', userId).neq('status', 'Cancelled'),
    supabase.from('tiers').select('name, min_points').order('sort_order', { ascending: true })
  ]);
  if (content.error || redemptions.error) return;

  const links = new Set((content.data || []).map(r => normalizeUrl(r.video_url))).size;
  const spent = (redemptions.data || []).reduce((s, r) => s + (r.points_cost || 0), 0);
  const points = links * POINTS_PER_LINK - spent;

  const list = (tiers.data && tiers.data.length)
    ? tiers.data.map(t => ({ name: t.name, min: t.min_points }))
    : DEFAULT_TIERS;
  let tier = null;
  for (const t of list) if (points >= t.min) tier = t;

  const bottom = document.querySelector('.sidebar .sidebar-bottom');
  if (!bottom) return;
  let card = bottom.querySelector('.sb-points');
  if (!card) {
    card = document.createElement('a');
    card.className = 'sb-points';
    card.href = 'motherreward.html';
    bottom.insertBefore(card, bottom.firstChild);
  }
  card.innerHTML =
    '<div class="sb-points-label">Your points</div>' +
    '<div class="sb-points-value"><i class="ti ti-star"></i>' + points.toLocaleString() + ' pts' +
    (tier ? '<span class="sb-points-tier">' + tier.name + '</span>' : '') + '</div>';

  // The old level badge in the name pill is replaced by the card.
  bottom.querySelectorAll('.user-level').forEach(el => { el.style.display = 'none'; });
}

async function loadAdminPending(supabase) {
  const { data, error } = await supabase
    .from('reward_redemptions')
    .select('status')
    .neq('status', 'Cancelled');
  if (error) return;
  const pending = (data || []).filter(r => r.status !== 'Delivered').length;
  const link = document.querySelector('.sidebar a.nav-item[href="adminreward.html"]');
  if (!link) return;
  let badge = link.querySelector('.badge');
  if (!pending) { if (badge) badge.remove(); return; }
  if (!badge) {
    badge = document.createElement('span');
    badge.className = 'badge';
    link.appendChild(badge);
  }
  badge.textContent = pending;
  badge.title = pending + ' redemption' + (pending === 1 ? '' : 's') + ' waiting for delivery';
}

// The person's brand: its logo in the sidebar and its name wherever a page
// marks it with data-brand-name. Pages that write the name later read
// window.lumioBrandName.
export async function applyBrand(supabase, brandKey) {
  if (!brandKey) return;
  const { data: brand } = await supabase
    .from('brands')
    .select('name, logo_url')
    .eq('key', brandKey)
    .maybeSingle();
  if (!brand) return;
  window.lumioBrandName = brand.name;
  document.querySelectorAll('[data-brand-name]').forEach(el => { el.textContent = brand.name; });
  if (brand.logo_url) {
    document.querySelectorAll('.sidebar .sidebar-logo-img').forEach(img => {
      img.src = brand.logo_url;
      img.alt = brand.name;
    });
  }
}

// Phones show a short greeting ("Hi, Denis 👋") so the pickers fit beside it.
// Pages write "Welcome back, <name>! 👋" whenever their profile loads, so we
// watch for it and keep a short version alongside; CSS picks which to show.
function setupShortGreeting() {
  const el = document.querySelector('.topbar-greeting');
  if (!el) return;
  const sync = () => {
    const m = el.textContent.trim().match(/^Welcome back,\s*(.+?)!?\s*👋?$/);
    if (m) el.dataset.short = `Hi, ${m[1]} 👋`;
    else delete el.dataset.short;
  };
  sync();
  new MutationObserver(sync).observe(el, { childList: true, characterData: true, subtree: true });
}

// Super Moms: the "Campaigns — coming soon" menu slots (sidebar and phone bar)
// become a live "Super Moms" link — always for admins, and for creators once
// they are a Super Mom; everyone else keeps "coming soon". Each slot is swapped
// for a fresh copy, so the page's "coming soon" click handler no longer applies.
async function enableSuperMoms(supabase, role, userId) {
  let href = null;
  if (role === 'admin' || role === 'superadmin') href = '/sm/admin/campaigns/';
  else if (role === 'mother') {
    const { data } = await supabase.from('sm_members').select('level').eq('user_id', userId).maybeSingle();
    if (data && data.level === 'super_mom') href = '/sm/';
  }
  if (!href) return;
  document.querySelectorAll('a[data-coming-soon="Campaigns"]').forEach(old => {
    const a = old.cloneNode(false);
    a.removeAttribute('data-coming-soon');
    a.classList.remove('nav-item-soon');
    a.href = href;
    a.innerHTML = '<i class="ti ti-star"></i> Super Moms';
    old.replaceWith(a);
  });
}

// Re-count the sidebar points (used after the hashtag check finds a video).
export async function refreshMotherPoints(supabase) {
  const { data: { session } } = await supabase.auth.getSession();
  if (session) await loadMotherPoints(supabase, session.user.id);
}

export async function initSidebar(supabase) {
  setupProfileMenu();
  setupShortGreeting();

  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return;
  const { data: profile } = await supabase
    .from('profiles')
    .select('role, brand')
    .eq('id', session.user.id)
    .maybeSingle();
  const role = profile && profile.role;

  try {
    // The superadmin sees the logo of the brand they've selected on the admin
    // pages (their own brand when "All brands" is selected).
    let brandKey = profile && profile.brand;
    if (role === 'superadmin') {
      let picked = null;
      try { picked = localStorage.getItem('lumio_admin_brand_filter'); } catch {}
      if (picked && picked !== 'all') brandKey = picked;
    }
    await applyBrand(supabase, brandKey);
    if (role === 'mother') await loadMotherPoints(supabase, session.user.id);
    else if (role === 'admin' || role === 'superadmin') await loadAdminPending(supabase);
    await enableSuperMoms(supabase, role, session.user.id);
  } catch (e) {
    console.error('Sidebar:', e);
  }
}
