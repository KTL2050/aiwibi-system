-- Super Moms: save each creator's @username and profile photo from PostPeer.
-- Run ONCE in the Supabase SQL editor BEFORE redeploying daily-snapshot and
-- postpeer-sync-accounts (they start writing these columns once redeployed).
-- Admin read access to social_accounts is unchanged.
alter table public.social_accounts
  add column if not exists display_name text,
  add column if not exists avatar_url  text;
