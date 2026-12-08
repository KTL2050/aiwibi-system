-- Admin access to several (or all) countries and brands.
-- admin_countries / admin_brands: null = the admin's own country/brand (as before);
-- a list = those only; a list containing 'all' = every country/brand, incl. future ones.

-- 1) Columns
alter table public.profiles add column if not exists admin_countries text[];
alter table public.profiles add column if not exists admin_brands    text[];

-- 2) The signed-in user's lists (used by the profile-update rule below)
create or replace function public.app_admin_countries()
returns text[] language sql stable security definer set search_path = public as $$
  select admin_countries from public.profiles where id = auth.uid()
$$;
create or replace function public.app_admin_brands()
returns text[] language sql stable security definer set search_path = public as $$
  select admin_brands from public.profiles where id = auth.uid()
$$;

-- 3) The one access check every admin rule uses
create or replace function public.can_manage(c text, b text)
returns boolean language sql stable security definer set search_path = public as $$
  select case public.app_role()
    when 'superadmin' then true
    when 'admin' then coalesce((
      select ('all' = any(coalesce(p.admin_countries, array[p.country])) or c = any(coalesce(p.admin_countries, array[p.country])))
         and ('all' = any(coalesce(p.admin_brands,    array[p.brand]))   or b = any(coalesce(p.admin_brands,    array[p.brand])))
      from public.profiles p where p.id = auth.uid()), false)
    else false
  end
$$;

-- country-only version (kept in step)
create or replace function public.can_manage_country(c text)
returns boolean language sql stable security definer set search_path = public as $$
  select case public.app_role()
    when 'superadmin' then true
    when 'admin' then coalesce((
      select 'all' = any(coalesce(p.admin_countries, array[p.country])) or c = any(coalesce(p.admin_countries, array[p.country]))
      from public.profiles p where p.id = auth.uid()), false)
    else false
  end
$$;

-- 4) Admin alerts go to every admin whose lists cover the brand + country
create or replace function public.notify_admins(
  p_brand text, p_country text, p_kind text, p_title text, p_body text, p_link text
) returns void language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, kind, title, body, link)
  select p.id, p_kind, p_title, p_body, p_link
  from public.profiles p
  where p.role = 'superadmin'
     or (p.role = 'admin'
         and ('all' = any(coalesce(p.admin_countries, array[p.country])) or p_country = any(coalesce(p.admin_countries, array[p.country])))
         and ('all' = any(coalesce(p.admin_brands,    array[p.brand]))   or p_brand   = any(coalesce(p.admin_brands,    array[p.brand]))));
$$;
revoke execute on function public.notify_admins(text, text, text, text, text, text) from public, anon, authenticated;

-- 5) Nobody can change their own lists (only the superadmin, via manage-admins)
drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile" on public.profiles
  for update using (auth.uid() = id)
  with check (
    auth.uid() = id
    and not (role is distinct from public.app_role())
    and (public.app_country() is null or not (country is distinct from public.app_country()))
    and (public.app_brand()   is null or not (brand   is distinct from public.app_brand()))
    and not (admin_countries is distinct from public.app_admin_countries())
    and not (admin_brands    is distinct from public.app_admin_brands())
  );
