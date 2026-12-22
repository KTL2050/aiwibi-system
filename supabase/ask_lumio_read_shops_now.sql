-- =====================================================================
-- Ask Lumio: read Aiwibi's products from the three shops now, instead of
-- waiting for Monday (aiwibi-uganda.com, aiwibi.ke, aiwibi.com).
-- Only the shops: the trend research (which costs money) is not re-run.
-- Run it after ask_lumio_data.sql, and after idea-trends is redeployed.
-- It reuses the weekly job's own call, so no secret is in this file.
-- =====================================================================

do $$
declare cmd text;
begin
  select command into cmd from cron.job where jobname = 'idea-trends-weekly';
  if cmd is null then raise exception 'Run ask_lumio.sql first: the idea-trends-weekly job is missing'; end if;
  if position('timeout_milliseconds' in cmd) = 0 then raise exception 'Unexpected weekly job command; ask Claude to check it'; end if;
  cmd := replace(cmd, 'timeout_milliseconds', $b$body:='{"only":"shops"}'::jsonb, timeout_milliseconds$b$);
  execute cmd;
end $$;

-- About a minute later, run this on its own: one row per shop with its product count.
-- select country, shop, count(*) as products, max(updated_at) as read_at from public.aiwibi_products group by 1, 2 order by 1;
