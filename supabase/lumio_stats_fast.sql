-- Fast Lumio video numbers for Lumio Admin (Dashboard, Reports). Run 16 Dec 2026.
-- post_stats_as_of() is slow for admins: post_daily_stats' row security re-checks
-- the admin's rights (4-5 lookups) for every one of ~35k rows. This asks only for
-- the given Lumio video ids and checks the admin's country/brand rights once per
-- mom - the same rule as the table's policy (is_admin() and can_manage(country, brand)).
create or replace function public.lumio_stats_as_of(p_ids text[], p_day date default current_date)
returns table (post_id text, user_id uuid, platform text, url text, views bigint, likes bigint, comments bigint, shares bigint, published_at timestamptz, snapshot_date date)
language sql stable security definer set search_path = public as $$
  with allowed as (
    select p.id from public.profiles p
    where public.is_admin() and public.can_manage(p.country, p.brand)
  )
  select distinct on (s.platform, s.post_id) s.post_id, s.user_id, s.platform, s.url, s.views, s.likes, s.comments, s.shares, s.published_at, s.snapshot_date
  from public.post_daily_stats s join allowed a on a.id = s.user_id
  where s.post_id = any(p_ids) and s.snapshot_date <= p_day
  order by s.platform, s.post_id, s.snapshot_date desc
$$;
revoke all on function public.lumio_stats_as_of(text[], date) from public, anon;
grant execute on function public.lumio_stats_as_of(text[], date) to authenticated;
