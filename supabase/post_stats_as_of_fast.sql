-- Members panel: "Couldn't load her numbers" (18 Dec 2026)
-- The panel timed out (8-second limit for signed-in users) once post_daily_stats
-- grew past ~50,000 rows: the table's security rule ran is_admin / can_manage /
-- country_of / brand_of on EVERY row before this function picked the latest numbers.
-- Same result and the same access rule, but checked once per creator instead of
-- once per row. Run once in the Supabase SQL editor; safe to run again.

create or replace function public.post_stats_as_of(p_day date default current_date)
returns table(post_id text, user_id uuid, platform text, url text, views bigint, likes bigint,
              comments bigint, shares bigint, published_at timestamptz, snapshot_date date)
language sql stable security definer set search_path = public as $$
  select distinct on (s.platform, s.post_id)
         s.post_id, s.user_id, s.platform, s.url, s.views, s.likes, s.comments, s.shares,
         s.published_at, s.snapshot_date
  from public.post_daily_stats s
  where s.snapshot_date <= p_day
    and s.user_id in (            -- same rule as the table's "Read own or own-brand daily stats"
      select p.id from public.profiles p
      where p.id = auth.uid()
         or (public.is_admin() and public.can_manage(p.country, p.brand)))
  order by s.platform, s.post_id, s.snapshot_date desc
$$;

revoke all on function public.post_stats_as_of(date) from public, anon;
grant execute on function public.post_stats_as_of(date) to authenticated;
