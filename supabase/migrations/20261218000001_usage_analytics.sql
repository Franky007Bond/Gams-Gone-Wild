-- REQ-019: usage analytics totals for Organizers (FR-10.7, FR-13.1; SC-001, SC-003, SC-006).
-- The counter holds only event name, day, and count, so these totals can name no member. The
-- function still checks the Organizer role itself and refuses everyone else, so a Member who
-- calls it directly gets an error and no figures, and it returns one row per event instead of
-- the daily rows (which would pass the API row limit within a few months).
--
-- The week and the 30-day start are supplied by the server so the day boundaries match the rest
-- of the application (src/domain/usage.ts).

create function public.usage_analytics(
  p_week_start date,
  p_month_start date
)
returns table (
  event text,
  this_week bigint,
  last_30_days bigint,
  total bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_organizer() then
    raise exception 'only an Organizer may read the usage analytics' using errcode = '42501';
  end if;

  return query
  select
    e.event_name,
    coalesce(sum(e.count) filter (where e.day >= p_week_start), 0)::bigint,
    coalesce(sum(e.count) filter (where e.day >= p_month_start), 0)::bigint,
    coalesce(sum(e.count), 0)::bigint
  from public.analytics_events e
  group by e.event_name
  order by e.event_name;
end;
$$;

revoke all on function public.usage_analytics(date, date) from public, anon;
grant execute on function public.usage_analytics(date, date) to authenticated, service_role;
