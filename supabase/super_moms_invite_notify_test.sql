-- Safe test for super_moms_invite_notify.sql
-- Everything runs in one block that ends with an error on purpose,
-- so Postgres cancels (rolls back) every row it made. Nothing is kept.
-- The "error" message IS the result: read the numbers in it.

do $$
declare
  m uuid; b text; c1 uuid; c2 uuid;
  n1 int; n2 int; n3 int; can_call boolean;
begin
  select id, brand into m, b from public.profiles where role = 'mother' and country = 'uganda' limit 1;
  insert into public.sm_members (user_id) values (m) on conflict (user_id) do nothing;

  -- 1. Invitation to a LIVE campaign -> 1 notification
  insert into public.sm_campaigns (name, hashtag, tier, fee, max_bonus, country, brand, status)
  values ('TEST live campaign', '#SmTest', 'short', 25000, 125000, 'uganda', b, 'live') returning id into c1;
  insert into public.sm_invitations (campaign_id, user_id) values (c1, m);
  select count(*) into n1 from public.notifications where user_id = m and kind = 'sm_invited';

  -- 2. Invitation to a DRAFT campaign -> no new notification
  insert into public.sm_campaigns (name, hashtag, tier, fee, max_bonus, country, brand, status)
  values ('TEST draft campaign', '#SmTest', 'short', 25000, 125000, 'uganda', b, 'draft') returning id into c2;
  insert into public.sm_invitations (campaign_id, user_id) values (c2, m);
  select count(*) into n2 from public.notifications where user_id = m and kind = 'sm_invited';

  -- 3. Draft goes live -> 1 more notification
  update public.sm_campaigns set status = 'live' where id = c2;
  select count(*) into n3 from public.notifications where user_id = m and kind = 'sm_invited';

  -- 4. Logged-in users must not be able to send these themselves
  can_call := has_function_privilege('authenticated', 'public.sm_notify_invitation(uuid)', 'execute');

  raise exception 'TEST RESULT (all rolled back): live invite=% (expect 1) | draft invite=% (expect 1) | draft went live=% (expect 2) | users can call notify=% (expect false)',
    n1, n2, n3, can_call;
end $$;
