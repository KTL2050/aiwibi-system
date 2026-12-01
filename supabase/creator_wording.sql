-- supabase/creator_wording.sql
--
-- Lumio is for creators of every kind, not mums only: the notifications the
-- database sends admins now say "creator" instead of "mother".
--   · "New mother joined"        → "New creator joined"
--   · "A mother requested …"     → "A creator requested …"
-- Run once in Supabase (lumio project) → SQL Editor, AFTER brand_separation.sql.
-- Only the wording changes; who gets notified stays the same.

begin;

create or replace function public.trg_notify_redemption_request()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_country text;
  v_brand text;
begin
  select coalesce(nullif(p.full_name, ''), p.email, 'A creator'), p.country, p.brand
    into v_name, v_country, v_brand
  from public.profiles p where p.id = new.user_id;

  perform public.notify_admins(
    v_brand, v_country, 'redemption_request',
    'New reward request',
    coalesce(v_name, 'A creator') || ' requested ' || coalesce(new.reward_title, 'a reward')
      || ' (' || coalesce(new.points_cost, 0) || ' pts).',
    'adminreward.html');
  return new;
exception when others then
  raise warning 'notify redemption request failed: %', sqlerrm;
  return new;
end $$;

create or replace function public.trg_notify_new_mother()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role = 'mother' and old.country is null and new.country is not null then
    perform public.notify_admins(
      new.brand, new.country, 'new_mother',
      'New creator joined',
      coalesce(nullif(new.full_name, ''), new.email, 'A new creator') || ' has joined from '
        || initcap(new.country) || '.',
      'admincont.html');
  end if;
  return new;
exception when others then
  raise warning 'notify new mother failed: %', sqlerrm;
  return new;
end $$;

commit;
