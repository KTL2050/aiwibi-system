-- =====================================================================
-- Super Moms: find a mom's campaign post by its hashtag
--
-- Once her draft is approved, she posts with the campaign hashtag.
-- The nightly job (daily-snapshot) and her "I've posted it, check now"
-- button (sm-find-post) look through her connected account's videos and,
-- when one carries the hashtag, call this function. It does the same as
-- pasting the link (sm_submit_post): marks her Posted, starts the bonus
-- days, makes the fee due in 3 days for an admin to check, and tells the
-- admins. It also tells her the post was found.
--
-- Only the server can call it (service_role); moms and admins can't.
-- Safe to run more than once.
-- =====================================================================

create or replace function public.sm_mark_posted_found(p_invitation uuid, p_url text, p_post_id text default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare inv public.sm_invitations; c public.sm_campaigns;
begin
  select * into inv from public.sm_invitations where id = p_invitation for update;
  if inv.id is null or inv.status <> 'approved' then return false; end if;  -- already posted, or not ready
  if p_url is null or p_url !~* '^https?://' then return false; end if;
  select * into c from public.sm_campaigns where id = inv.campaign_id;

  update public.sm_invitations
     set status = 'posted', post_url = trim(p_url), post_id = nullif(trim(p_post_id), ''), posted_at = now(),
         bonus_locks_at = now() + make_interval(days => c.bonus_days)
   where id = inv.id;

  -- production fee becomes due; an admin checks the post before paying (same as a pasted link)
  insert into public.sm_payments (invitation_id, user_id, kind, amount, currency, status, due_date)
  values (inv.id, inv.user_id, 'fee', c.fee, c.currency, 'due', current_date + 3)
  on conflict (invitation_id, kind) do nothing;

  perform public.notify_admins(c.brand, c.country, 'sm_posted',
    'Super Mom posted',
    coalesce((select full_name from public.profiles where id = inv.user_id), 'A creator') || ' · ' || c.name || ' · found by hashtag · fee due',
    'admin-sm-payments.html');

  insert into public.notifications (user_id, kind, title, body, link)
  values (inv.user_id, 'sm_posted', 'We found your post',
          c.name || ' · ' || c.hashtag || '. Your fee of ' || c.currency || ' ' || to_char(c.fee, 'FM999,999,999')
            || ' is on its way within 3 days.',
          'sm-draft.html?id=' || inv.id);
  return true;
end $$;

revoke execute on function public.sm_mark_posted_found(uuid, text, text) from public, anon, authenticated;
grant execute on function public.sm_mark_posted_found(uuid, text, text) to service_role;

-- Check: should show the function, security definer = true, and that moms can't call it (false)
select proname, prosecdef,
       has_function_privilege('authenticated', 'public.sm_mark_posted_found(uuid,text,text)', 'execute') as moms_can_call
  from pg_proc where proname = 'sm_mark_posted_found';
