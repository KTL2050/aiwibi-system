-- Fill missed days in post_daily_stats (17 Dec 2026)
-- The nightly daily-snapshot job lost rows two ways in December:
--   • a batch with the same post twice (one creator with two Lumio accounts on
--     the same Instagram/TikTok) was refused whole — fixed in daily-snapshot v8;
--   • its catch-up step, which turns the saved daily PostPeer copies
--     (analytics_cache, account:<id>:<YYYY-MM-DD>) into rows, stops before
--     finishing, so the gaps were never filled.
-- This does that catch-up once, in the database: it builds rows from every
-- saved daily copy before today, the same way the job does, and only ADDS rows
-- that are missing — existing rows are never changed (on conflict do nothing).
-- Dry run on 17 Dec: about 11,900 rows to add, 1–16 Dec (11 Dec had none).
--
-- Run once in the Supabase SQL editor. Safe to run again: a second run adds 0.

insert into public.post_daily_stats
  (snapshot_date, platform, post_id, user_id, account_id, url,
   views, likes, comments, shares, reach, saves, avg_watch_time, skip_rate, published_at)
select distinct on (d.snap, sa.platform, d.pid)
  d.snap, sa.platform, d.pid, sa.user_id, sa.postpeer_account_id, d.url,
  (d.x->'aggregated'->>'views')::numeric::bigint,
  (d.x->'aggregated'->>'likes')::numeric::bigint,
  (d.x->'aggregated'->>'comments')::numeric::bigint,
  (d.x->'aggregated'->>'shares')::numeric::bigint,
  coalesce(d.x->'aggregated'->>'reach', d.x->'platforms'->0->'metrics'->>'reach')::numeric::bigint,
  coalesce(d.x->'aggregated'->>'saves', d.x->'platforms'->0->'metrics'->>'saves')::numeric::bigint,
  (d.x->'platforms'->0->'metrics'->>'avgWatchTime')::numeric,
  (d.x->'platforms'->0->'metrics'->>'skipRate')::numeric,
  (d.x->>'publishedAt')::timestamptz
from (
  select substring(c.cache_key from '^account:(.+):\d{4}-\d{2}-\d{2}$') as acc,
         substring(c.cache_key from '(\d{4}-\d{2}-\d{2})$')::date as snap,
         x,
         x->'platforms'->0->>'platformPostUrl' as url,
         -- same post id rule as the job: TikTok number, Instagram code, else the link
         coalesce(substring(x->'platforms'->0->>'platformPostUrl' from '/(?:video|photo)/(\d+)'),
                  substring(x->'platforms'->0->>'platformPostUrl' from '/(?:p|reel)/([A-Za-z0-9_-]+)'),
                  nullif(lower(regexp_replace(split_part(x->'platforms'->0->>'platformPostUrl', '?', 1), '/$', '')), '')) as pid
  from public.analytics_cache c, jsonb_array_elements(c.payload->'posts') x
  where c.cache_key ~ '^account:.+:\d{4}-\d{2}-\d{2}$'
    and c.payload->>'success' = 'true'
) d
join public.social_accounts sa on sa.postpeer_account_id = d.acc
where d.snap < current_date and d.pid is not null
order by d.snap, sa.platform, d.pid
on conflict (snapshot_date, platform, post_id) do nothing;
