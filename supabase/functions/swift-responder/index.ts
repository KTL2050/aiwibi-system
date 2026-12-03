// supabase/functions/swift-responder/index.ts
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function errorResponse(message: string, status = 500) {
  console.error('[swift-responder]', message)
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { platform } = await req.json() // 'tiktok' or 'instagram'
    if (platform !== 'tiktok' && platform !== 'instagram') {
      return errorResponse(`Invalid platform: ${platform}`, 400)
    }
    const authHeader = req.headers.get('Authorization')!
    const jwt = authHeader.replace('Bearer ', '')

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      { global: { headers: { Authorization: authHeader } } }
    )

    const { data: { user }, error: userError } = await supabase.auth.getUser(jwt)
    if (userError || !user) return errorResponse(`Unauthorized: ${userError?.message ?? 'no user'}`, 401)

    const POSTPEER_KEY = Deno.env.get('POSTPEER_API_KEY')
    if (!POSTPEER_KEY) return errorResponse('POSTPEER_API_KEY secret is not set')

    // Where PostPeer should send the mother back to after she connects.
    // Set with: supabase secrets set CONNECT_CALLBACK_URL=https://lumio.ug/connect-callback.html
    const CALLBACK_URL = Deno.env.get('CONNECT_CALLBACK_URL')
    if (!CALLBACK_URL) return errorResponse('CONNECT_CALLBACK_URL secret is not set')

    // Get or create her PostPeer profile
    const { data: profileRow, error: profileReadError } = await supabase
      .from('profiles')
      .select('postpeer_profile_id')
      .eq('id', user.id)
      .single()

    if (profileReadError && profileReadError.code !== 'PGRST116') {
      // PGRST116 = "no rows found", which is fine — anything else is a real
      // problem (often RLS silently blocking the read).
      return errorResponse(`Failed to read profile: ${profileReadError.message}`)
    }

    let profileId = profileRow?.postpeer_profile_id

    if (!profileId) {
      const createRes = await fetch('https://api.postpeer.dev/v1/profiles', {
        method: 'POST',
        headers: {
          'x-access-key': POSTPEER_KEY,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ name: user.id })
      })

      if (!createRes.ok) {
        const body = await createRes.text()
        return errorResponse(`PostPeer profile creation failed (${createRes.status}): ${body}`)
      }

      const createData = await createRes.json()
      profileId = createData?.profile?.id
      if (!profileId) {
        return errorResponse(`PostPeer profile creation returned no id: ${JSON.stringify(createData)}`)
      }

      const { error: updateError } = await supabase
        .from('profiles')
        .update({ postpeer_profile_id: profileId })
        .eq('id', user.id)

      if (updateError) {
        // Not fatal to this request — she can still connect — but worth
        // knowing about, since it likely means the next call will try to
        // create a duplicate PostPeer profile again.
        console.error('[swift-responder] Failed to save postpeer_profile_id:', updateError.message)
      }
    }

    // Get the OAuth connect URL
    const connectRes = await fetch(
      `https://api.postpeer.dev/v1/connect/${platform}?profileId=${profileId}&redirectUri=${encodeURIComponent(CALLBACK_URL)}`,
      { headers: { 'x-access-key': POSTPEER_KEY } }
    )

    if (!connectRes.ok) {
      const body = await connectRes.text()
      return errorResponse(`PostPeer connect request failed (${connectRes.status}): ${body}`)
    }

    const connectData = await connectRes.json()
    if (!connectData?.url) {
      return errorResponse(`PostPeer connect response had no url: ${JSON.stringify(connectData)}`)
    }

    return new Response(JSON.stringify({ url: connectData.url }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })
  } catch (err) {
    return errorResponse(`Unhandled exception: ${err instanceof Error ? err.message : String(err)}`)
  }
})