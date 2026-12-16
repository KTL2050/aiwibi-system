-- Creator profile panel: live numbers (16 Dec 2026)
-- The admin creator panel shows each video's numbers from the latest PostPeer
-- copy Lumio keeps for every connected account (analytics_cache,
-- account:<id>:latest, refreshed nightly) — the same source the old Lumio
-- admin page read. No PostPeer call, no credits. The browser can't read
-- analytics_cache, so this hands back only one creator's posts, and only to
-- an admin allowed to see that creator (sm_admin_for_user).
--
-- Run once in the Supabase SQL editor.

create or replace function public.admin_live_posts(p_user uuid)
returns table(platform text, post_id text, url text, views bigint, likes bigint, comments bigint,
              shares bigint, published_at timestamptz, thumb text, fetched_at timestamptz)
language sql stable security definer set search_path = public as $$
  select sa.platform,
    coalesce(substring(x.u from '/(?:video|photo)/(\d+)'), substring(x.u from '/(?:p|reel|reels|tv)/([A-Za-z0-9_-]+)')),
    x.u, (p->'aggregated'->>'views')::bigint, (p->'aggregated'->>'likes')::bigint,
    (p->'aggregated'->>'comments')::bigint, (p->'aggregated'->>'shares')::bigint,
    (p->>'publishedAt')::timestamptz, p->>'thumbnailUrl', c.fetched_at
  from social_accounts sa
  join analytics_cache c on c.cache_key = 'account:' || sa.postpeer_account_id || ':latest'
  cross join lateral jsonb_array_elements(c.payload->'posts') p
  cross join lateral (select p->'platforms'->0->>'platformPostUrl' as u) x
  where sa.user_id = p_user and public.sm_admin_for_user(p_user)
$$;

revoke all on function public.admin_live_posts(uuid) from public, anon;
grant execute on function public.admin_live_posts(uuid) to authenticated;
