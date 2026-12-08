// supabase/functions/manage-admins/index.ts
//
// Superadmin-only management of admin accounts (Settings → Team).
//
//   POST { action: 'invite',      email, country, brand, full_name? }
//        → new person: creates the account and emails them the invitation;
//          they open it, set a password, and are an admin of that brand and
//          country. If the email can't be sent, returns a one-time link
//          instead (send it yourself).
//        → existing account (e.g. signed up as a mother): made an admin of
//          that brand and country straight away.
//   POST { action: 'set_country', userId, country }  → move an admin
//   POST { action: 'set_brand',   userId, brand }    → move an admin to another brand
//   POST { action: 'set_scope',   userId, countries: [...], brands: [...] }
//        → which countries/brands the admin sees; ['all'] = every one (incl. future)
//   POST { action: 'revoke',      userId }           → admin back to a normal account
//
// Only a signed-in superadmin may call it. The secret key never leaves the server.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

const COUNTRIES = ['uganda', 'kenya']
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// A brand key is valid if it is in the brands table.
async function isBrand(db: any, brand: string) {
  if (!brand) return false
  const { data } = await db.from('brands').select('key').eq('key', brand).maybeSingle()
  return !!data
}

// Where the invite link lands: the app's own set-password page, on the site
// the superadmin is using (live site or local testing only).
function redirectFor(req: Request) {
  const origin = req.headers.get('origin') || ''
  const allowed = /^https:\/\/(www\.)?lumio\.ug$/.test(origin) || /^http:\/\/localhost(:\d+)?$/.test(origin)
  return `${allowed ? origin : 'https://lumio.ug'}/reset-password.html`
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const SECRET = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!)['default']
  const URL_ = Deno.env.get('SUPABASE_URL')!

  // Acts as the caller — only used to find out who they are.
  const asCaller = createClient(URL_, SECRET, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  // Secret key only — for the account changes themselves.
  const db = createClient(URL_, SECRET, { auth: { persistSession: false, autoRefreshToken: false } })

  const { data: { user } } = await asCaller.auth.getUser()
  if (!user) return json({ error: 'Please sign in again.' }, 401)

  const { data: me } = await db.from('profiles').select('role').eq('id', user.id).maybeSingle()
  if (me?.role !== 'superadmin') {
    console.log('[manage-admins] refused non-superadmin', user.id)
    return json({ error: 'Only the superadmin can manage admins.' }, 403)
  }

  let body: any
  try { body = await req.json() } catch { return json({ error: 'Invalid request.' }, 400) }
  const action = body?.action

  // ── invite / promote ──────────────────────────────────────────────────
  if (action === 'invite') {
    const email = String(body.email || '').trim().toLowerCase()
    const country = String(body.country || '').toLowerCase()
    const brand = String(body.brand || '').toLowerCase()
    const fullName = String(body.full_name || '').trim() || null
    if (!EMAIL_RE.test(email)) return json({ error: 'Please enter a valid email address.' }, 400)
    if (!COUNTRIES.includes(country)) return json({ error: 'Please choose Uganda or Kenya.' }, 400)
    if (!(await isBrand(db, brand))) return json({ error: 'Please choose a brand.' }, 400)

    // Already has an account? Promote it.
    const { data: existing } = await db.from('profiles')
      .select('id, role').ilike('email', email).maybeSingle()
    if (existing) {
      if (existing.role === 'superadmin') return json({ error: 'That person is the superadmin.' }, 400)
      const { error } = await db.from('profiles').update({ role: 'admin', country, brand }).eq('id', existing.id)
      if (error) { console.log('[manage-admins] promote failed', error.message); return json({ error: 'Could not update that account.' }, 500) }
      console.log(`[manage-admins] ${user.id} promoted ${existing.id} to admin (${brand}, ${country})`)
      return json({ status: 'promoted', userId: existing.id })
    }

    // New person: create the account and EMAIL the invitation (custom SMTP).
    // If the email can't be sent, fall back to a one-time link the superadmin
    // sends themselves — so an invite never just fails.
    const redirectTo = redirectFor(req)
    const meta = fullName ? { full_name: fullName } : {}
    let newId: string | null = null
    let fallbackLink: string | null = null

    const { data: invited, error: inviteError } = await db.auth.admin.inviteUserByEmail(email, { redirectTo, data: meta })
    if (!inviteError && invited?.user) {
      newId = invited.user.id
    } else {
      console.log('[manage-admins] invite email failed, falling back to a link:', inviteError?.message)
      // The account may or may not have been created before the email failed:
      // try an invite link first, then a set-password (recovery) link.
      for (const type of ['invite', 'recovery'] as const) {
        const { data: link, error: linkError } = await db.auth.admin.generateLink({
          type, email, options: { redirectTo, ...(type === 'invite' ? { data: meta } : {}) },
        })
        if (!linkError && link?.user) {
          newId = link.user.id
          fallbackLink = link.properties?.action_link ?? null
          break
        }
        console.log(`[manage-admins] ${type} link failed:`, linkError?.message)
      }
      if (!newId) return json({ error: inviteError?.message || 'Could not create the invitation.' }, 500)
    }

    // Make sure the profile exists (signup trigger may already have made it),
    // then make it an admin of the chosen brand and country.
    await db.from('profiles')
      .upsert({ id: newId, email, full_name: fullName }, { onConflict: 'id', ignoreDuplicates: true })
    const { error: roleError } = await db.from('profiles')
      .update({ role: 'admin', country, brand, ...(fullName ? { full_name: fullName } : {}) })
      .eq('id', newId)
    if (roleError) {
      console.log('[manage-admins] could not set admin role', roleError.message)
      return json({ error: 'Account created, but could not make it an admin: ' + roleError.message }, 500)
    }

    console.log(`[manage-admins] ${user.id} invited ${newId} as admin (${brand}, ${country})${fallbackLink ? ' — link fallback' : ' — emailed'}`)
    return fallbackLink
      ? json({ status: 'invited', userId: newId, link: fallbackLink })
      : json({ status: 'emailed', userId: newId, email })
  }

  // ── change an admin's country or brand / revoke admin access ──────────
  if (action === 'set_country' || action === 'set_brand' || action === 'set_scope' || action === 'revoke') {
    const targetId = String(body.userId || '')
    if (!targetId) return json({ error: 'Missing account.' }, 400)
    if (targetId === user.id) return json({ error: 'You cannot change your own access here.' }, 400)

    const { data: target } = await db.from('profiles').select('role').eq('id', targetId).maybeSingle()
    if (!target || target.role !== 'admin') return json({ error: 'That account is not an admin.' }, 400)

    if (action === 'set_country') {
      const country = String(body.country || '').toLowerCase()
      if (!COUNTRIES.includes(country)) return json({ error: 'Please choose Uganda or Kenya.' }, 400)
      const { error } = await db.from('profiles').update({ country }).eq('id', targetId)
      if (error) return json({ error: 'Could not change the country.' }, 500)
      console.log(`[manage-admins] ${user.id} moved admin ${targetId} to ${country}`)
      return json({ status: 'updated' })
    }

    if (action === 'set_brand') {
      const brand = String(body.brand || '').toLowerCase()
      if (!(await isBrand(db, brand))) return json({ error: 'Please choose a brand.' }, 400)
      const { error } = await db.from('profiles').update({ brand }).eq('id', targetId)
      if (error) return json({ error: 'Could not change the brand.' }, 500)
      console.log(`[manage-admins] ${user.id} moved admin ${targetId} to brand ${brand}`)
      return json({ status: 'updated' })
    }

    if (action === 'set_scope') {
      const clean = (v: any) => [...new Set((Array.isArray(v) ? v : []).map((x: any) => String(x).toLowerCase().trim()).filter(Boolean))]
      let countries = clean(body.countries), brands = clean(body.brands)
      if (!countries.length) return json({ error: 'Choose at least one country.' }, 400)
      if (!brands.length) return json({ error: 'Choose at least one brand.' }, 400)
      if (countries.includes('all')) countries = ['all']
      else if (countries.some(c => !COUNTRIES.includes(c))) return json({ error: 'Unknown country.' }, 400)
      if (brands.includes('all')) brands = ['all']
      else for (const b of brands) if (!(await isBrand(db, b))) return json({ error: 'Unknown brand.' }, 400)
      // the admin's "home" country/brand follows the first specific choice (pages that need one still work)
      const home: any = {}
      if (countries[0] !== 'all') home.country = countries[0]
      if (brands[0] !== 'all') home.brand = brands[0]
      const { error } = await db.from('profiles').update({ admin_countries: countries, admin_brands: brands, ...home }).eq('id', targetId)
      if (error) return json({ error: 'Could not save the access.' }, 500)
      console.log(`[manage-admins] ${user.id} set access of ${targetId}: countries ${countries.join(',')} brands ${brands.join(',')}`)
      return json({ status: 'updated', countries, brands })
    }

    const { error } = await db.from('profiles').update({ role: 'mother', admin_countries: null, admin_brands: null }).eq('id', targetId)
    if (error) return json({ error: 'Could not remove admin access.' }, 500)
    console.log(`[manage-admins] ${user.id} revoked admin ${targetId}`)
    return json({ status: 'revoked' })
  }

  return json({ error: 'Unknown action.' }, 400)
})
