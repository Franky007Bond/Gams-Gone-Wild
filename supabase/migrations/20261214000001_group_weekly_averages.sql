-- REQ-010: group average of weekly totals for the optional comparison (FR-4.12; SC-001, SC-003).
-- Members cannot read each other's activities (owner-only policies), so the average is computed
-- here, inside the database, and only averages leave: no user id, name, or per-member row.
--
-- Two independent checks sit behind the server's own gate:
--   * the caller must have turned the comparison on in their own member_settings, and
--   * a week is returned only when at least 3 members were active in it, so an average can never
--     be read back to one or two individuals. PROVISIONAL minimum (the specification does not
--     state one; 3 mirrors SC-019). Keep it in step with GROUP_AVERAGE_MIN_MEMBERS in
--     src/domain/training.ts.
-- "Average" is taken over the members who logged at least one session that week. PROVISIONAL:
-- the specification does not say whether inactive members count as zero.
-- Weeks run Monday to Sunday (date_trunc('week') is ISO); effort defaults to 5 (FR-2.16).

create function public.group_weekly_averages(p_from date, p_to date)
returns table (
  week_start date,
  avg_minutes numeric,
  avg_distance_km numeric,
  avg_ascent_m numeric,
  avg_load numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  with weekly as (
    select
      a.user_id,
      date_trunc('week', a.activity_date)::date as week_start,
      sum(a.duration_minutes) as minutes,
      sum(coalesce(a.distance_km, 0)) as distance_km,
      sum(coalesce(a.elevation_gain_m, 0)) as ascent_m,
      sum(a.duration_minutes * coalesce(a.effort, 5)) as load
    from public.activities a
    where a.activity_date >= p_from
      and a.activity_date <= p_to
      and exists (
        select 1
        from public.member_settings s
        where s.user_id = (select auth.uid()) and s.group_comparison
      )
    group by a.user_id, date_trunc('week', a.activity_date)
  )
  select
    w.week_start,
    avg(w.minutes),
    avg(w.distance_km),
    avg(w.ascent_m),
    avg(w.load)
  from weekly w
  group by w.week_start
  having count(*) >= 3
  order by w.week_start;
$$;

revoke all on function public.group_weekly_averages(date, date) from public, anon;
grant execute on function public.group_weekly_averages(date, date) to authenticated, service_role;
