-- Instagram-only extra numbers; TikTok rows stay empty.
-- Run once in the Supabase SQL editor BEFORE deploying daily-snapshot,
-- postpeer-get-analytics and postpeer-get-all-analytics.
alter table public.post_daily_stats
  add column if not exists reach bigint,
  add column if not exists saves bigint,
  add column if not exists avg_watch_time numeric,   -- seconds
  add column if not exists skip_rate numeric;        -- percent, e.g. 51.8
