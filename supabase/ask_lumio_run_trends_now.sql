-- =====================================================================
-- Ask Lumio: write this week's trend summaries now, instead of waiting for
-- Monday. Run it only after:
--   1. ask_lumio.sql has run (it creates the idea-trends-weekly job), and
--   2. the Claude key (ANTHROPIC_API_KEY) is saved in Supabase, and
--   3. idea-trends has been redeployed with the sign-in check off.
-- It calls the same thing the weekly job calls. The summaries take a few
-- minutes; then check with the query at the bottom (run it on its own).
-- =====================================================================

do $$
declare cmd text;
begin
  select command into cmd from cron.job where jobname = 'idea-trends-weekly';
  if cmd is null then raise exception 'Run ask_lumio.sql first: the idea-trends-weekly job is missing'; end if;
  execute cmd;
end $$;

-- A few minutes later, run this on its own: one row per country means it worked.
-- select country, created_at, length(brief) as characters from public.idea_trend_briefs order by created_at desc;
