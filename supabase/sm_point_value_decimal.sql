-- =====================================================================
-- Super Moms: a point can be worth part of a shilling (Kenya: KES 1.5)
--
-- point_value was a whole number (UGX 50). Kenya campaigns use KES 1.5,
-- converted from UGX 50 at about 0.030 KES per UGX. Nothing in the
-- database calculates with point_value; the app rounds bonuses down to
-- whole shillings. Existing values (50) stay exactly the same.
-- Safe to run more than once.
-- =====================================================================

alter table public.sm_campaigns alter column point_value type numeric(10, 2);
alter table public.sm_campaigns alter column point_value set default 50;

-- Check: should show numeric(10,2) and default 50
select format_type(a.atttypid, a.atttypmod) as type, pg_get_expr(d.adbin, d.adrelid) as default_value
  from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
 where a.attrelid = 'public.sm_campaigns'::regclass and a.attname = 'point_value';
