-- =====================================================================
-- Ask Lumio: read-only lookups into Lumio's own data
--
-- The ask-lumio function calls these AS THE PERSON ASKING (their own sign-in),
-- so each person sees exactly what the app already lets them see:
--   · admins: creators, videos, campaigns, payments and rewards in their own
--     countries and brands (the same is_admin() + can_manage() rules as the
--     admin pages),
--   · Super Moms: only their own rows, plus ask_lumio_top_videos_anon (other
--     creators' videos with no names or links, for ideas).
-- Also: aiwibi_products, the products from Aiwibi's public shops (section 7).
-- Never returned: mobile money numbers, phone numbers, emails, payment
-- references. Test accounts are left out (except your own rows).
--
-- Points follow the app: 100 per Lumio video, minus points spent on rewards
-- that weren't cancelled. Views are the newest numbers the nightly job saved.
--
-- Safe to run more than once.
-- =====================================================================

-- The id a video link points at: TikTok's video number or Instagram's post code
-- (same as postKey() in the app).
create or replace function public.ask_lumio_post_key(u text)
returns text language sql immutable as $$
  select coalesce(
    substring(u from 'tiktok\.com/.*/(?:video|photo)/(\d+)'),
    substring(u from 'instagram\.com/(?:p|reel|reels|tv)/([A-Za-z0-9_-]+)'))
$$;

-- Creators the caller may see: themself, and (admins) creators in their countries + brands.
-- Test accounts are left out unless it's the caller's own.
create or replace function public.ask_lumio_visible_creators()
returns table (id uuid, full_name text, country text, brand text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.full_name, p.country, p.brand, p.created_at
    from public.profiles p
   where (p.id = auth.uid()
          or (public.is_admin() and public.can_manage(p.country, p.brand)
              and coalesce(p.role, 'mother') not in ('admin', 'superadmin')))
     and (p.id = auth.uid() or not exists (select 1 from public.sm_members m where m.user_id = p.id and m.is_test))
$$;

-- Lumio videos (submitted on Lumio or found by hashtag), one row per video, with
-- the creator and the post's id.
create or replace function public.ask_lumio_video_keys()
returns table (user_id uuid, post_key text, video_url text, caption text, submitted_at timestamptz, campaign_id uuid)
language sql stable security definer set search_path = public as $$
  select distinct on (sc.user_id, k.key)
         sc.user_id, k.key, sc.video_url, sc.caption, sc.submitted_at, sc.campaign_id
    from public.submitted_content sc
    join public.ask_lumio_visible_creators() v on v.id = sc.user_id
    left join public.resolved_urls r on r.raw_url = sc.video_url
    cross join lateral (select coalesce(nullif(sc.post_key, ''),
                                        public.ask_lumio_post_key(sc.video_url),
                                        public.ask_lumio_post_key(r.resolved_url)) as key) k
   where k.key is not null
   order by sc.user_id, k.key, sc.submitted_at
$$;

-- 1. Videos and how they're doing.
--    p_sort: views | likes | comments | shares | gained (views gained in the last p_gain_days) | newest
create or replace function public.ask_lumio_videos(
  p_country text default null, p_brand text default null, p_creator text default null,
  p_from date default null, p_to date default null, p_gain_days int default 30,
  p_sort text default 'views', p_limit int default 15)
returns table (creator text, country text, brand text, platform text, url text, caption text,
               published date, views bigint, likes bigint, comments bigint, shares bigint, views_gained bigint)
language sql stable security definer set search_path = public as $$
  with vids as (
    select k.*, v.full_name, v.country, v.brand
      from public.ask_lumio_video_keys() k
      join public.ask_lumio_visible_creators() v on v.id = k.user_id
     where (p_country is null or v.country = lower(p_country))
       and (p_brand is null or v.brand = lower(p_brand))
       and (p_creator is null or v.full_name ilike '%' || p_creator || '%')
  ),
  now_s as (
    select distinct on (s.user_id, s.post_id) s.user_id, s.post_id, s.platform, s.url, s.views, s.likes, s.comments, s.shares, s.published_at
      from public.post_daily_stats s join vids on vids.user_id = s.user_id and vids.post_key = s.post_id
     order by s.user_id, s.post_id, s.snapshot_date desc
  ),
  then_s as (
    select distinct on (s.user_id, s.post_id) s.user_id, s.post_id, s.views
      from public.post_daily_stats s join vids on vids.user_id = s.user_id and vids.post_key = s.post_id
     where s.snapshot_date <= current_date - greatest(1, least(coalesce(p_gain_days, 30), 365))
     order by s.user_id, s.post_id, s.snapshot_date desc
  )
  select vids.full_name, vids.country, vids.brand, n.platform, coalesce(n.url, vids.video_url),
         left(coalesce(vids.caption, ''), 300),
         coalesce(n.published_at, vids.submitted_at)::date,
         coalesce(n.views, 0), coalesce(n.likes, 0), coalesce(n.comments, 0), coalesce(n.shares, 0),
         coalesce(n.views, 0) - coalesce(t.views, 0)
    from vids
    left join now_s n on n.user_id = vids.user_id and n.post_id = vids.post_key
    left join then_s t on t.user_id = vids.user_id and t.post_id = vids.post_key
   where (p_from is null or coalesce(n.published_at, vids.submitted_at)::date >= p_from)
     and (p_to is null or coalesce(n.published_at, vids.submitted_at)::date <= p_to)
   order by case p_sort
              when 'likes' then coalesce(n.likes, 0)
              when 'comments' then coalesce(n.comments, 0)
              when 'shares' then coalesce(n.shares, 0)
              when 'gained' then coalesce(n.views, 0) - coalesce(t.views, 0)
              when 'newest' then extract(epoch from coalesce(n.published_at, vids.submitted_at))::bigint
              else coalesce(n.views, 0) end desc nulls last
   limit greatest(1, least(coalesce(p_limit, 15), 50))
$$;

-- 2. Creators: videos, views, points, tier, accounts, Super Mom or not.
--    p_sort: views | videos | gained | points | recent (newest video first) | quiet (longest without a video first)
create or replace function public.ask_lumio_creators(
  p_country text default null, p_brand text default null, p_creator text default null,
  p_sort text default 'views', p_limit int default 20)
returns table (creator text, country text, brand text, joined date, super_mom boolean, accounts text,
               lumio_videos bigint, last_video date, views bigint, views_gained_30d bigint,
               points bigint, tier text)
language sql stable security definer set search_path = public as $$
  with cr as (
    select * from public.ask_lumio_visible_creators() v
     where (p_country is null or v.country = lower(p_country))
       and (p_brand is null or v.brand = lower(p_brand))
       and (p_creator is null or v.full_name ilike '%' || p_creator || '%')
  ),
  keys as (select k.* from public.ask_lumio_video_keys() k join cr on cr.id = k.user_id),
  now_s as (
    select distinct on (s.user_id, s.post_id) s.user_id, s.views
      from public.post_daily_stats s join keys on keys.user_id = s.user_id and keys.post_key = s.post_id
     order by s.user_id, s.post_id, s.snapshot_date desc
  ),
  then_s as (
    select distinct on (s.user_id, s.post_id) s.user_id, s.views
      from public.post_daily_stats s join keys on keys.user_id = s.user_id and keys.post_key = s.post_id
     where s.snapshot_date <= current_date - 30
     order by s.user_id, s.post_id, s.snapshot_date desc
  ),
  per as (
    select cr.id,
           (select count(distinct lower(regexp_replace(split_part(sc.video_url, '?', 1), '/+$', '')))
              from public.submitted_content sc where sc.user_id = cr.id and sc.video_url is not null) as vids,
           (select max(sc.submitted_at) from public.submitted_content sc where sc.user_id = cr.id) as last_at,
           (select coalesce(sum(n.views), 0) from now_s n where n.user_id = cr.id) as views,
           (select coalesce(sum(t.views), 0) from then_s t where t.user_id = cr.id) as views_then,
           (select coalesce(sum(r.points_cost), 0) from public.reward_redemptions r
             where r.user_id = cr.id and coalesce(r.status, '') <> 'Cancelled') as spent
      from cr
  )
  select cr.full_name, cr.country, cr.brand, cr.created_at::date,
         exists (select 1 from public.sm_members m where m.user_id = cr.id and m.level = 'super_mom'),
         (select string_agg(sa.platform || coalesce(' (' || nullif(sa.auth_status, 'active') || ')', ''), ', ' order by sa.platform)
            from public.social_accounts sa where sa.user_id = cr.id and sa.postpeer_account_id is not null),
         per.vids, per.last_at::date, per.views, per.views - per.views_then,
         greatest(0, per.vids * 100 - per.spent)::bigint,
         (select t.name from public.tiers t
           where t.country = cr.country and t.brand = cr.brand and t.min_points <= greatest(0, per.vids * 100 - per.spent)
           order by t.min_points desc limit 1)
    from cr join per on per.id = cr.id
   order by case p_sort
              when 'videos' then per.vids
              when 'gained' then per.views - per.views_then
              when 'points' then greatest(0, per.vids * 100 - per.spent)
              when 'recent' then coalesce(extract(epoch from per.last_at), 0)::bigint
              when 'quiet' then -coalesce(extract(epoch from per.last_at), 0)::bigint
              else per.views end desc nulls last
   limit greatest(1, least(coalesce(p_limit, 20), 100))
$$;

-- 3. Super Moms campaigns: one row per invited mom (or one row for a campaign with nobody invited).
--    Runs with the caller's own access rules (security invoker).
create or replace function public.ask_lumio_campaigns(
  p_country text default null, p_brand text default null, p_status text default null, p_campaign text default null)
returns table (campaign text, campaign_status text, country text, brand text, platform text, hashtag text,
               currency text, fee numeric, max_bonus numeric, post_deadline date, bonus_days int,
               mom text, mom_status text, invited date, drafts_sent bigint, last_draft text,
               posted date, post_url text, post_views bigint, post_likes bigint, bonus_ends date)
language sql stable security invoker set search_path = public as $$
  select c.name, c.status, c.country, c.brand, c.platform, c.hashtag,
         c.currency, c.fee, c.max_bonus, c.post_deadline, c.bonus_days,
         p.full_name, i.status, i.invited_at::date,
         (select count(*) from public.sm_drafts d where d.invitation_id = i.id),
         (select coalesce(d.decision, 'waiting for review') || ' (version ' || d.version || ', sent ' || d.submitted_at::date || ')'
            from public.sm_drafts d where d.invitation_id = i.id order by d.version desc limit 1),
         i.posted_at::date, i.post_url,
         (select s.views from public.post_daily_stats s where s.post_id = i.post_id and s.user_id = i.user_id order by s.snapshot_date desc limit 1),
         (select s.likes from public.post_daily_stats s where s.post_id = i.post_id and s.user_id = i.user_id order by s.snapshot_date desc limit 1),
         i.bonus_locks_at::date
    from public.sm_campaigns c
    left join public.sm_invitations i on i.campaign_id = c.id and (not i.is_test or i.user_id = auth.uid())
    left join public.profiles p on p.id = i.user_id
   where (p_country is null or c.country = lower(p_country))
     and (p_brand is null or c.brand = lower(p_brand))
     and (p_status is null or c.status = lower(p_status))
     and (p_campaign is null or c.name ilike '%' || p_campaign || '%')
     and (i.id is not null or public.is_admin())
   order by c.created_at desc, i.invited_at
   limit 200
$$;

-- 4. Super Moms payments: fees and bonuses (no mobile money numbers or references).
create or replace function public.ask_lumio_payments(
  p_country text default null, p_brand text default null, p_status text default null)
returns table (mom text, campaign text, country text, brand text, kind text, amount numeric, currency text,
               points numeric, status text, due date, paid date)
language sql stable security invoker set search_path = public as $$
  select p.full_name, c.name, c.country, c.brand, pay.kind, pay.amount, pay.currency,
         pay.points, pay.status, pay.due_date, pay.paid_at::date
    from public.sm_payments pay
    join public.sm_invitations i on i.id = pay.invitation_id
    join public.sm_campaigns c on c.id = i.campaign_id
    left join public.profiles p on p.id = pay.user_id
   where (not pay.is_test or pay.user_id = auth.uid())
     and (p_country is null or c.country = lower(p_country))
     and (p_brand is null or c.brand = lower(p_brand))
     and (p_status is null or pay.status = lower(p_status))
   order by coalesce(pay.paid_at::date, pay.due_date) desc nulls last
   limit 200
$$;

-- 5. Reward requests (no tracking numbers).
create or replace function public.ask_lumio_reward_requests(
  p_country text default null, p_brand text default null, p_status text default null)
returns table (creator text, country text, brand text, reward text, points int, status text, requested date)
language sql stable security invoker set search_path = public as $$
  select p.full_name, p.country, p.brand, r.reward_title, r.points_cost::int, r.status, r.redeemed_at::date
    from public.reward_redemptions r
    left join public.profiles p on p.id = r.user_id
   where (p_country is null or p.country = lower(p_country))
     and (p_brand is null or p.brand = lower(p_brand))
     and (p_status is null or r.status ilike p_status)
     and (r.user_id = auth.uid() or not exists (select 1 from public.sm_members m where m.user_id = r.user_id and m.is_test))
   order by r.redeemed_at desc
   limit 200
$$;

-- 6. For Super Moms: the best Lumio videos in her country + brand, for ideas.
--    Captions and numbers only: no names, no links.
create or replace function public.ask_lumio_top_videos_anon(p_days int default 60, p_limit int default 10)
returns table (platform text, caption text, published date, views bigint, likes bigint, comments bigint, shares bigint)
language sql stable security definer set search_path = public as $$
  with me as (select country, brand from public.profiles where id = auth.uid()),
  creators as (
    select p.id from public.profiles p, me
     where p.country = me.country and p.brand = me.brand
       and coalesce(p.role, 'mother') not in ('admin', 'superadmin')
       and not exists (select 1 from public.sm_members m where m.user_id = p.id and m.is_test)
  ),
  keys as (
    select distinct on (sc.user_id, k.key) sc.user_id, k.key, sc.caption
      from public.submitted_content sc
      join creators c on c.id = sc.user_id
      left join public.resolved_urls r on r.raw_url = sc.video_url
      cross join lateral (select coalesce(nullif(sc.post_key, ''), public.ask_lumio_post_key(sc.video_url), public.ask_lumio_post_key(r.resolved_url)) as key) k
     where k.key is not null
     order by sc.user_id, k.key, sc.submitted_at
  ),
  now_s as (
    select distinct on (s.user_id, s.post_id) s.user_id, s.post_id, s.platform, s.views, s.likes, s.comments, s.shares, s.published_at
      from public.post_daily_stats s join keys on keys.user_id = s.user_id and keys.key = s.post_id
     order by s.user_id, s.post_id, s.snapshot_date desc
  )
  select n.platform, left(coalesce(keys.caption, ''), 300), n.published_at::date, n.views, n.likes, n.comments, n.shares
    from now_s n join keys on keys.user_id = n.user_id and keys.key = n.post_id
   where (public.is_admin() or public.sm_is_super_mom())
     and n.published_at >= now() - make_interval(days => greatest(1, least(coalesce(p_days, 60), 365)))
   order by n.views desc nulls last
   limit greatest(1, least(coalesce(p_limit, 10), 25))
$$;

-- 7. Aiwibi's products, read every Monday from the public shops by idea-trends:
--    aiwibi-uganda.com (uganda, UGX), aiwibi.ke (kenya, KES), aiwibi.com (global, no prices).
--    Public shop information, so every signed-in person may read it; only the
--    function (secret key) writes it.
create table if not exists public.aiwibi_products (
  shop         text not null,
  handle       text not null,
  country      text not null,             -- uganda, kenya or global
  title        text not null,
  product_type text,
  tags         text,
  description  text,
  options      text,                      -- e.g. "Size: S, M, L"
  price_min    numeric,
  price_max    numeric,
  currency     text,
  available    boolean not null default true,
  url          text,
  updated_at   timestamptz not null default now(),
  primary key (shop, handle)
);
alter table public.aiwibi_products enable row level security;
drop policy if exists aiwibi_products_read on public.aiwibi_products;
create policy aiwibi_products_read on public.aiwibi_products for select to authenticated using (true);
revoke all on public.aiwibi_products from anon;
grant select on public.aiwibi_products to authenticated;

create or replace function public.ask_lumio_products(p_search text default null, p_country text default null, p_limit int default 15)
returns table (title text, country text, product_type text, options text, price text, available boolean, description text, url text, as_of date)
language sql stable security invoker set search_path = public as $$
  select a.title, a.country, a.product_type, a.options,
         case when a.price_min is null then null
              when a.price_min = a.price_max then a.currency || ' ' || to_char(a.price_min, 'FM999,999,990.##')
              else a.currency || ' ' || to_char(a.price_min, 'FM999,999,990.##') || ' to ' || to_char(a.price_max, 'FM999,999,990.##') end,
         a.available, left(a.description, 500), a.url, a.updated_at::date
    from public.aiwibi_products a
   where (p_country is null or a.country in (lower(p_country), 'global'))
     and (p_search is null or a.title ilike '%' || p_search || '%' or a.product_type ilike '%' || p_search || '%'
          or a.tags ilike '%' || p_search || '%' or a.description ilike '%' || p_search || '%')
   order by (a.title ilike '%' || coalesce(p_search, '') || '%') desc, a.country, a.title
   limit greatest(1, least(coalesce(p_limit, 15), 40))
$$;

-- Only signed-in people may call them; the function bodies decide what each sees.
revoke all on function public.ask_lumio_visible_creators() from public, anon;
revoke all on function public.ask_lumio_video_keys() from public, anon;
revoke all on function public.ask_lumio_videos(text, text, text, date, date, int, text, int) from public, anon;
revoke all on function public.ask_lumio_creators(text, text, text, text, int) from public, anon;
revoke all on function public.ask_lumio_campaigns(text, text, text, text) from public, anon;
revoke all on function public.ask_lumio_payments(text, text, text) from public, anon;
revoke all on function public.ask_lumio_reward_requests(text, text, text) from public, anon;
revoke all on function public.ask_lumio_top_videos_anon(int, int) from public, anon;
revoke all on function public.ask_lumio_products(text, text, int) from public, anon;
grant execute on function public.ask_lumio_visible_creators() to authenticated;
grant execute on function public.ask_lumio_video_keys() to authenticated;
grant execute on function public.ask_lumio_videos(text, text, text, date, date, int, text, int) to authenticated;
grant execute on function public.ask_lumio_creators(text, text, text, text, int) to authenticated;
grant execute on function public.ask_lumio_campaigns(text, text, text, text) to authenticated;
grant execute on function public.ask_lumio_payments(text, text, text) to authenticated;
grant execute on function public.ask_lumio_reward_requests(text, text, text) to authenticated;
grant execute on function public.ask_lumio_top_videos_anon(int, int) to authenticated;
grant execute on function public.ask_lumio_products(text, text, int) to authenticated;

-- Check: 10 functions, none callable by signed-out visitors (anon_can = false)
select proname, prosecdef as runs_as_owner,
       has_function_privilege('anon', oid, 'execute') as anon_can
  from pg_proc where proname like 'ask_lumio_%' order by proname;
