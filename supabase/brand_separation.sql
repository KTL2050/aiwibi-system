-- ═══════════════════════════════════════════════════════════════════════════
-- lumio — separate brands (Aiwibi Parents, Uncle Bills, …)
--
-- Run once in Supabase (lumio project) → SQL Editor → paste ALL of it → Run.
-- It runs as ONE transaction: if any statement fails, nothing is changed.
-- Builds on country_separation.sql: brand is a second layer on top of country.
--
-- After this:
--   · Each person belongs to ONE brand, chosen once on first login (like the
--     country) and never changed afterwards.
--   · Mothers see only their own brand + country's gifts, tiers, campaigns
--     and ideas (and, as before, only their own submissions / redemptions).
--   · An admin sees and edits only their own brand + country.
--   · The superadmin sees and edits everything.
--   · Every existing profile, gift, tier, campaign and idea becomes Aiwibi
--     Parents'. Uncle Bills gets its own tiers (same levels, no gifts yet —
--     set them in Settings); its gifts, campaigns and ideas start empty.
--   · Admin notifications go only to that brand's admins, and "new reward"
--     notifications only to mothers of that reward's brand and country
--     (until now they went to every mother).
-- ═══════════════════════════════════════════════════════════════════════════

begin;

-- ─── 1. BRANDS ─────────────────────────────────────────────────────────────
create table if not exists public.brands (
  key        text primary key,
  name       text not null,
  logo_url   text,
  sort_order int  not null default 0,
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.brands (key, name, logo_url, sort_order) values
  ('aiwibi',     'Aiwibi Parents', 'brand-aiwibi.png',      1),
  ('unclebills', 'Uncle Bills',    'brand-unclebills.webp', 2)
on conflict (key) do nothing;

alter table public.brands enable row level security;

drop policy if exists "Signed-in users read brands" on public.brands;
create policy "Signed-in users read brands"
  on public.brands for select to authenticated
  using (true);

drop policy if exists "Superadmin manages brands" on public.brands;
create policy "Superadmin manages brands"
  on public.brands for all to authenticated
  using (public.app_role() = 'superadmin')
  with check (public.app_role() = 'superadmin');

-- ─── 2. HELPERS: which brand is asking? ────────────────────────────────────
-- The brand column must exist before the helpers that read it are created.
alter table public.profiles add column if not exists brand text references public.brands (key);

create or replace function public.app_brand()
returns text language sql stable security definer set search_path = public as $$
  select brand from public.profiles where id = auth.uid()
$$;

create or replace function public.brand_of(uid uuid)
returns text language sql stable security definer set search_path = public as $$
  select brand from public.profiles where id = uid
$$;

-- Superadmin: everything. Admin: only their own brand AND country.
create or replace function public.can_manage(c text, b text)
returns boolean language sql stable security definer set search_path = public as $$
  select case public.app_role()
           when 'superadmin' then true
           when 'admin'      then c is not distinct from public.app_country()
                              and b is not distinct from public.app_brand()
           else false
         end
$$;

-- ─── 3. PROFILES: a brand per person (existing → Aiwibi Parents) ───────────
-- Left empty for new sign-ups until they pick it on first login.
update public.profiles set brand = 'aiwibi' where brand is null;
create index if not exists profiles_brand_idx on public.profiles (brand);

-- ─── 4. BRAND ON THE CATALOG TABLES (existing rows → aiwibi) ───────────────
-- Default 'aiwibi' only so the current live pages keep working until the
-- updated pages (which always send the brand) are deployed.
alter table public.rewards         add column if not exists brand text not null default 'aiwibi' references public.brands (key);
alter table public.tiers           add column if not exists brand text not null default 'aiwibi' references public.brands (key);
alter table public.campaigns       add column if not exists brand text not null default 'aiwibi' references public.brands (key);
alter table public.idea_categories add column if not exists brand text not null default 'aiwibi' references public.brands (key);
alter table public.idea_videos     add column if not exists brand text not null default 'aiwibi' references public.brands (key);

create index if not exists rewards_brand_idx         on public.rewards (brand, country);
create index if not exists campaigns_brand_idx       on public.campaigns (brand, country);
create index if not exists idea_categories_brand_idx on public.idea_categories (brand, country);
create index if not exists idea_videos_brand_idx     on public.idea_videos (brand, country);

-- Tiers are keyed per brand + country.
alter table public.tiers drop constraint tiers_pkey;
alter table public.tiers add primary key (brand, country, key);

-- Uncle Bills starts with the same tier levels in each country, without gifts.
insert into public.tiers
select (jsonb_populate_record(null::public.tiers,
          to_jsonb(t) || '{"brand":"unclebills","reward_title":"","image_url":null}')).*
from public.tiers t
where t.brand = 'aiwibi'
on conflict do nothing;

-- ─── 5. PROFILES POLICIES ──────────────────────────────────────────────────
drop policy if exists "Admins view profiles in their country" on public.profiles;
drop policy if exists "Admins view profiles in their brand and country" on public.profiles;
create policy "Admins view profiles in their brand and country"
  on public.profiles for select
  using (public.is_admin() and public.can_manage(country, brand));

-- Own profile: may edit it, but NOT change their role, and may set their
-- country and brand only once (from empty) — not switch afterwards.
drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role is not distinct from public.app_role()
    and (public.app_country() is null or country is not distinct from public.app_country())
    and (public.app_brand()   is null or brand   is not distinct from public.app_brand())
  );

-- ─── 6. MOTHERS' DATA: admins only within their brand + country ───────────
drop policy if exists "Admins view submitted content in their country" on public.submitted_content;
drop policy if exists "Admins view submitted content in their brand and country" on public.submitted_content;
create policy "Admins view submitted content in their brand and country"
  on public.submitted_content for select to authenticated
  using (public.is_admin() and public.can_manage(public.country_of(user_id), public.brand_of(user_id)));

drop policy if exists "Admins view social accounts in their country" on public.social_accounts;
drop policy if exists "Admins view social accounts in their brand and country" on public.social_accounts;
create policy "Admins view social accounts in their brand and country"
  on public.social_accounts for select to authenticated
  using (public.is_admin() and public.can_manage(public.country_of(user_id), public.brand_of(user_id)));

drop policy if exists "Admins view redemptions in their country" on public.reward_redemptions;
drop policy if exists "Admins view redemptions in their brand and country" on public.reward_redemptions;
create policy "Admins view redemptions in their brand and country"
  on public.reward_redemptions for select to authenticated
  using (public.is_admin() and public.can_manage(public.country_of(user_id), public.brand_of(user_id)));

drop policy if exists "Admins update redemptions in their country" on public.reward_redemptions;
drop policy if exists "Admins update redemptions in their brand and country" on public.reward_redemptions;
create policy "Admins update redemptions in their brand and country"
  on public.reward_redemptions for update to authenticated
  using (public.is_admin() and public.can_manage(public.country_of(user_id), public.brand_of(user_id)))
  with check (public.is_admin() and public.can_manage(public.country_of(user_id), public.brand_of(user_id)));

drop policy if exists "Read own or own-country daily stats" on public.post_daily_stats;
drop policy if exists "Read own or own-brand daily stats" on public.post_daily_stats;
create policy "Read own or own-brand daily stats"
  on public.post_daily_stats for select to authenticated
  using (user_id = auth.uid()
         or (public.is_admin() and public.can_manage(public.country_of(user_id), public.brand_of(user_id))));

-- ─── 7. CATALOG: mothers see their brand + country; admins manage theirs ──
-- rewards
drop policy if exists "View rewards of own country" on public.rewards;
drop policy if exists "Admins manage rewards in their country" on public.rewards;
drop policy if exists "View rewards of own brand and country" on public.rewards;
drop policy if exists "Admins manage rewards in their brand and country" on public.rewards;
create policy "View rewards of own brand and country"
  on public.rewards for select to authenticated
  using ((is_active = true and country = public.app_country() and brand = public.app_brand())
         or (public.is_admin() and public.can_manage(country, brand)));
create policy "Admins manage rewards in their brand and country"
  on public.rewards for all to authenticated
  using (public.is_admin() and public.can_manage(country, brand))
  with check (public.is_admin() and public.can_manage(country, brand));

-- tiers
drop policy if exists "View tiers of own country" on public.tiers;
drop policy if exists "Admins manage tiers in their country" on public.tiers;
drop policy if exists "View tiers of own brand and country" on public.tiers;
drop policy if exists "Admins manage tiers in their brand and country" on public.tiers;
create policy "View tiers of own brand and country"
  on public.tiers for select to authenticated
  using ((country = public.app_country() and brand = public.app_brand())
         or (public.is_admin() and public.can_manage(country, brand)));
create policy "Admins manage tiers in their brand and country"
  on public.tiers for all to authenticated
  using (public.is_admin() and public.can_manage(country, brand))
  with check (public.is_admin() and public.can_manage(country, brand));

-- campaigns
drop policy if exists "View published campaigns of own country" on public.campaigns;
drop policy if exists "Admins manage campaigns in their country" on public.campaigns;
drop policy if exists "View published campaigns of own brand and country" on public.campaigns;
drop policy if exists "Admins manage campaigns in their brand and country" on public.campaigns;
create policy "View published campaigns of own brand and country"
  on public.campaigns for select to authenticated
  using ((is_draft = false and country = public.app_country() and brand = public.app_brand())
         or (public.is_admin() and public.can_manage(country, brand)));
create policy "Admins manage campaigns in their brand and country"
  on public.campaigns for all to authenticated
  using (public.is_admin() and public.can_manage(country, brand))
  with check (public.is_admin() and public.can_manage(country, brand));

-- idea categories
drop policy if exists "Read idea categories of own country" on public.idea_categories;
drop policy if exists "Admins manage idea categories in their country" on public.idea_categories;
drop policy if exists "Read idea categories of own brand and country" on public.idea_categories;
drop policy if exists "Admins manage idea categories in their brand and country" on public.idea_categories;
create policy "Read idea categories of own brand and country"
  on public.idea_categories for select to authenticated
  using ((country = public.app_country() and brand = public.app_brand())
         or (public.is_admin() and public.can_manage(country, brand)));
create policy "Admins manage idea categories in their brand and country"
  on public.idea_categories for all to authenticated
  using (public.is_admin() and public.can_manage(country, brand))
  with check (public.is_admin() and public.can_manage(country, brand));

-- idea videos
drop policy if exists "Read idea videos of own country" on public.idea_videos;
drop policy if exists "Admins manage idea videos in their country" on public.idea_videos;
drop policy if exists "Read idea videos of own brand and country" on public.idea_videos;
drop policy if exists "Admins manage idea videos in their brand and country" on public.idea_videos;
create policy "Read idea videos of own brand and country"
  on public.idea_videos for select to authenticated
  using ((country = public.app_country() and brand = public.app_brand())
         or (public.is_admin() and public.can_manage(country, brand)));
create policy "Admins manage idea videos in their brand and country"
  on public.idea_videos for all to authenticated
  using (public.is_admin() and public.can_manage(country, brand))
  with check (public.is_admin() and public.can_manage(country, brand));

-- ─── 8. NOTIFICATIONS: brand-aware ─────────────────────────────────────────
-- Admins: superadmins always; an admin only for their own brand + country.
create or replace function public.notify_admins(
  p_brand text, p_country text, p_kind text, p_title text, p_body text, p_link text
) returns void
language sql
security definer
set search_path = public
as $$
  insert into public.notifications (user_id, kind, title, body, link)
  select p.id, p_kind, p_title, p_body, p_link
  from public.profiles p
  where p.role = 'superadmin'
     or (p.role = 'admin'
         and p.country is not distinct from p_country
         and p.brand   is not distinct from p_brand);
$$;
revoke execute on function public.notify_admins(text, text, text, text, text, text) from public, anon, authenticated;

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
  select coalesce(nullif(p.full_name, ''), p.email, 'A mother'), p.country, p.brand
    into v_name, v_country, v_brand
  from public.profiles p where p.id = new.user_id;

  perform public.notify_admins(
    v_brand, v_country, 'redemption_request',
    'New reward request',
    coalesce(v_name, 'A mother') || ' requested ' || coalesce(new.reward_title, 'a reward')
      || ' (' || coalesce(new.points_cost, 0) || ' pts).',
    'adminreward.html');
  return new;
exception when others then
  raise warning 'notify redemption request failed: %', sqlerrm;
  return new;
end $$;

-- Fires when a mother picks her country on first login (she picks her brand
-- just before it, so both are known by then).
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
      'New mother joined',
      coalesce(nullif(new.full_name, ''), new.email, 'A new mother') || ' has joined from '
        || initcap(new.country) || '.',
      'admincont.html');
  end if;
  return new;
exception when others then
  raise warning 'notify new mother failed: %', sqlerrm;
  return new;
end $$;

-- The old country-only version is no longer called.
drop function if exists public.notify_admins(text, text, text, text, text);

-- New reward: only mothers of that reward's brand and country.
create or replace function public.trg_notify_new_reward()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(new.is_active, true) then
    insert into public.notifications (user_id, kind, title, body, link)
    select p.id, 'new_reward',
           'New reward available 🎁',
           coalesce(new.title, 'A new reward') || ' — ' || coalesce(new.points_cost, 0) || ' pts',
           'motherreward.html'
    from public.profiles p
    where p.role = 'mother'
      and p.country is not distinct from new.country
      and p.brand   is not distinct from new.brand;
  end if;
  return new;
exception when others then
  raise warning 'notify new reward failed: %', sqlerrm;
  return new;
end $$;

-- ─── 9. PERMISSIONS ON THE NEW HELPERS ─────────────────────────────────────
revoke execute on function public.app_brand()            from public, anon;
revoke execute on function public.brand_of(uuid)         from public, anon;
revoke execute on function public.can_manage(text, text) from public, anon;
grant  execute on function public.app_brand()            to authenticated;
grant  execute on function public.brand_of(uuid)         to authenticated;
grant  execute on function public.can_manage(text, text) to authenticated;

commit;

-- ─── AFTER RUNNING: quick read-only checks ─────────────────────────────────
-- select brand, count(*) from profiles group by 1;             -- all 'aiwibi' (new sign-ups: null until picked)
-- select brand, country, count(*) from rewards group by 1, 2;  -- all 'aiwibi'
-- select brand, country, key, reward_title from tiers order by 1, 2, 3;  -- aiwibi + unclebills rows
-- select tablename, policyname from pg_policies where schemaname = 'public' and policyname ilike '%brand%' order by 1, 2;
