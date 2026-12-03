// supabase/functions/postpeer-sync-accounts/index.ts
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { healthFields } from '../_shared/postpeer.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  const authHeader = req.headers.get('Authorization')!

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { global: { headers: { Authorization: authHeader } } }
  )

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    console.log('No user found — unauthorized')
    return new Response('Unauthorized', { status: 401, headers: corsHeaders })
  }

  console.log('Syncing for user:', user.id)

  const { data: profileRow, error: profileError } = await supabase
    .from('profiles')
    .select('postpeer_profile_id')
    .eq('id', user.id)
    .maybeSingle()

  if (profileError) {
    console.log('Profile lookup error:', JSON.stringify(profileError))
  }

  if (!profileRow?.postpeer_profile_id) {
    console.log('No postpeer_profile_id found for this user')
    return new Response(JSON.stringify({ synced: [] }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })
  }

  console.log('Found postpeer_profile_id:', profileRow.postpeer_profile_id)

  const POSTPEER_KEY = Deno.env.get('POSTPEER_API_KEY')!

  const res = await fetch(
    `https://api.postpeer.dev/v1/connect/integrations?profileId=${profileRow.postpeer_profile_id}`,
    { headers: { 'x-access-key': POSTPEER_KEY } }
  )
  const data = await res.json()

  console.log('PostPeer integrations response:', JSON.stringify(data))

  const synced = []
  // oldest first, so the newest connection is saved last and wins (a reconnect with a different account replaces the old one)
  const integrations = (data.integrations || []).slice()
    .sort((a: any, b: any) => String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? '')))
  for (const integration of integrations) {
    const { error: upsertError } = await supabase.from('social_accounts').upsert({
      user_id: user.id,
      platform: integration.platform,
      postpeer_account_id: integration.id,
      ...healthFields(integration)
    }, { onConflict: 'user_id,platform' })

    if (upsertError) {
      console.log('Upsert error:', JSON.stringify(upsertError))
    } else {
      synced.push(integration.platform)
    }
  }

  console.log('Synced platforms:', JSON.stringify(synced))

  return new Response(JSON.stringify({ synced }), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  })
})