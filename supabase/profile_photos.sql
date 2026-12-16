-- Profile photos (16 Dec 2026)
-- A person can upload their own picture; it shows instead of their initials on
-- normal Lumio pages, in Super Moms and in the admin Members views.
-- Without an upload, pages fall back to the connected TikTok/Instagram photo
-- (social_accounts.avatar_url), then to initials.

-- 1. Where the chosen photo's address is kept. It may only point at the
--    person's own folder in the "avatars" storage folder below, so nobody can
--    set an outside picture or someone else's.
alter table public.profiles add column if not exists avatar_url text;

alter table public.profiles drop constraint if exists profiles_avatar_url_own;
alter table public.profiles add constraint profiles_avatar_url_own check (
  avatar_url is null
  or avatar_url like 'https://cqtebvfegeojjkrkzboq.supabase.co/storage/v1/object/public/avatars/' || id::text || '/%'
);

-- 2. The storage folder: anyone can view (so pictures show on pages),
--    images only, at most 2 MB each.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 3. Each signed-in person can add, see, replace and remove files only inside
--    their own folder: avatars/<their user id>/...
drop policy if exists "avatars_insert_own" on storage.objects;
create policy "avatars_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "avatars_select_own" on storage.objects;
create policy "avatars_select_own" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "avatars_update_own" on storage.objects;
create policy "avatars_update_own" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "avatars_delete_own" on storage.objects;
create policy "avatars_delete_own" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
