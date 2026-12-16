-- Super Moms: welcome a creator the moment she becomes a Super Mom
-- (admin upgrade, or an automatic one later). Not sent again on later edits.
-- The link uses the ".html" style the Lumio bell accepts; _redirects sends
-- sm-home.html to /sm/. Run after super_moms.sql. Safe to run again.
create or replace function public.trg_sm_member_welcome()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.level = 'super_mom' and (tg_op = 'INSERT' or old.level is distinct from 'super_mom') then
    insert into public.notifications (user_id, kind, title, body, link)
    values (new.user_id, 'sm_welcome', 'You''re a Super Mom! ⭐',
            'You can now get paid campaigns from Aiwibi. Open Super Moms to see what''s waiting for you.',
            'sm-home.html');
  end if;
  return new;
end $$;

drop trigger if exists sm_member_welcome on public.sm_members;
create trigger sm_member_welcome after insert or update of level on public.sm_members
  for each row execute function public.trg_sm_member_welcome();
