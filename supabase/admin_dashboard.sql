-- Admin Dashboard (16 Dec 2026)
-- The newest numbers Lumio has for every tracked video, as of a given day.
-- The nightly snapshot only refreshes recent videos, so older videos keep the
-- numbers from the last night they were checked; this picks that latest row.
--
-- Read-only. "security invoker" means it runs as the person asking, so the
-- existing post_daily_stats rules still apply: an admin only gets the creators
-- in their own brands and countries, a creator only her own videos.
--
-- Used by the Lumio Admin Dashboard (/sm/admin/): today's numbers, and the
-- numbers 30 days ago for the "last 30 days" change.

create or replace function public.post_stats_as_of(p_day date default current_date)
returns table (
  post_id text,
  user_id uuid,
  platform text,
  url text,
  views bigint,
  likes bigint,
  comments bigint,
  shares bigint,
  published_at timestamptz,
  snapshot_date date
)
language sql
stable
security invoker
set search_path = public
as $$
  select distinct on (s.platform, s.post_id)
         s.post_id, s.user_id, s.platform, s.url,
         s.views, s.likes, s.comments, s.shares,
         s.published_at, s.snapshot_date
  from public.post_daily_stats s
  where s.snapshot_date <= p_day
  order by s.platform, s.post_id, s.snapshot_date desc
$$;

revoke all on function public.post_stats_as_of(date) from public, anon;
grant execute on function public.post_stats_as_of(date) to authenticated;
