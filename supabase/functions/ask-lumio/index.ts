// supabase/functions/ask-lumio/index.ts
//
// "Ask Lumio": the chat assistant behind the round button on every Super Moms
// screen, for admins and Super Moms. It answers questions about:
//  · content ideas and what's trending in baby / motherhood videos,
//  · filming and editing,
//  · how Lumio and Super Moms work (points, tiers, rewards, drafts, payments),
//  · the brand's products (from Settings → Ask Lumio),
//  · planning a campaign: brief, do's and don'ts. On the admin campaign form it
//    also returns them separately, for the "Use this" buttons.
//
// Trends come from the weekly summary idea-trends writes (no web search per
// question). Limits: admins 30 questions a day, Super Moms 10 (East Africa day).
//
// Lumio data: Claude can look up videos, creators, campaigns, payments and reward
// requests with the tools below (supabase/ask_lumio_data.sql). Every lookup runs
// AS THE PERSON ASKING (their own sign-in), so the database's own rules decide
// what they see: admins their countries + brands, Super Moms only themselves.
//
//   POST { chatId?: string, text: string, page?: 'campaign_form' | 'brief' | 'other',
//          campaign?: { name, product, brief, dos, donts, country, brand, platform },  // admin form
//          invitationId?: string }                                                    // mom's brief
//   → { chatId, reply: { answer, use: { brief, dos, donts } | null }, remaining }
//
// Chats are saved in ask_lumio_chats / ask_lumio_messages (supabase/ask_lumio.sql);
// only this function writes them.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import Anthropic from 'npm:@anthropic-ai/sdk@0.110.0'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}

const LIMIT = { admin: 30, mom: 10 }
const MAX_QUESTION_CHARS = 1500
const MAX_TURNS_PER_CHAT = 20   // then start a new chat (keeps each request small)
const MAX_LOOKUP_ROUNDS = 4     // tool rounds per question
const DEADLINE_MS = 100_000     // stop looking things up after this and answer (functions stop at 150 s)
const MAX_RESULT_CHARS = 14_000 // per lookup result sent to Claude
const COUNTRY_NAMES: Record<string, string> = { uganda: 'Uganda', kenya: 'Kenya' }

// Start of "today" in East Africa Time (UTC+3), the day the limit counts.
function startOfTodayEAT() {
  const eat = new Date(Date.now() + 3 * 3600_000)
  eat.setUTCHours(0, 0, 0, 0)
  return new Date(eat.getTime() - 3 * 3600_000).toISOString()
}

const clip = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n)

const REPLY_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['answer', 'use'],
  properties: {
    answer: { type: 'string' },
    use: {
      type: 'object',
      additionalProperties: false,
      required: ['brief', 'dos', 'donts'],
      properties: {
        brief: { type: 'string' },
        dos: { type: 'string' },
        donts: { type: 'string' },
      },
    },
  },
}

const INSTRUCTIONS = `You are "Ask Lumio", the assistant inside Lumio Super Moms. Lumio is the creator app of Aiwibi, a baby-care company in Uganda and Kenya; its brands include Aiwibi (baby products such as diapers, wipes and baby lotion). Mothers ("Super Moms") are paid to make short TikTok and Instagram Reels videos for brand campaigns, and admins plan those campaigns and review the videos.

You help two kinds of people (you'll be told which one you're talking to):
- Admins: planning campaigns (the idea, the brief, do's and don'ts, which format and hook to use, what to ask moms for), reading trends, and understanding how Lumio works.
- Super Moms: ideas for videos, how to film and edit with a phone, how to follow a campaign brief, and how Lumio works (points, tiers, rewards, drafts, posting, payments).

What you can talk about: baby and motherhood content and trends, filming and editing, social media for creators, Lumio and Super Moms, and the brand's products. If someone asks about something else, say kindly in one line that you can only help with those, and suggest something you can help with.

How to answer:
- Base advice on the trend summary and the Lumio facts below. The trend summary is about a week old at most; say "this week" or "lately", not "today". If the trend summary is missing, use what generally works in baby and mum videos and say so briefly.
- Use only the Lumio facts, product information and lookup results given to you. If you don't know something about Lumio, a payment, a product or someone's account, say so and suggest asking an admin. Never invent prices, amounts, dates, rules or product claims.

Lumio's own data (the lookup tools):
- Whenever a question is about Lumio's own videos, creators, campaigns, drafts, payments or reward requests, look it up with the tools instead of guessing. Use as few lookups as you need (usually one or two), with filters (country, brand, creator, dates) that match the question.
- Each lookup only returns what this person is allowed to see. Admins see their own countries and brands; a Super Mom sees only her own videos, campaigns and payments. If a lookup comes back empty, say you found nothing; don't guess why beyond that.
- Numbers are from Lumio's nightly check (as of last night). Instagram doesn't share views for every account, so a video can show 0 views with likes; then compare by likes and say so.
- Give figures exactly as the lookup returned them, with the currency for money. When you compare or rank, say over which period.
- To a Super Mom, never name or describe other creators. For ideas from other moms' videos use top_lumio_videos_anonymous, which has no names.
- You never have mobile money numbers, phone numbers or emails; if asked, say they're on the admin pages.

Aiwibi's products:
- You always have the product names from Aiwibi's online shops (aiwibi-uganda.com for Uganda, aiwibi.ke for Kenya, aiwibi.com for everywhere). For sizes, packs, prices, descriptions or a link, look the product up with aiwibi_products.
- Prices: give the shop price with its currency (UGX from aiwibi-uganda.com, KES from aiwibi.ke) and say it's the shop price as of the date in the lookup. aiwibi.com shows no prices. If a product shows available = false, say it isn't in the shop right now.
- Describe products using the shop description and product notes, in your own words; still no medical or health claims, even if a description makes one.
- Be practical and short. Plain text, short paragraphs; simple "- " lists are fine; no headings, no tables, no markdown bold. Answer in the language you were asked in (English, Swahili, Luganda or a mix are all fine).
- Baby safety comes first. Never suggest unsafe practices (unsafe sleep positions, a baby alone on a high surface, a baby near water unattended, choking hazards, filming while driving). No medical or health claims about products (e.g. "cures rash", "prevents illness"); for a baby's health, say to see a health worker.
- Don't copy other creators' scripts or captions; describe formats in your own words.

The "use" field:
- Only on the admin campaign form, and only when your answer suggests a campaign brief, do's or don'ts, put that text, ready to paste, in use.brief, use.dos and use.donts. Do's and don'ts are one per line, starting with "- ". Write them for the moms who will read them: clear, friendly, specific.
- Everywhere else, and whenever you're not suggesting them, leave all three as empty strings. The answer itself still explains your suggestion.`

const LUMIO_FACTS = `How Lumio works (for creators):
- Creators connect their TikTok and/or Instagram to Lumio. Videos posted with the brand's hashtag are added to Lumio automatically each night; "Check my videos now" on the dashboard looks straight away (once an hour).
- Each video submitted to Lumio earns points (the dashboard shows 100 points per video). Points move a creator up the tiers and can be spent on rewards from the rewards catalogue. Tiers and rewards for this country are listed below.

How Super Moms works:
- Super Moms are creators the Lumio team has upgraded. They get invited to paid campaigns.
- 1. Invite: she gets a notification and sees the campaign brief (the product, what to film, do's and don'ts, hashtag, platform, posting deadline, fee and bonus). She accepts or declines.
- 2. Draft: she films the video and sends it from her phone's gallery inside the app (up to 50 MB), or pastes a link to it as a backup. An admin reviews it, usually within a day, and either approves it or asks for changes with notes; she then sends a new version.
- 3. Post: once approved, she posts the video publicly on the platform the campaign asks for, by the deadline, with the campaign hashtag in the caption. Lumio finds the post by its hashtag, usually by the next morning, or straight away when she taps "I've posted it, check now" (once every 15 minutes). If she didn't use the hashtag she can paste the link to the post instead. The uploaded draft video is deleted from Lumio once approved, so she should keep her own copy.
- 4. Paid: the production fee is paid within 3 days of posting, after an admin checks the post, to her mobile money number. Then for the campaign's bonus days, her post earns bonus points for its likes, comments, saves and shares; each point is worth a set amount of money, up to the campaign's maximum bonus. The bonus is paid when the bonus days end.
- Amounts are in the campaign's currency (UGX in Uganda, KES in Kenya). The exact fee, bonus, points per action and deadlines are on each campaign's brief.`

/** Everything the assistant knows that doesn't change within the day: trends, tiers, rewards, products. */
async function knowledge(db: any, countries: string[], brands: string[]) {
  const parts: string[] = []
  for (const c of countries) {
    const { data: brief } = await db.from('idea_trend_briefs')
      .select('brief, created_at').eq('country', c)
      .order('created_at', { ascending: false }).limit(1).maybeSingle()
    parts.push(`Trend summary for ${COUNTRY_NAMES[c] ?? c}${brief ? ` (written ${String(brief.created_at).slice(0, 10)})` : ''}:\n${brief?.brief ?? '(None yet.)'}`)
  }

  const [tiers, rewards, notes, brandRows] = await Promise.all([
    db.from('tiers').select('name, min_points, reward_title, country, brand').in('country', countries).in('brand', brands).order('min_points'),
    db.from('rewards').select('title, points_cost, country, brand').eq('is_active', true).in('country', countries).in('brand', brands).order('points_cost').limit(40),
    db.from('ask_lumio_notes').select('country, brand, products').in('country', countries).in('brand', brands),
    db.from('brands').select('key, name, hashtag, hashtag_visible').in('key', brands),
  ])
  const where = (r: any) => `${COUNTRY_NAMES[r.country] ?? r.country}, ${r.brand}`

  parts.push('Tiers:\n' + ((tiers.data ?? []).map((t: any) => `- ${where(t)}: ${t.name} from ${t.min_points} points${t.reward_title ? ` (reward: ${t.reward_title})` : ''}`).join('\n') || '(None set.)'))
  parts.push('Rewards catalogue:\n' + ((rewards.data ?? []).map((r: any) => `- ${where(r)}: ${r.title}, ${r.points_cost} points`).join('\n') || '(None set.)'))
  parts.push('Brand hashtags for everyday Lumio videos:\n' + ((brandRows.data ?? []).filter((b: any) => b.hashtag && b.hashtag_visible).map((b: any) => `- ${b.name}: ${b.hashtag}`).join('\n') || '(None shown to creators yet.)'))
  // Products as named in Lumio's own campaigns (Super Moms and everyday Lumio campaigns).
  const [smc, lc] = await Promise.all([
    db.from('sm_campaigns').select('name, product, country, brand').in('country', countries).in('brand', brands).neq('status', 'draft').order('created_at', { ascending: false }).limit(20),
    db.from('campaigns').select('name, products, description, country, brand').in('country', countries).in('brand', brands).eq('is_draft', false).order('created_at', { ascending: false }).limit(20),
  ])
  const named = [
    ...(smc.data ?? []).filter((c: any) => c.product).map((c: any) => `- ${where(c)}: ${c.product} (Super Moms campaign "${c.name}")`),
    ...(lc.data ?? []).filter((c: any) => c.products || c.description).map((c: any) => `- ${where(c)}: ${clip(Array.isArray(c.products) ? c.products.join(', ') : c.products, 300) || clip(c.description, 300)} (Lumio campaign "${c.name}")`),
  ]
  // Product names from Aiwibi's shops (details come from the aiwibi_products lookup).
  const { data: shopRows } = await db.from('aiwibi_products').select('title, country, available')
    .in('country', [...countries, 'global']).order('title').limit(400)
  const SHOP_NAME: Record<string, string> = { uganda: 'aiwibi-uganda.com (Uganda, UGX)', kenya: 'aiwibi.ke (Kenya, KES)', global: 'aiwibi.com (everywhere, no prices)' }
  const byShop = [...countries, 'global'].map((c) => {
    const names = (shopRows ?? []).filter((r: any) => r.country === c).map((r: any) => r.available ? r.title : `${r.title} (not available now)`)
    return names.length ? `${SHOP_NAME[c] ?? c}: ${names.join('; ')}` : ''
  }).filter(Boolean)
  parts.push('Aiwibi products in the online shops (names only; use the aiwibi_products lookup for details):\n' + (byShop.join('\n') || '(Not read yet.)'))
  parts.push('Products named in Lumio campaigns:\n' + (named.join('\n') || '(None yet.)'))
  parts.push('Product notes from the Lumio team (these win over anything else):\n' + ((notes.data ?? []).filter((n: any) => n.products?.trim()).map((n: any) => `${where(n)}:\n${n.products.trim()}`).join('\n\n') || '(None written. Use the products named in campaigns and rewards above; for details you don\'t have, such as sizes or prices, say so and suggest asking an admin.)'))
  return parts.join('\n\n')
}

// ---------------------------------------------------------------------------
// Lookup tools. Each runs as the person asking (see runTool), so the database
// decides what they may see. Every field is optional; leave it out for "any".
// (Not strict: strict tools allow only 16 optional fields in all. runTool checks each value.)
const str = (d: string) => ({ type: 'string', description: d })
const COUNTRY = str('uganda or kenya; leave out for all they can see')
const BRAND = str('brand key, e.g. aiwibi; leave out for all they can see')
const ROWS = { type: 'integer', description: 'How many rows (default 15)' }
const tool = (name: string, description: string, properties: Record<string, unknown>) => ({
  name, description,
  input_schema: { type: 'object', additionalProperties: false, properties },
})

const TOOLS = [
  tool('lumio_videos', 'Lumio videos (submitted on Lumio or found by hashtag) with their newest views, likes, comments, shares and views gained over the last gain_days days. For a Super Mom: only her own videos.', {
    country: COUNTRY, brand: BRAND,
    creator: str('Part of a creator\'s name; leave out for everyone'),
    from: str('Only videos published on/after this date, YYYY-MM-DD; leave out for any'),
    to: str('Only videos published on/before this date, YYYY-MM-DD; leave out for any'),
    gain_days: { type: 'integer', description: 'Window for views_gained, in days (default 30)' },
    sort: str('Order: views, likes, comments, shares, gained or newest (default views)'),
    limit: ROWS,
  }),
  tool('lumio_creators', 'Creators with their Lumio video count, last video date, total views, views gained in 30 days, points, tier, connected accounts and whether they are a Super Mom. Sort "quiet" puts those longest without a video first. For a Super Mom: only herself.', {
    country: COUNTRY, brand: BRAND,
    creator: str('Part of a creator\'s name; leave out for everyone'),
    sort: str('Order: views, videos, gained, points, recent or quiet (default views)'),
    limit: ROWS,
  }),
  tool('super_moms_campaigns', 'Super Moms campaigns: one row per invited mom with her step (invited, accepted, declined, draft, approved, posted, paid…), drafts sent and the last review result, post link, post views and likes, and when the bonus days end. Also fee, max bonus, currency, deadline. For a Super Mom: only her own invitations.', {
    country: COUNTRY, brand: BRAND,
    status: str('Campaign status: draft, live or ended; leave out for all'),
    campaign: str('Part of the campaign name; leave out for all'),
  }),
  tool('super_moms_payments', 'Super Moms fees and bonuses: who, which campaign, amount, currency, status (due, paid…), due and paid dates. For a Super Mom: only her own.', {
    country: COUNTRY, brand: BRAND,
    status: str('e.g. due or paid; leave out for all'),
  }),
  tool('reward_requests', 'Reward requests from the rewards catalogue: who, which reward, points, status, date. For a creator: only her own.', {
    country: COUNTRY, brand: BRAND,
    status: str('e.g. Pending, Approved, Delivered, Cancelled; leave out for all'),
  }),
  tool('lumio_campaigns', 'Everyday Lumio campaigns (not Super Moms): name, description, products, dates, target views, platforms.', {
    country: COUNTRY, brand: BRAND,
  }),
  tool('aiwibi_products', 'Aiwibi products from the online shops (read every Monday): name, country, type, sizes/packs, shop price, whether it is available, a description and the link.', {
    search: str('A word from the product name or type, e.g. wipes, diapers, lotion, pads; leave out for all'),
    country: str('uganda or kenya to get that shop plus aiwibi.com; leave out for every shop'),
    limit: ROWS,
  }),
  tool('top_lumio_videos_anonymous', 'The best Lumio videos in the asker\'s own country and brand over the last days, WITHOUT creator names or links: platform, caption and numbers. Use this for ideas for a Super Mom.', {
    days: { type: 'integer', description: 'Look back this many days (default 60)' },
    limit: ROWS,
  }),
]

const RPC: Record<string, string> = {
  lumio_videos: 'ask_lumio_videos', lumio_creators: 'ask_lumio_creators', super_moms_campaigns: 'ask_lumio_campaigns',
  super_moms_payments: 'ask_lumio_payments', reward_requests: 'ask_lumio_reward_requests', top_lumio_videos_anonymous: 'ask_lumio_top_videos_anon',
}
const lower = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().toLowerCase() : null)
const text_ = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 100) : null)
const day = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)
const int = (v: unknown) => (Number.isInteger(v) ? v as number : null)

/** Runs one lookup with the asker's own sign-in. Returns text for Claude. */
async function runTool(userDb: any, name: string, input: any): Promise<{ text: string; error?: boolean }> {
  let res: { data: any; error: any }
  const i = input ?? {}
  if (name === 'lumio_campaigns') {
    let q = userDb.from('campaigns').select('name, description, products, start_date, end_date, target_views, max_points, allow_tiktok, allow_instagram, country, brand, is_draft')
      .order('start_date', { ascending: false }).limit(30)
    if (lower(i.country)) q = q.eq('country', lower(i.country))
    if (lower(i.brand)) q = q.eq('brand', lower(i.brand))
    res = await q
  } else if (name === 'aiwibi_products') {
    res = await userDb.rpc('ask_lumio_products', { p_search: text_(i.search), p_country: lower(i.country), p_limit: int(i.limit) })
  } else if (RPC[name]) {
    const args: Record<string, unknown> =
      name === 'lumio_videos' ? { p_country: lower(i.country), p_brand: lower(i.brand), p_creator: text_(i.creator), p_from: day(i.from), p_to: day(i.to), p_gain_days: int(i.gain_days), p_sort: lower(i.sort) ?? 'views', p_limit: int(i.limit) }
      : name === 'lumio_creators' ? { p_country: lower(i.country), p_brand: lower(i.brand), p_creator: text_(i.creator), p_sort: lower(i.sort) ?? 'views', p_limit: int(i.limit) }
      : name === 'super_moms_campaigns' ? { p_country: lower(i.country), p_brand: lower(i.brand), p_status: lower(i.status), p_campaign: text_(i.campaign) }
      : name === 'top_lumio_videos_anonymous' ? { p_days: int(i.days), p_limit: int(i.limit) }
      : { p_country: lower(i.country), p_brand: lower(i.brand), p_status: text_(i.status) }
    res = await userDb.rpc(RPC[name], args)
  } else {
    return { text: `Unknown lookup ${name}.`, error: true }
  }
  if (res.error) {
    console.log(`[ask-lumio] lookup ${name} failed:`, res.error.message)
    return { text: 'That lookup failed. Answer without it and say the data could not be read just now.', error: true }
  }
  const rows = (res.data ?? []) as any[]
  if (!rows.length) return { text: 'No rows: nothing found that this person can see with those filters.' }
  let out = JSON.stringify(rows)
  if (out.length > MAX_RESULT_CHARS) {
    let keep = rows.length
    while (keep > 1 && JSON.stringify(rows.slice(0, keep)).length > MAX_RESULT_CHARS) keep = Math.floor(keep * 0.7)
    out = JSON.stringify(rows.slice(0, keep)) + `\n(${rows.length - keep} more rows not shown; narrow the filters to see them.)`
  }
  return { text: `${rows.length} row(s):\n${out}` }
}

function parseReply(response: Anthropic.Beta.BetaMessage) {
  if (response.stop_reason === 'refusal') {
    return { answer: "Sorry, I can't help with that one. Ask me about baby videos, filming, or how Lumio works.", use: null }
  }
  const text = response.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
    .map(b => b.text).join('')
  const reply = JSON.parse(text)
  const use = reply.use && (reply.use.brief || reply.use.dos || reply.use.donts) ? reply.use : null
  return { answer: String(reply.answer || '').trim(), use }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const SECRET = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!)['default']
  const URL_ = Deno.env.get('SUPABASE_URL')!
  const asCaller = createClient(URL_, SECRET, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } })
  const db = createClient(URL_, SECRET, { auth: { persistSession: false, autoRefreshToken: false } })
  // Lookups run as the person asking: publishable key + their own sign-in, so row security applies.
  const userDb = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { data: { user } } = await asCaller.auth.getUser()
  if (!user) return json({ error: 'Please sign in again.' }, 401)

  let body: any
  try { body = await req.json() } catch { return json({ error: 'Invalid request.' }, 400) }
  const text = clip(body?.text, MAX_QUESTION_CHARS)
  if (!text) return json({ error: 'Please type a question.' }, 400)
  const page = ['campaign_form', 'brief', 'other'].includes(body?.page) ? body.page : 'other'

  // Who is asking: an admin, or a Super Mom. Nobody else.
  const { data: profile } = await db.from('profiles')
    .select('full_name, role, country, brand, admin_countries, admin_brands').eq('id', user.id).maybeSingle()
  const isAdmin = profile?.role === 'admin' || profile?.role === 'superadmin'
  let isMom = false
  if (!isAdmin) {
    const { data: m } = await db.from('sm_members').select('level').eq('user_id', user.id).maybeSingle()
    isMom = m?.level === 'super_mom'
  }
  if (!isAdmin && !isMom) return json({ error: 'Ask Lumio is for Super Moms and admins.' }, 403)

  const limit = isAdmin ? LIMIT.admin : LIMIT.mom
  const { count: usedToday } = await db.from('ask_lumio_messages')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.id).eq('role', 'user').gte('created_at', startOfTodayEAT())
  if ((usedToday ?? 0) >= limit) {
    return json({ error: `You've asked your ${limit} questions for today. Ask Lumio is back tomorrow.`, remaining: 0 }, 429)
  }

  // What the page tells us: the campaign being planned, or the mom's own campaign.
  let pageNote = ''
  let campaignCountry: string | null = null
  let campaignBrand: string | null = null
  if (page === 'campaign_form' && isAdmin && body?.campaign) {
    const c = body.campaign
    campaignCountry = COUNTRY_NAMES[c.country] ? c.country : null
    campaignBrand = clip(c.brand, 40) || null
    pageNote = `They are on the campaign form, planning this campaign (what they've typed so far):
Name: ${clip(c.name, 200) || '(empty)'}
Product: ${clip(c.product, 300) || '(empty)'}
Country: ${COUNTRY_NAMES[c.country] ?? '(not chosen)'} · Brand: ${campaignBrand ?? '(not chosen)'} · Platform: ${clip(c.platform, 20) || '(not chosen)'}
Brief: ${clip(c.brief, 3000) || '(empty)'}
Do's: ${clip(c.dos, 2000) || '(empty)'}
Don'ts: ${clip(c.donts, 2000) || '(empty)'}`
  } else if (page === 'brief' && body?.invitationId) {
    const { data: inv } = await db.from('sm_invitations')
      .select('status, user_id, campaign:sm_campaigns(name, product, brief, dos, donts, hashtag, platform, post_deadline, country, brand)')
      .eq('id', body.invitationId).maybeSingle()
    if (inv && (inv.user_id === user.id || isAdmin) && inv.campaign) {
      const c: any = inv.campaign
      campaignCountry = c.country; campaignBrand = c.brand
      pageNote = `They are looking at this campaign (their invitation status: ${inv.status}):
Name: ${c.name} · Product: ${c.product ?? ''} · Platform: ${c.platform} · Hashtag: ${c.hashtag} · Post by: ${c.post_deadline ?? '(no deadline)'}
Brief: ${clip(c.brief, 3000)}
Do's: ${clip(c.dos, 2000)}
Don'ts: ${clip(c.donts, 2000)}`
    }
  }

  // Countries and brands whose trends, tiers, rewards and products to include.
  const all = (list: string[] | null, own: string | null, options: string[]) =>
    profile?.role === 'superadmin' || list?.includes('all') ? options : (list ?? (own ? [own] : []))
  let countries = campaignCountry ? [campaignCountry]
    : isAdmin ? all(profile?.admin_countries, profile?.country, Object.keys(COUNTRY_NAMES))
    : [profile?.country && COUNTRY_NAMES[profile.country] ? profile.country : 'uganda']
  countries = countries.filter((c: string) => COUNTRY_NAMES[c])
  if (!countries.length) countries = ['uganda']
  let brands = campaignBrand ? [campaignBrand]
    : isAdmin ? all(profile?.admin_brands, profile?.brand, ['aiwibi', 'unclebills'])
    : [profile?.brand || 'aiwibi']
  if (!brands.length) brands = ['aiwibi']

  // The chat: continue one of theirs, or start a new one.
  let chatId: string | null = null
  let history: any[] = []
  if (body?.chatId) {
    const { data: chat } = await db.from('ask_lumio_chats').select('id').eq('id', body.chatId).eq('user_id', user.id).maybeSingle()
    if (!chat) return json({ error: 'That chat was not found. Start a new one.' }, 404)
    chatId = chat.id
    const { data: rows } = await db.from('ask_lumio_messages')
      .select('role, text, content').eq('chat_id', chatId).order('id')
    // Replay every turn exactly as it happened (lookups included), so nothing earlier is edited.
    history = (rows ?? []).flatMap((r: any) => r.role === 'assistant' && r.content
      ? (Array.isArray(r.content?.turn) ? r.content.turn : [{ role: 'assistant', content: r.content }])
      : [{ role: r.role, content: r.text }])
    if (history.filter((m) => m.role === 'user').length >= MAX_TURNS_PER_CHAT) {
      return json({ error: 'This chat is full. Tap "New chat" to keep going.' }, 400)
    }
  }

  const who = isAdmin
    ? `You are talking to ${profile?.full_name || 'an admin'}, a Lumio admin for ${countries.map((c: string) => COUNTRY_NAMES[c]).join(' and ')}.`
    : `You are talking to ${String(profile?.full_name || '').trim().split(/\s+/)[0] || 'a Super Mom'}, a Super Mom in ${COUNTRY_NAMES[countries[0]]}.`

  let reply: { answer: string; use: any }
  let response!: Anthropic.Beta.BetaMessage
  const turn: any[] = []   // this question's messages after the question itself: lookups and the answer
  let lookups = 0
  const started = Date.now()
  try {
    const known = await knowledge(db, countries, brands)
    const claude = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY') })
    for (let round = 0; ; round++) {
    const last = round >= MAX_LOOKUP_ROUNDS || Date.now() - started > DEADLINE_MS
    response = await claude.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      // deno-lint-ignore no-explicit-any
      fallbacks: 'default' as any,
      // deno-lint-ignore no-explicit-any
      cache_control: { type: 'ephemeral' } as any,
      output_config: {
        effort: 'medium',
        // deno-lint-ignore no-explicit-any
        format: { type: 'json_schema', schema: REPLY_SCHEMA } as any,
      },
      system: [
        { type: 'text', text: INSTRUCTIONS },
        { type: 'text', text: `${LUMIO_FACTS}\n\n${known}` },
        { type: 'text', text: `Today is ${new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10)} (East Africa Time).\n${who}\n${pageNote ? `\n${pageNote}` : `They are on ${page === 'campaign_form' ? 'the campaign form' : 'a Lumio screen'}; no campaign is open.`}` },
      ],
      tools: TOOLS as any,
      // Last round: no more lookups, answer with what's been found.
      tool_choice: (last ? { type: 'none' } : { type: 'auto' }) as any,
      messages: [...history, { role: 'user', content: text }, ...turn],
    })
    turn.push({ role: 'assistant', content: response.content })
    if (response.stop_reason !== 'tool_use') break
    const calls = response.content.filter((b: any) => b.type === 'tool_use') as any[]
    const results = await Promise.all(calls.map(async (c) => {
      lookups++
      const r = await runTool(userDb, c.name, c.input)
      return { type: 'tool_result', tool_use_id: c.id, content: r.text, ...(r.error ? { is_error: true } : {}) }
    }))
    turn.push({ role: 'user', content: results })
    }
    reply = parseReply(response)
    if (page !== 'campaign_form' || !isAdmin) reply.use = null
    if (!reply.answer) throw new Error('empty answer')
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) console.log('[ask-lumio] rate limited')
    else if (e instanceof Anthropic.APIError) console.log(`[ask-lumio] API error ${e.status}: ${e.message}`)
    else console.log('[ask-lumio] failed:', (e as Error).message)
    // Nothing is saved, so a failed answer doesn't use up a question.
    return json({ error: 'Ask Lumio is busy right now. Please try again in a minute.' }, 502)
  }

  // Save the question and the answer (a new chat is created only now, once there's an answer).
  if (!chatId) {
    const { data: chat, error } = await db.from('ask_lumio_chats')
      .insert({ user_id: user.id, title: text.slice(0, 80) }).select('id').single()
    if (error) console.log('[ask-lumio] chat create failed', error.message)
    chatId = chat?.id ?? null
  } else {
    await db.from('ask_lumio_chats').update({ updated_at: new Date().toISOString() }).eq('id', chatId)
  }
  if (chatId) {
    const { error } = await db.from('ask_lumio_messages').insert([
      { chat_id: chatId, user_id: user.id, role: 'user', text, page },
      { chat_id: chatId, user_id: user.id, role: 'assistant', text: reply.answer, use_text: reply.use, content: { turn }, page },
    ])
    if (error) console.log('[ask-lumio] save failed', error.message)
  }

  console.log(`[ask-lumio] ${isAdmin ? 'admin' : 'mom'} ${user.id} chat ${chatId} (${page}), ${lookups} lookups in ${Math.round((Date.now() - started) / 1000)}s, last usage`, JSON.stringify(response.usage))
  return json({ chatId, reply, remaining: Math.max(0, limit - (usedToday ?? 0) - 1) })
})
