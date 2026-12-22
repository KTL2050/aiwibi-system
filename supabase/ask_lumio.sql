-- =====================================================================
-- Ask Lumio: the chat assistant for admins and Super Moms
--
--   ask_lumio_chats     one row per conversation
--   ask_lumio_messages  each question and answer. Also how the daily limit
--                       is counted (admins 30, Super Moms 10 questions a day).
--                       People read their own; only the ask-lumio function
--                       (secret key) writes, so the limit can't be bypassed.
--   ask_lumio_notes     what the assistant knows about the products, per
--                       country + brand. Admins edit it in Settings → Ask Lumio.
--
-- Also schedules idea-trends every Monday 05:00 EAT (02:00 UTC), which writes
-- the weekly "what's working in baby videos" summary the assistant reads. The
-- schedule reuses the daily-snapshot job's own header, so no secret is in
-- this file.
--
-- Safe to run more than once.
-- =====================================================================

create table if not exists public.ask_lumio_chats (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  title       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists ask_lumio_chats_user on public.ask_lumio_chats (user_id, updated_at desc);

create table if not exists public.ask_lumio_messages (
  id          bigserial primary key,
  chat_id     uuid not null references public.ask_lumio_chats (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  role        text not null check (role in ('user', 'assistant')),
  text        text not null,                 -- what is shown in the chat
  use_text    jsonb,                         -- suggested brief / do's / don'ts for "Use this"
  content     jsonb,                         -- the assistant's reply exactly as Claude sent it, replayed in later turns
  page        text,                          -- where it was asked: campaign_form, brief, other
  created_at  timestamptz not null default now()
);
create index if not exists ask_lumio_messages_chat on public.ask_lumio_messages (chat_id, id);
create index if not exists ask_lumio_messages_daily on public.ask_lumio_messages (user_id, created_at) where role = 'user';

create table if not exists public.ask_lumio_notes (
  country     text not null,
  brand       text not null,
  products    text not null default '',
  updated_by  uuid references auth.users (id) on delete set null,
  updated_at  timestamptz not null default now(),
  primary key (country, brand)
);

alter table public.ask_lumio_chats    enable row level security;
alter table public.ask_lumio_messages enable row level security;
alter table public.ask_lumio_notes    enable row level security;

-- People read their own chats; only the function writes them.
drop policy if exists ask_lumio_chats_own on public.ask_lumio_chats;
create policy ask_lumio_chats_own on public.ask_lumio_chats
  for select to authenticated using (user_id = auth.uid());

drop policy if exists ask_lumio_messages_own on public.ask_lumio_messages;
create policy ask_lumio_messages_own on public.ask_lumio_messages
  for select to authenticated using (user_id = auth.uid());

-- Product notes: admins of that country + brand read and edit them.
drop policy if exists ask_lumio_notes_read on public.ask_lumio_notes;
create policy ask_lumio_notes_read on public.ask_lumio_notes
  for select to authenticated using (public.can_manage(country, brand));

drop policy if exists ask_lumio_notes_add on public.ask_lumio_notes;
create policy ask_lumio_notes_add on public.ask_lumio_notes
  for insert to authenticated with check (public.can_manage(country, brand));

drop policy if exists ask_lumio_notes_edit on public.ask_lumio_notes;
create policy ask_lumio_notes_edit on public.ask_lumio_notes
  for update to authenticated using (public.can_manage(country, brand)) with check (public.can_manage(country, brand));

revoke all on public.ask_lumio_chats, public.ask_lumio_messages from anon;
revoke all on public.ask_lumio_notes from anon;
grant select on public.ask_lumio_chats, public.ask_lumio_messages to authenticated;
grant select, insert, update on public.ask_lumio_notes to authenticated;

-- Weekly trend summary: Mondays 02:00 UTC (05:00 in Kampala / Nairobi).
do $$
declare cmd text;
begin
  select replace(command, '/functions/v1/daily-snapshot', '/functions/v1/idea-trends')
    into cmd from cron.job where jobname = 'daily-snapshot';
  if cmd is null then raise exception 'daily-snapshot job not found, so the trend schedule could not be set'; end if;
  perform cron.unschedule('idea-trends-weekly') from cron.job where jobname = 'idea-trends-weekly';
  perform cron.schedule('idea-trends-weekly', '0 2 * * 1', cmd);
end $$;

-- Check: three tables with row security on, and the weekly job pointing at idea-trends
select relname as table_name, relrowsecurity as row_security_on
  from pg_class where relname in ('ask_lumio_chats', 'ask_lumio_messages', 'ask_lumio_notes')
union all
select jobname || ' · ' || schedule, command like '%/functions/v1/idea-trends%'
  from cron.job where jobname = 'idea-trends-weekly';
