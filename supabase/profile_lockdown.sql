-- Block logged-in users from giving themselves admin rights or moving country/brand.
-- Edge functions (service role) and the SQL editor are not affected.
create or replace function public.trg_profiles_lockdown()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') <> 'authenticated' then
    return new;
  end if;
  if new.id is distinct from old.id
     or new.role is distinct from old.role
     or new.admin_countries is distinct from old.admin_countries
     or new.admin_brands is distinct from old.admin_brands
     or new.postpeer_profile_id is distinct from old.postpeer_profile_id then
    raise exception 'Not allowed to change these profile fields' using errcode = '42501';
  end if;
  if old.country is not null and new.country is distinct from old.country then
    raise exception 'Country is already set' using errcode = '42501';
  end if;
  if old.brand is not null and new.brand is distinct from old.brand then
    raise exception 'Brand is already set' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists profiles_lockdown on public.profiles;
create trigger profiles_lockdown
  before update on public.profiles
  for each row execute function public.trg_profiles_lockdown();
