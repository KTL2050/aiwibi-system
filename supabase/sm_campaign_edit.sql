-- =====================================================================
-- Super Moms: tell moms when an admin edits a campaign they said yes to
--
-- Called by the admin's Edit campaign page right after saving.
-- Notifies every mom who accepted the campaign and hasn't dropped out
-- (accepted, filming, draft sent, changes asked, approved, posted, bonus).
-- Moms still on "invited" aren't notified: they'll read the new brief
-- when they open the invitation.
-- Safe to run more than once.
-- =====================================================================

create or replace function public.sm_campaign_updated(p_campaign uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare c public.sm_campaigns; n integer;
begin
  select * into c from public.sm_campaigns where id = p_campaign;
  if c.id is null or not (public.is_admin() and public.can_manage(c.country, c.brand)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if c.status <> 'live' then return 0; end if;  -- drafts: no mom can see it yet

  insert into public.notifications (user_id, kind, title, body, link)
  select i.user_id, 'sm_campaign_updated', c.name || ' was updated',
         'Check the brief again before you film or post.',
         'sm-brief.html?id=' || i.id
    from public.sm_invitations i
   where i.campaign_id = c.id
     and i.status not in ('invited', 'declined', 'cancelled');
  get diagnostics n = row_count;
  return n;
end $$;

revoke execute on function public.sm_campaign_updated(uuid) from public, anon;
grant execute on function public.sm_campaign_updated(uuid) to authenticated;

-- Check: should show one row, sm_campaign_updated, security definer = true
select proname, prosecdef from pg_proc where proname = 'sm_campaign_updated';
