-- =====================================================================
-- Super Moms: draft videos uploaded from the phone's gallery
--
-- A mom picks a video from her gallery; it uploads into a PRIVATE storage
-- folder, sm-drafts, at  <her user id>/<invitation id>/<file>.
-- Only she and the admins for her campaign can watch it.
-- The video is kept only while it waits for review:
--   · approved        a        → the admin's page deletes it straight away
--   · she sends a new version → her page deletes the older version's file
--   · invitation cancelled    → the nightly job deletes it
-- The nightly job (daily-snapshot) also sweeps up anything the pages missed.
-- A Google Drive (or any https) link still works as a backup.
--
-- Free Supabase plan: 50 MB per file, so the folder is capped at 50 MB.
-- Safe to run more than once.
-- =====================================================================

-- 1. The private folder: videos only, 50 MB each
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sm-drafts', 'sm-drafts', false, 52428800,
        array['video/mp4', 'video/quicktime', 'video/webm', 'video/3gpp', 'video/x-m4v'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 2. Which invitation a stored file belongs to (the second folder in its path)
create or replace function public.sm_draft_file_invitation(p_name text)
returns uuid language sql immutable as $$
  select case when split_part(p_name, '/', 2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then split_part(p_name, '/', 2)::uuid end
$$;

-- 3. Who may upload, watch and delete
--    Upload: only a Super Mom, only into her own folder, only for her own
--    invitation while a draft is expected.
drop policy if exists sm_drafts_upload on storage.objects;
create policy sm_drafts_upload on storage.objects for insert to authenticated
  with check (
    bucket_id = 'sm-drafts'
    and split_part(name, '/', 1) = auth.uid()::text
    and public.sm_is_super_mom()
    and exists (select 1 from public.sm_invitations i
                 where i.id = public.sm_draft_file_invitation(name)
                   and i.user_id = auth.uid()
                   and i.status in ('accepted', 'changes_requested'))
  );

--    Watch: she sees her own; admins see videos for campaigns they manage.
drop policy if exists sm_drafts_watch on storage.objects;
create policy sm_drafts_watch on storage.objects for select to authenticated
  using (
    bucket_id = 'sm-drafts'
    and (split_part(name, '/', 1) = auth.uid()::text
         or public.sm_admin_for_invitation(public.sm_draft_file_invitation(name)))
  );

--    Delete: the same people (so the pages can remove a video after review).
drop policy if exists sm_drafts_remove on storage.objects;
create policy sm_drafts_remove on storage.objects for delete to authenticated
  using (
    bucket_id = 'sm-drafts'
    and (split_part(name, '/', 1) = auth.uid()::text
         or public.sm_admin_for_invitation(public.sm_draft_file_invitation(name)))
  );
-- (No update policy: a sent video can't be swapped; she sends a new version instead.)

-- 4. A draft is now a link OR an uploaded video
alter table public.sm_drafts alter column link drop not null;
alter table public.sm_drafts add column if not exists video_path text;
alter table public.sm_drafts add column if not exists video_removed_at timestamptz;
alter table public.sm_drafts drop constraint if exists sm_drafts_link_or_video;
alter table public.sm_drafts add constraint sm_drafts_link_or_video
  check (link is not null or video_path is not null or video_removed_at is not null);

-- 5. Send a draft as an uploaded video (the link version, sm_submit_draft, stays as it is)
create or replace function public.sm_submit_draft_video(p_invitation uuid, p_path text, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare inv public.sm_invitations; c public.sm_campaigns; v integer; new_id uuid;
begin
  select * into inv from public.sm_invitations where id = p_invitation and user_id = auth.uid();
  if inv.id is null or not public.sm_is_super_mom() then raise exception 'Invitation not found' using errcode = '42501'; end if;
  if inv.status not in ('accepted', 'changes_requested') then raise exception 'You can''t send a draft right now'; end if;
  if p_path is null or p_path not like auth.uid()::text || '/' || inv.id::text || '/%' then
    raise exception 'That video is not in your draft folder';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'sm-drafts' and name = p_path) then
    raise exception 'The video did not finish uploading. Please try again.';
  end if;
  select coalesce(max(version), 0) + 1 into v from public.sm_drafts where invitation_id = inv.id;
  insert into public.sm_drafts (invitation_id, version, video_path, note)
  values (inv.id, v, p_path, nullif(trim(p_note), '')) returning id into new_id;
  update public.sm_invitations set status = 'draft_sent' where id = inv.id;
  select * into c from public.sm_campaigns where id = inv.campaign_id;
  perform public.notify_admins(c.brand, c.country, 'sm_draft',
    'New draft to review',
    coalesce((select full_name from public.profiles where id = auth.uid()), 'A creator') || ' · ' || c.name || ' · version ' || v,
    'admin-sm-review.html');
  return new_id;
end $$;

-- 6. Record that a draft's video file has been deleted.
--    Called by the pages right after they delete the file; refuses if the
--    file is still there, so the record can't say "removed" when it isn't.
create or replace function public.sm_draft_video_removed(p_draft uuid)
returns void language plpgsql security definer set search_path = public as $$
declare d public.sm_drafts; owner uuid;
begin
  select * into d from public.sm_drafts where id = p_draft;
  if d.id is null then raise exception 'Draft not found'; end if;
  select user_id into owner from public.sm_invitations where id = d.invitation_id;
  if owner is distinct from auth.uid() and not public.sm_admin_for_invitation(d.invitation_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if d.video_path is null then return; end if;
  if exists (select 1 from storage.objects where bucket_id = 'sm-drafts' and name = d.video_path) then
    raise exception 'The video is still stored';
  end if;
  update public.sm_drafts set video_path = null, video_removed_at = now() where id = d.id;
end $$;

-- 7. Who may call the new functions
revoke execute on function public.sm_submit_draft_video(uuid, text, text), public.sm_draft_video_removed(uuid) from public, anon;
grant execute on function public.sm_submit_draft_video(uuid, text, text), public.sm_draft_video_removed(uuid) to authenticated;

-- Check: should show the folder (private, 52428800) and three rules.
select id, public, file_size_limit from storage.buckets where id = 'sm-drafts';
select policyname, cmd from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'sm_drafts_%' order by 1;
