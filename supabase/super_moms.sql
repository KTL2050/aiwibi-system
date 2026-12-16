-- =====================================================================
-- Lumio Super Moms: paid, invitation-only campaigns (release 1, core flow)
-- Separate from the Basic tables so Basic Lumio keeps working as it does.
-- Basic creators get no access at all: every table is locked by RLS and
-- every creator action goes through a checked function (RPC).
-- Safe to re-run: uses "if not exists" / "create or replace".
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. MEMBERS: who has the Super Mom level (admin-managed, never self-set)
-- ---------------------------------------------------------------------
create table if not exists public.sm_members (
  user_id          uuid primary key references public.profiles(id) on delete cascade,
  level            text not null default 'super_mom' check (level in ('super_mom', 'basic')),
  method           text not null default 'admin'     check (method in ('admin', 'auto')),
  upgraded_by      uuid references public.profiles(id),
  upgraded_at      timestamptz not null default now(),
  downgraded_at    timestamptz,
  downgrade_reason text,
  momo_network     text check (momo_network in ('MTN', 'Airtel', 'M-Pesa')),
  momo_number      text,
  momo_name        text,
  notes            text,
  updated_at       timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2. CAMPAIGNS
-- ---------------------------------------------------------------------
create table if not exists public.sm_campaigns (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  product       text,
  brief         text,
  dos           text[] not null default '{}',
  donts         text[] not null default '{}',
  image_url     text,
  hashtag       text not null,
  platform      text not null default 'instagram' check (platform in ('instagram', 'tiktok', 'both')),
  tier          text not null check (tier in ('short', 'long')),   -- short = 15-30s, long = 45-90s
  fee           integer not null check (fee >= 0),
  max_bonus     integer not null check (max_bonus >= 0),
  total_cap     integer not null default 150000,
  pts_like      integer not null default 1,
  pts_comment   integer not null default 3,
  pts_save      integer not null default 4,
  pts_share     integer not null default 5,
  point_value   integer not null default 50,                       -- money per point
  currency      text not null default 'UGX' check (currency in ('UGX', 'KES')),
  post_deadline date,
  bonus_days    integer not null default 14,
  country       text not null,
  brand         text not null,
  status        text not null default 'draft' check (status in ('draft', 'live', 'ended')),
  created_by    uuid default auth.uid() references public.profiles(id),
  created_at    timestamptz not null default now(),
  constraint sm_campaigns_cap check (fee + max_bonus <= total_cap)
);

-- ---------------------------------------------------------------------
-- 3. INVITATIONS: one row per creator per campaign, with her step
-- ---------------------------------------------------------------------
create table if not exists public.sm_invitations (
  id             uuid primary key default gen_random_uuid(),
  campaign_id    uuid not null references public.sm_campaigns(id) on delete cascade,
  user_id        uuid not null references public.profiles(id) on delete cascade,
  status         text not null default 'invited' check (status in (
                   'invited', 'accepted', 'declined', 'draft_sent', 'changes_requested',
                   'approved', 'posted', 'bonus_locked', 'cancelled')),
  invited_by     uuid default auth.uid() references public.profiles(id),
  invited_at     timestamptz not null default now(),
  responded_at   timestamptz,
  post_url       text,
  post_id        text,
  posted_at      timestamptz,
  bonus_locks_at timestamptz,
  unique (campaign_id, user_id)
);

-- ---------------------------------------------------------------------
-- 4. DRAFTS: each version she sends (a pasted link) and the review
-- ---------------------------------------------------------------------
create table if not exists public.sm_drafts (
  id            uuid primary key default gen_random_uuid(),
  invitation_id uuid not null references public.sm_invitations(id) on delete cascade,
  version       integer not null,
  link          text not null check (link ~* '^https?://'),
  note          text,
  submitted_at  timestamptz not null default now(),
  decision      text check (decision in ('approved', 'changes')),
  feedback      text,
  change_items  text[] not null default '{}',
  reviewed_by   uuid references public.profiles(id),
  reviewed_at   timestamptz,
  unique (invitation_id, version)
);

-- ---------------------------------------------------------------------
-- 5. PAYMENTS: fee and bonus. Creators can only read their own.
-- ---------------------------------------------------------------------
create table if not exists public.sm_payments (
  id            uuid primary key default gen_random_uuid(),
  invitation_id uuid not null references public.sm_invitations(id) on delete cascade,
  user_id       uuid not null references public.profiles(id) on delete cascade,
  kind          text not null check (kind in ('fee', 'bonus')),
  amount        integer not null check (amount >= 0),
  currency      text not null check (currency in ('UGX', 'KES')),
  points        integer,
  status        text not null default 'due' check (status in ('due', 'review', 'paid', 'cancelled')),
  due_date      date,
  reference     text,
  paid_by       uuid references public.profiles(id),
  paid_at       timestamptz,
  note          text,
  created_at    timestamptz not null default now(),
  unique (invitation_id, kind)
);

create index if not exists sm_invitations_user_idx on public.sm_invitations (user_id);
create index if not exists sm_drafts_invitation_idx on public.sm_drafts (invitation_id);
create index if not exists sm_payments_user_idx on public.sm_payments (user_id);
create index if not exists sm_payments_status_idx on public.sm_payments (status);

-- ---------------------------------------------------------------------
-- 6. HELPERS (security definer so policies don't loop into each other)
-- ---------------------------------------------------------------------
create or replace function public.sm_is_super_mom(uid uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.sm_members m where m.user_id = uid and m.level = 'super_mom')
$$;

create or replace function public.sm_admin_for_user(uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() and public.can_manage(public.country_of(uid), public.brand_of(uid))
$$;

create or replace function public.sm_admin_for_campaign(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() and exists (
    select 1 from public.sm_campaigns c where c.id = cid and public.can_manage(c.country, c.brand))
$$;

create or replace function public.sm_admin_for_invitation(iid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.sm_invitations i where i.id = iid and public.sm_admin_for_campaign(i.campaign_id))
$$;

create or replace function public.sm_is_invited(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.sm_is_super_mom() and exists (
    select 1 from public.sm_invitations i
    where i.campaign_id = cid and i.user_id = auth.uid() and i.status <> 'cancelled')
$$;

-- ---------------------------------------------------------------------
-- 7. ROW LEVEL SECURITY
-- ---------------------------------------------------------------------
alter table public.sm_members     enable row level security;
alter table public.sm_campaigns   enable row level security;
alter table public.sm_invitations enable row level security;
alter table public.sm_drafts      enable row level security;
alter table public.sm_payments    enable row level security;

revoke all on public.sm_members, public.sm_campaigns, public.sm_invitations,
              public.sm_drafts, public.sm_payments from anon;

-- members: she sees her own row; admins manage creators in their country/brand
drop policy if exists sm_members_select on public.sm_members;
create policy sm_members_select on public.sm_members for select to authenticated
  using (user_id = auth.uid() or public.sm_admin_for_user(user_id));
drop policy if exists sm_members_admin on public.sm_members;
create policy sm_members_admin on public.sm_members for all to authenticated
  using (public.sm_admin_for_user(user_id))
  with check (public.sm_admin_for_user(user_id));

-- campaigns: admins manage their own scope; a Super Mom sees live/ended campaigns she is invited to
drop policy if exists sm_campaigns_select on public.sm_campaigns;
create policy sm_campaigns_select on public.sm_campaigns for select to authenticated
  using ((status <> 'draft' and public.sm_is_invited(id)) or (public.is_admin() and public.can_manage(country, brand)));
drop policy if exists sm_campaigns_admin on public.sm_campaigns;
create policy sm_campaigns_admin on public.sm_campaigns for all to authenticated
  using (public.is_admin() and public.can_manage(country, brand))
  with check (public.is_admin() and public.can_manage(country, brand));

-- invitations: she sees her own (if still a Super Mom); admins manage; she changes them only via RPCs below
drop policy if exists sm_invitations_select on public.sm_invitations;
create policy sm_invitations_select on public.sm_invitations for select to authenticated
  using ((user_id = auth.uid() and public.sm_is_super_mom()) or public.sm_admin_for_campaign(campaign_id));
drop policy if exists sm_invitations_admin on public.sm_invitations;
create policy sm_invitations_admin on public.sm_invitations for all to authenticated
  using (public.sm_admin_for_campaign(campaign_id))
  with check (public.sm_admin_for_campaign(campaign_id) and (public.sm_is_super_mom(user_id) or status = 'cancelled'));

-- drafts: she reads her own; admins read/update; inserts only via sm_submit_draft
drop policy if exists sm_drafts_select on public.sm_drafts;
create policy sm_drafts_select on public.sm_drafts for select to authenticated
  using (exists (select 1 from public.sm_invitations i where i.id = invitation_id and i.user_id = auth.uid())
         or public.sm_admin_for_invitation(invitation_id));
drop policy if exists sm_drafts_admin on public.sm_drafts;
create policy sm_drafts_admin on public.sm_drafts for all to authenticated
  using (public.sm_admin_for_invitation(invitation_id))
  with check (public.sm_admin_for_invitation(invitation_id));

-- payments: she can only read hers; only admins write
drop policy if exists sm_payments_select on public.sm_payments;
create policy sm_payments_select on public.sm_payments for select to authenticated
  using (user_id = auth.uid() or public.sm_admin_for_invitation(invitation_id));
drop policy if exists sm_payments_admin on public.sm_payments;
create policy sm_payments_admin on public.sm_payments for all to authenticated
  using (public.sm_admin_for_invitation(invitation_id))
  with check (public.sm_admin_for_invitation(invitation_id));

-- ---------------------------------------------------------------------
-- 8. CREATOR ACTIONS (checked functions; the only way she changes data)
-- ---------------------------------------------------------------------

-- 8a. Save her mobile money details
create or replace function public.sm_set_momo(p_network text, p_number text, p_name text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.sm_is_super_mom() then raise exception 'Not a Super Mom' using errcode = '42501'; end if;
  update public.sm_members
     set momo_network = p_network, momo_number = trim(p_number), momo_name = trim(p_name), updated_at = now()
   where user_id = auth.uid();
end $$;

-- 8b. Accept or decline an invitation
create or replace function public.sm_respond(p_invitation uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
declare inv public.sm_invitations; c public.sm_campaigns;
begin
  select * into inv from public.sm_invitations where id = p_invitation and user_id = auth.uid();
  if inv.id is null or not public.sm_is_super_mom() then raise exception 'Invitation not found' using errcode = '42501'; end if;
  if inv.status <> 'invited' then raise exception 'Already answered'; end if;
  update public.sm_invitations
     set status = case when p_accept then 'accepted' else 'declined' end, responded_at = now()
   where id = inv.id;
  select * into c from public.sm_campaigns where id = inv.campaign_id;
  perform public.notify_admins(c.brand, c.country, 'sm_invite_answer',
    case when p_accept then 'Brief accepted' else 'Brief declined' end,
    coalesce((select full_name from public.profiles where id = auth.uid()), 'A creator') || ' · ' || c.name,
    'admin-sm-review.html');
end $$;

-- 8c. Send a draft (a pasted link)
create or replace function public.sm_submit_draft(p_invitation uuid, p_link text, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare inv public.sm_invitations; c public.sm_campaigns; v integer; new_id uuid;
begin
  select * into inv from public.sm_invitations where id = p_invitation and user_id = auth.uid();
  if inv.id is null or not public.sm_is_super_mom() then raise exception 'Invitation not found' using errcode = '42501'; end if;
  if inv.status not in ('accepted', 'changes_requested') then raise exception 'You can''t send a draft right now'; end if;
  if p_link !~* '^https?://' then raise exception 'Please paste a full link starting with https://'; end if;
  select coalesce(max(version), 0) + 1 into v from public.sm_drafts where invitation_id = inv.id;
  insert into public.sm_drafts (invitation_id, version, link, note)
  values (inv.id, v, trim(p_link), nullif(trim(p_note), '')) returning id into new_id;
  update public.sm_invitations set status = 'draft_sent' where id = inv.id;
  select * into c from public.sm_campaigns where id = inv.campaign_id;
  perform public.notify_admins(c.brand, c.country, 'sm_draft',
    'New draft to review',
    coalesce((select full_name from public.profiles where id = auth.uid()), 'A creator') || ' · ' || c.name || ' · version ' || v,
    'admin-sm-review.html');
  return new_id;
end $$;

-- 8d. Tell Lumio she has posted (until hashtag auto-detection is added in release 2)
create or replace function public.sm_submit_post(p_invitation uuid, p_url text)
returns void language plpgsql security definer set search_path = public as $$
declare inv public.sm_invitations; c public.sm_campaigns;
begin
  select * into inv from public.sm_invitations where id = p_invitation and user_id = auth.uid();
  if inv.id is null or not public.sm_is_super_mom() then raise exception 'Invitation not found' using errcode = '42501'; end if;
  if inv.status <> 'approved' then raise exception 'Your draft must be approved before you post'; end if;
  if p_url !~* '^https?://' then raise exception 'Please paste a full link starting with https://'; end if;
  select * into c from public.sm_campaigns where id = inv.campaign_id;
  update public.sm_invitations
     set status = 'posted', post_url = trim(p_url), posted_at = now(),
         bonus_locks_at = now() + make_interval(days => c.bonus_days)
   where id = inv.id;
  -- production fee becomes due; an admin checks the post before paying
  insert into public.sm_payments (invitation_id, user_id, kind, amount, currency, status, due_date)
  values (inv.id, inv.user_id, 'fee', c.fee, c.currency, 'due', current_date + 3)
  on conflict (invitation_id, kind) do nothing;
  perform public.notify_admins(c.brand, c.country, 'sm_posted',
    'Super Mom posted',
    coalesce((select full_name from public.profiles where id = auth.uid()), 'A creator') || ' · ' || c.name || ' · fee due',
    'admin-sm-payments.html');
end $$;

-- ---------------------------------------------------------------------
-- 9. ADMIN ACTIONS
-- ---------------------------------------------------------------------

-- 9a. Review a draft: approve, or ask for changes
create or replace function public.sm_review_draft(p_draft uuid, p_approve boolean, p_feedback text default null, p_items text[] default '{}')
returns void language plpgsql security definer set search_path = public as $$
declare d public.sm_drafts; inv public.sm_invitations; c public.sm_campaigns;
begin
  select * into d from public.sm_drafts where id = p_draft;
  if d.id is null or not public.sm_admin_for_invitation(d.invitation_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if d.decision is not null then raise exception 'This draft was already reviewed'; end if;
  update public.sm_drafts
     set decision = case when p_approve then 'approved' else 'changes' end,
         feedback = nullif(trim(p_feedback), ''), change_items = coalesce(p_items, '{}'),
         reviewed_by = auth.uid(), reviewed_at = now()
   where id = d.id;
  update public.sm_invitations
     set status = case when p_approve then 'approved' else 'changes_requested' end
   where id = d.invitation_id
  returning * into inv;
  select * into c from public.sm_campaigns where id = inv.campaign_id;
  insert into public.notifications (user_id, kind, title, body, link)
  values (inv.user_id, 'sm_draft_review',
          case when p_approve then 'Draft approved: you can post now'
               else coalesce(array_length(p_items, 1), 0) || ' changes requested' end,
          c.name || case when p_approve then ' · add ' || c.hashtag || ' and post' else '' end,
          'sm-draft.html?id=' || inv.id);
end $$;

-- 9b. Mark a payment as paid, with the mobile money reference
create or replace function public.sm_mark_paid(p_payment uuid, p_reference text)
returns void language plpgsql security definer set search_path = public as $$
declare p public.sm_payments;
begin
  select * into p from public.sm_payments where id = p_payment;
  if p.id is null or not public.sm_admin_for_invitation(p.invitation_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p.status = 'paid' then raise exception 'Already paid'; end if;
  if coalesce(trim(p_reference), '') = '' then raise exception 'Mobile money reference is required'; end if;
  update public.sm_payments
     set status = 'paid', reference = trim(p_reference), paid_by = auth.uid(), paid_at = now()
   where id = p.id;
  insert into public.notifications (user_id, kind, title, body, link)
  values (p.user_id, 'sm_paid',
          p.currency || ' ' || to_char(p.amount, 'FM999,999,999') || ' paid',
          case when p.kind = 'fee' then 'Production fee' else 'Engagement bonus' end || ' · ref ' || trim(p_reference),
          'sm-earnings.html');
end $$;

-- ---------------------------------------------------------------------
-- 10. WHO MAY CALL THE FUNCTIONS
-- ---------------------------------------------------------------------
revoke execute on function
  public.sm_is_super_mom(uuid), public.sm_admin_for_user(uuid), public.sm_admin_for_campaign(uuid),
  public.sm_admin_for_invitation(uuid), public.sm_is_invited(uuid),
  public.sm_set_momo(text, text, text), public.sm_respond(uuid, boolean),
  public.sm_submit_draft(uuid, text, text), public.sm_submit_post(uuid, text),
  public.sm_review_draft(uuid, boolean, text, text[]), public.sm_mark_paid(uuid, text)
from public, anon;

grant execute on function
  public.sm_is_super_mom(uuid), public.sm_admin_for_user(uuid), public.sm_admin_for_campaign(uuid),
  public.sm_admin_for_invitation(uuid), public.sm_is_invited(uuid),
  public.sm_set_momo(text, text, text), public.sm_respond(uuid, boolean),
  public.sm_submit_draft(uuid, text, text), public.sm_submit_post(uuid, text),
  public.sm_review_draft(uuid, boolean, text, text[]), public.sm_mark_paid(uuid, text)
to authenticated;
