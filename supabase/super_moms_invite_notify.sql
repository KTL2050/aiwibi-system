-- Super Moms: tell a creator when she is invited to a campaign.
--
-- Two moments send the notification:
--   1. An admin adds an invitation to a campaign that is already live.
--   2. A draft campaign goes live: everyone already invited to it is told then.
-- Draft campaigns stay quiet, so admins can prepare invitations before publishing.
--
-- The link uses the ".html" style the Lumio bell accepts; _redirects sends
-- sm-brief.html?id=… to /sm/brief/?id=…
--
-- Run after super_moms.sql. Safe to run again.

create or replace function public.sm_notify_invitation(p_invitation uuid)
returns void language plpgsql security definer set search_path = public as $$
declare inv public.sm_invitations; c public.sm_campaigns;
begin
  select * into inv from public.sm_invitations where id = p_invitation;
  select * into c from public.sm_campaigns where id = inv.campaign_id;
  if inv.id is null or c.status <> 'live' or inv.status <> 'invited' then return; end if;
  insert into public.notifications (user_id, kind, title, body, link)
  values (inv.user_id, 'sm_invited',
          'New paid campaign: ' || c.name,
          coalesce(c.product || ' · ', '') || 'earn ' || c.currency || ' ' || to_char(c.fee, 'FM999,999,999')
            || ' + bonus up to ' || c.currency || ' ' || to_char(c.max_bonus, 'FM999,999,999'),
          'sm-brief.html?id=' || inv.id);
end $$;

-- Only the triggers below call it.
revoke execute on function public.sm_notify_invitation(uuid) from public, anon, authenticated;

create or replace function public.trg_sm_invitation_added()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.sm_notify_invitation(new.id);
  return new;
end $$;

drop trigger if exists sm_invitation_added on public.sm_invitations;
create trigger sm_invitation_added after insert on public.sm_invitations
  for each row execute function public.trg_sm_invitation_added();

create or replace function public.trg_sm_campaign_live()
returns trigger language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if new.status = 'live' and old.status is distinct from 'live' then
    for r in select id from public.sm_invitations where campaign_id = new.id and status = 'invited' loop
      perform public.sm_notify_invitation(r.id);
    end loop;
  end if;
  return new;
end $$;

drop trigger if exists sm_campaign_live on public.sm_campaigns;
create trigger sm_campaign_live after update of status on public.sm_campaigns
  for each row execute function public.trg_sm_campaign_live();
