-- REQ-012: group challenge progress and atomic replace (FR-4.20-FR-4.24; SC-001, SC-003).
--
-- Members cannot read each other's activities (owner-only policies), so shared challenge progress
-- is summed here, inside the database, and only the four group totals leave: no user id, name, or
-- per-member row. Only-totals activities count (FR-6.8).

create function public.group_challenge_progress(p_challenge_id uuid)
returns table (
  sessions bigint,
  minutes bigint,
  ascent_m bigint,
  distance_km numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    count(a.id)::bigint,
    coalesce(sum(a.duration_minutes), 0)::bigint,
    coalesce(sum(a.elevation_gain_m), 0)::bigint,
    coalesce(sum(a.distance_km), 0)::numeric
  from public.group_challenges c
  left join public.activities a
    on a.activity_date >= c.period_start and a.activity_date <= c.period_end
  where c.id = p_challenge_id
    and (select auth.uid()) is not null;
$$;

revoke all on function public.group_challenge_progress(uuid) from public, anon;
grant execute on function public.group_challenge_progress(uuid) to authenticated, service_role;

-- FR-4.23: ending the active challenge and starting the next one is one transaction, so a failed
-- start never leaves the group without its challenge and two can never be active (the partial
-- unique index is the last line of defence). Runs as the caller: the Organizer policies on
-- group_challenges apply as well as the explicit check below.
create function public.start_group_challenge(
  p_metric text,
  p_target numeric,
  p_period_start date,
  p_period_end date
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not private.is_organizer() then
    raise exception 'only an Organizer may manage the group challenge' using errcode = '42501';
  end if;

  update public.group_challenges
    set status = 'ended', ended_at = now()
    where status = 'active';

  insert into public.group_challenges (metric, target, period_start, period_end, created_by)
  values (p_metric, p_target, p_period_start, p_period_end, (select auth.uid()))
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.start_group_challenge(text, numeric, date, date) from public, anon;
grant execute on function public.start_group_challenge(text, numeric, date, date)
  to authenticated, service_role;
