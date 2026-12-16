// supabase/functions/resolve-short-urls/index.ts
//
// Expands short links (vt.tiktok.com / vm.tiktok.com and similar) into their
// canonical post URL. The browser cannot do this: fetching tiktok.com from
// lumio.ug is a cross-origin request and CORS blocks the redirect. A server
// has no such restriction.
//
// Rules shared with postpeer-get-analytics and postpeer-get-all-analytics:
//   • A link only counts as resolved if it lands on a real post URL
//     (/video/<id>, /photo/<id>, /p/<id>, /reel/<id>).
//   • Successful resolutions are stored in `resolved_urls`, so a link is
//     fetched at most once across the whole app.
//
// Deploy:  supabase functions deploy resolve-short-urls
//
// Request:  { "urls": ["https://vt.tiktok.com/ZSVexWKtR/", ...] }
// Response: {
//   "resolved": { "https://vt.tiktok.com/ZSVexWKtR/": "https://www.tiktok.com/@user/video/7412345678901234567" },
//   "failed":   ["https://vm.tiktok.com/ZSbroken/"]
// }
// Failed links are still present in `resolved`, mapped to themselves, so
// existing callers keep working unchanged.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

// TikTok serves short links differently to bots, so present as a normal browser.
const BROWSER_UA =
  'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36'

const MAX_URLS = 200
const CONCURRENCY = 8
const TIMEOUT_MS = 8000

// Only these sites (and their subdomains) are ever fetched.
const ALLOWED_HOSTS = ['tiktok.com', 'instagram.com']

// ── Helpers ─────────────────────────────────────────────────────
function chunk<T>(arr: T[], n: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n))
  return out
}

function isAllowedHost(u: string) {
  try {
    const { protocol, hostname } = new URL(u)
    if (protocol !== 'https:' && protocol !== 'http:') return false
    const host = hostname.toLowerCase()
    return ALLOWED_HOSTS.some(h => host === h || host.endsWith('.' + h))
  } catch {
    return false
  }
}

// Same rule as the analytics functions: a real post URL.
function isCanonical(u: string) {
  return /\/(?:video|photo)\/\d+/.test(u) || /\/(p|reel)\//.test(u)
}

async function resolveOne(u: string): Promise<{ url: string; resolved: string; ok: boolean }> {
  try {
    // Some hosts mishandle HEAD, so use GET and discard the body immediately.
    // TikTok needs a browser identity; Instagram only redirects share links
    // (instagram.com/share/…) for plain, non-browser requests.
    const tiktok = /(^|\.)tiktok\.com$/i.test(new URL(u).hostname)
    const res = await fetch(u, {
      method: 'GET',
      redirect: 'follow',
      headers: tiktok ? { 'User-Agent': BROWSER_UA } : {},
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    try { await res.body?.cancel() } catch { /* already closed */ }

    const finalUrl = res.url || u
    if (isCanonical(finalUrl) && isAllowedHost(finalUrl)) {
      return { url: u, resolved: finalUrl, ok: true }
    }
    console.log('[resolve] did not land on a post URL:', u, '→', finalUrl)
    return { url: u, resolved: u, ok: false }
  } catch (e) {
    console.log('[resolve] fetch failed:', u, String(e))
    return { url: u, resolved: u, ok: false }
  }
}

// ── Handler ─────────────────────────────────────────────────────
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed', resolved: {}, failed: [] }, 405)
  }

  try {
    // ── Auth: signed-in users only ──
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return jsonResponse({ error: 'Unauthorized', resolved: {}, failed: [] }, 401)
    }

    const SUPABASE_SECRET_KEYS = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!)
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      SUPABASE_SECRET_KEYS['default'],
      { global: { headers: { Authorization: authHeader } } }
    )

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return jsonResponse({ error: 'Unauthorized', resolved: {}, failed: [] }, 401)
    }

    // ── Input ──
    const body = await req.json().catch(() => ({}))
    const urls: unknown[] = Array.isArray(body?.urls) ? body.urls : []

    const clean = [...new Set(
      urls.filter((u): u is string => typeof u === 'string').map(u => u.trim()).filter(Boolean)
    )].slice(0, MAX_URLS)

    const resolved: Record<string, string> = {}
    const failed: string[] = []
    const toResolve: string[] = []

    for (const u of clean) {
      if (!isAllowedHost(u)) {
        // Not TikTok/Instagram — never fetched, handed back unchanged.
        resolved[u] = u
        failed.push(u)
      } else if (isCanonical(u)) {
        // Already a full post URL — nothing to do.
        resolved[u] = u
      } else {
        toResolve.push(u)
      }
    }

    if (toResolve.length === 0) {
      return jsonResponse({ resolved, failed })
    }

    // ── 1) Saved results from any earlier run, anywhere in the app ──
    for (const part of chunk(toResolve, 200)) {
      const { data } = await supabase
        .from('resolved_urls')
        .select('raw_url, resolved_url')
        .in('raw_url', part)
      for (const r of data || []) {
        // Ignore any old saved row that didn't land on a real post.
        if (isCanonical(r.resolved_url)) resolved[r.raw_url] = r.resolved_url
      }
    }

    // ── 2) Fetch whatever is left, a few at a time ──
    const missing = toResolve.filter(u => !(u in resolved))
    const fresh: { url: string; resolved: string; ok: boolean }[] = []

    for (const batch of chunk(missing, CONCURRENCY)) {
      fresh.push(...await Promise.all(batch.map(resolveOne)))
    }

    for (const r of fresh) {
      resolved[r.url] = r.resolved
      if (!r.ok) failed.push(r.url)
    }

    // ── 3) Save the successes for next time (failures are retried later) ──
    const now = new Date().toISOString()
    const rows = fresh
      .filter(r => r.ok)
      .map(r => ({ raw_url: r.url, resolved_url: r.resolved, resolved_at: now }))

    for (const part of chunk(rows, 200)) {
      const { error } = await supabase.from('resolved_urls').upsert(part, { onConflict: 'raw_url' })
      if (error) console.log('[resolve] failed to save results:', error.message)
    }

    console.log(`[resolve] ${clean.length} links: ${toResolve.length - missing.length} from saved results, ${rows.length} newly resolved, ${failed.length} failed`)

    return jsonResponse({ resolved, failed })
  } catch (e) {
    return jsonResponse({ error: String(e), resolved: {}, failed: [] }, 500)
  }
})
