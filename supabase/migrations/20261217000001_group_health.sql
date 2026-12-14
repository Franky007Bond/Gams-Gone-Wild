-- REQ-016: group health figures for Organizers (FR-10.6, FR-10.7, FR-13.3; SC-001, SC-003, SC-019).
-- Members cannot read each other's activities (owner-only policies), so the whole-group figures
-- are computed here and only numbers leave: no user id, name, or per-member row.
--
-- The function checks the Organizer role itself and refuses everyone else, so a Member who calls
-- it directly gets an error and no figures. It returns the exact inactive count to the server
-- only; the server turns it into "fewer than 3" below 3 before anything reaches a browser
-- (SC-019, src/domain/health.ts). The week and the inactivity cut-off are supplied by the server
-- so the day boundaries match the rest of the application.
--
-- "Inactive" means no session on or after p_inactive_since, which the server sets to 13 days
-- before today, so the last session was at least 14 days ago or there is none. PROVISIONAL: the
-- specification does not say whether a member who joined less than 14 days ago counts.

create function public.group_health(
  p_week_start date,
  p_week_end date,
  p_inactive_since date
)
returns table (
  members integer,
  active_this_week integer,
  sessions_this_week bigint,
  minutes_this_week bigint,
  sessions_total bigint,
  minutes_total bigint,
  inactive integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_organizer() then
    raise exception 'only an Organizer may read the group health figures' using errcode = '42501';
  end if;

  return query
  select
    (select count(*) from public.profiles)::integer,
    (
      select count(distinct a.user_id)
      from public.activities a
      where a.activity_date between p_week_start and p_week_end
    )::integer,
    (
      select count(*) from public.activities a
      where a.activity_date between p_week_start and p_week_end
    )::bigint,
    (
      select coalesce(sum(a.duration_minutes), 0) from public.activities a
      where a.activity_date between p_week_start and p_week_end
    )::bigint,
    (select count(*) from public.activities)::bigint,
    (select coalesce(sum(a.duration_minutes), 0) from public.activities a)::bigint,
    (
      select count(*)
      from public.profiles p
      where not exists (
        select 1 from public.activities a
        where a.user_id = p.id and a.activity_date >= p_inactive_since
      )
    )::integer;
end;
$$;

revoke all on function public.group_health(date, date, date) from public, anon;
grant execute on function public.group_health(date, date, date) to authenticated, service_role;
