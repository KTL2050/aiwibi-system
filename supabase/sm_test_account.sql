-- =====================================================================
-- Super Moms: a test account that is in every campaign, in any country,
-- and is left out of real numbers.
--
-- · sm_members.is_test marks a test account (DENIS RENEV).
-- · Every campaign, existing and new, in any country, invites the test
--   account automatically. A live campaign sends it the usual
--   "New paid campaign" notification (existing trigger).
-- · Its invitations and payments are tagged is_test, so the admin pages
--   leave them out of campaign counts, Payments and Reports.
-- Safe to run more than once.
-- =====================================================================

-- 1. The test flags
alter table public.sm_members     add column if not exists is_test boolean not null default false;
alter table public.sm_invitations add column if not exists is_test boolean not null default false;
alter table public.sm_payments    add column if not exists is_test boolean not null default false;

-- 2. DENIS RENEV is the test account
update public.sm_members set is_test = true where user_id = '0449c528-6d28-4cf3-a34a-9b6447d6c02e';

-- 3. Tag a test account's invitations and payments as they are created
create or replace function public.trg_sm_invitation_test_tag()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.is_test := exists (select 1 from public.sm_members m where m.user_id = new.user_id and m.is_test);
  return new;
end $$;
drop trigger if exists sm_invitation_test_tag on public.sm_invitations;
create trigger sm_invitation_test_tag before insert on public.sm_invitations
  for each row execute function public.trg_sm_invitation_test_tag();

create or replace function public.trg_sm_payment_test_tag()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.is_test := coalesce((select i.is_test from public.sm_invitations i where i.id = new.invitation_id), false);
  return new;
end $$;
drop trigger if exists sm_payment_test_tag on public.sm_payments;
create trigger sm_payment_test_tag before insert on public.sm_payments
  for each row execute function public.trg_sm_payment_test_tag();

-- 4. Every new campaign invites the test account(s), whatever the country
create or replace function public.trg_sm_campaign_invite_test()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.sm_invitations (campaign_id, user_id)
  select new.id, m.user_id from public.sm_members m
   where m.is_test and m.level = 'super_mom'
  on conflict (campaign_id, user_id) do nothing;
  return new;
end $$;
drop trigger if exists sm_campaign_invite_test on public.sm_campaigns;
create trigger sm_campaign_invite_test after insert on public.sm_campaigns
  for each row execute function public.trg_sm_campaign_invite_test();

-- 5. Existing campaigns that haven't ended: invite the test account now
insert into public.sm_invitations (campaign_id, user_id)
select c.id, m.user_id
  from public.sm_campaigns c cross join public.sm_members m
 where c.status <> 'ended' and m.is_test and m.level = 'super_mom'
on conflict (campaign_id, user_id) do nothing;

-- 6. Tag anything the test account already had
update public.sm_invitations i set is_test = true
  from public.sm_members m where m.user_id = i.user_id and m.is_test and not i.is_test;
update public.sm_payments p set is_test = true
  from public.sm_invitations i where i.id = p.invitation_id and i.is_test and not p.is_test;

-- Check: the test account, and one test invitation per campaign that hasn't ended
select p.full_name, c.name as campaign, c.country, i.status, i.is_test
  from public.sm_invitations i
  join public.profiles p on p.id = i.user_id
  join public.sm_campaigns c on c.id = i.campaign_id
 where i.is_test
 order by c.created_at;
