/* ═══════════════════════════════════════════════════════════════════════════
   Lumio — hashtag submissions card (creator Dashboard + Content pages)

   Shows her brand's hashtag (brands.hashtag) with a Copy button and
   "Check my videos now" (scan-my-videos function). Videos with the hashtag
   are also picked up nightly without pressing anything.

   Hidden until the brand's "Show to creators" switch (brands.hashtag_visible)
   is on — except in a browser opened once with ?hashtagpreview=1, for testing
   before launch.

       import('./lumio-hashtag.js').then(m => m.renderHashtagCard(supabase, el, { onFound }))
   ═══════════════════════════════════════════════════════════════════════════ */

const PREVIEW_KEY = 'lumio_hashtag_preview';

const STYLES = `
  .lh-card{display:flex;align-items:center;gap:14px;flex-wrap:wrap;background:#fff;border:1px solid #e6e8ec;
    border-radius:14px;padding:14px 18px;margin-bottom:18px;font:400 13px 'Inter',system-ui,sans-serif;color:#344054;}
  .lh-icon{width:38px;height:38px;border-radius:10px;background:#121720;color:#fff;display:flex;align-items:center;
    justify-content:center;font-size:20px;flex-shrink:0;}
  .lh-text{flex:1;min-width:220px;line-height:1.45;}
  .lh-tag{font-weight:700;color:#121720;}
  .lh-actions{display:flex;gap:8px;flex-wrap:wrap;}
  .lh-btn{border:1px solid #d0d5dd;background:#fff;color:#121720;border-radius:8px;padding:8px 13px;
    font:600 12.5px 'Inter',system-ui,sans-serif;cursor:pointer;white-space:nowrap;}
  .lh-btn.dark{background:#121720;border-color:#121720;color:#fff;}
  .lh-btn:disabled{opacity:.6;cursor:default;}
  .lh-msg{flex-basis:100%;font-size:12.5px;color:#475467;}
  .lh-msg:empty{display:none;}
`;

function injectStyles() {
  if (document.getElementById('lh-styles')) return;
  const s = document.createElement('style');
  s.id = 'lh-styles';
  s.textContent = STYLES;
  document.head.appendChild(s);
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function timeOf(iso) {
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

function previewOn() {
  try {
    if (new URLSearchParams(location.search).get('hashtagpreview') === '1') localStorage.setItem(PREVIEW_KEY, '1');
    return localStorage.getItem(PREVIEW_KEY) === '1';
  } catch { return false; }
}

/** Draws the card into `el`; returns true if it is shown, false if hidden. */
export async function renderHashtagCard(supabase, el, { onFound } = {}) {
  if (!el) return false;
  const preview = previewOn();
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return false;
  const { data: prof } = await supabase.from('profiles').select('brand').eq('id', session.user.id).maybeSingle();
  if (!prof?.brand) return false;
  const { data: brand } = await supabase.from('brands').select('hashtag, hashtag_visible').eq('key', prof.brand).maybeSingle();
  if (!brand?.hashtag || !(brand.hashtag_visible || preview)) return false;

  injectStyles();
  const tag = '#' + brand.hashtag;
  el.innerHTML = `
    <div class="lh-card">
      <div class="lh-icon"><i class="ti ti-hash"></i></div>
      <div class="lh-text">Add <span class="lh-tag">${escapeHtml(tag)}</span> to your TikTok or Instagram caption and Lumio adds your video automatically: <b>+100 points</b>, no link needed.</div>
      <div class="lh-actions">
        <button type="button" class="lh-btn" data-lh="copy"><i class="ti ti-copy"></i> Copy</button>
        <button type="button" class="lh-btn dark" data-lh="scan"><i class="ti ti-refresh"></i> Check my videos now</button>
      </div>
      <div class="lh-msg" aria-live="polite"></div>
    </div>`;
  const msg = el.querySelector('.lh-msg');

  el.querySelector('[data-lh="copy"]').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(tag); msg.textContent = `${tag} copied, paste it into your caption.`; }
    catch { msg.textContent = `Copy this into your caption: ${tag}`; }
  });

  const scanBtn = el.querySelector('[data-lh="scan"]');
  scanBtn.addEventListener('click', async () => {
    scanBtn.disabled = true;
    msg.textContent = 'Checking your videos…';
    try {
      const { data, error } = await supabase.functions.invoke('scan-my-videos', { method: 'POST' });
      if (error) throw error;
      if (data?.error) msg.textContent = data.error;
      else if (data?.limited) msg.textContent = `Checked at ${timeOf(data.checkedAt)}, try again after ${timeOf(data.nextAt)}.`;
      else if (data?.message) msg.textContent = data.message;
      else if (data?.found > 0) {
        msg.textContent = `Found ${data.found} new video${data.found > 1 ? 's' : ''} with ${tag}: +${data.found * 100} points 🎉`;
        if (onFound) onFound(data.found);
      } else {
        msg.textContent = `No new videos with ${tag} yet. Posted one just now? It can take a few minutes to show on TikTok/Instagram; we also check every night.`;
      }
    } catch (e) {
      console.error('scan-my-videos failed:', e);
      msg.textContent = 'Something went wrong. Please try again in a moment.';
    } finally {
      scanBtn.disabled = false;
    }
  });
  return true;
}
