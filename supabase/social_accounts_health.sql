-- Connection health per connected account. Saved by daily-snapshot (nightly)
-- and postpeer-sync-accounts (on every connect / reconnect).
-- Run once in the Supabase SQL editor BEFORE deploying those two functions.
alter table public.social_accounts
  add column if not exists auth_status text,            -- 'active' | 'reconnect_required'
  add column if not exists insights_readable boolean,   -- false = stats blocked
  add column if not exists status_reason text,
  add column if not exists status_checked_at timestamptz;
