-- REQ-013: weekly group data for the highlights "most varied week" and "biggest comeback"
-- (FR-6.5, FR-6.6; SC-001, SC-003). Members cannot read each other's activities (owner-only
-- policies), so the weekly figures are computed here and only whole-group numbers leave: no user
-- id, name, or per-member row.
--
-- A week is returned only when at least 3 members were active in it, so a figure can never be
-- read back to one or two individuals. PROVISIONAL minimum (the specification does not state
-- one; 3 mirrors SC-019). Keep it in step with HIGHLIGHT_MIN_MEMBERS in src/domain/feed.ts.
-- Only-totals activities count: the group totals include them (FR-6.8), and the figures reveal
-- neither who nor which activity. Weeks run Monday to Sunday (date_trunc('week') is ISO).

create function public.group_weekly_highlights(p_from date, p_to date)
returns table (
  week_start date,
  total_minutes bigint,
  activity_types integer,
  active_members integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    date_trunc('week', a.activity_date)::date as week_start,
    sum(a.duration_minutes)::bigint as total_minutes,
    count(distinct a.activity_type)::integer as activity_types,
    count(distinct a.user_id)::integer as active_members
  from public.activities a
  where (select auth.uid()) is not null
    and a.activity_date >= p_from
    and a.activity_date <= p_to
  group by date_trunc('week', a.activity_date)
  having count(distinct a.user_id) >= 3
  order by week_start;
$$;

revoke all on function public.group_weekly_highlights(date, date) from public, anon;
grant execute on function public.group_weekly_highlights(date, date) to authenticated, service_role;
