-- Hashtag submissions: a creator's video with her brand's hashtag in the
-- caption is added automatically (daily-snapshot nightly, scan-my-videos on
-- "Check my videos now"). Run once in the Supabase SQL editor BEFORE
-- deploying daily-snapshot and scan-my-videos.

-- 1) Each brand's hashtag (stored without '#', matched in any capitalisation)
alter table public.brands
  add column if not exists hashtag text,
  add column if not exists hashtag_since timestamptz,            -- only videos posted on/after this count
  add column if not exists hashtag_visible boolean not null default false;  -- "Show to creators"

update public.brands set hashtag = 'Aiwibiforyou',   hashtag_since = now() where key = 'aiwibi'     and hashtag is null;
update public.brands set hashtag = 'kingdomtrading', hashtag_since = now() where key = 'unclebills' and hashtag is null;

-- 2) Where a submission came from, and the video's own ID
alter table public.submitted_content
  add column if not exists source text not null default 'link',  -- 'link' | 'hashtag'
  add column if not exists post_key text;                        -- TikTok number / Instagram code

-- the same video can never count twice for the same creator
create unique index if not exists unique_user_post_key
  on public.submitted_content (user_id, post_key) where post_key is not null;

-- 3) The "+100 pts earned" notification: say where the video came from
create or replace function public.trg_notify_link_points()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_platform text := case lower(coalesce(new.platform, ''))
                       when 'tiktok' then 'TikTok'
                       when 'instagram' then 'Instagram'
                       else 'video'
                     end;
  v_tag text;
begin
  if new.source = 'hashtag' then
    select b.hashtag into v_tag
    from public.profiles p join public.brands b on b.key = p.brand
    where p.id = new.user_id;
    insert into public.notifications (user_id, kind, title, body, link)
    values (new.user_id, 'link_points', '+100 pts earned',
            'We found your ' || v_platform || ' video with #' || coalesce(v_tag, 'your hashtag') || '.',
            'mothercont.html');
  else
    insert into public.notifications (user_id, kind, title, body, link)
    values (new.user_id, 'link_points', '+100 pts earned',
            'Thanks for sharing your ' || v_platform || ' link.',
            'mothercont.html');
  end if;
  return new;
exception when others then
  raise warning 'notify link points failed: %', sqlerrm;
  return new;
end $function$;
