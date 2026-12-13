-- REQ-006: row-level policies, grants, and authorized read views (SC-001, SC-003, SC-006,
-- SC-013, SC-016, SC-018, SC-019). Deny by default: every table has RLS enabled, `anon`
-- gets nothing, and `authenticated` gets only the grants below, narrowed again by policies.
-- Server-only writes (badge awards, recap records, analytics, seeding, member removal) use
-- the service-role client (SC-004), which bypasses RLS and is never sent to the browser.

-- ---------------------------------------------------------------------------
-- Helpers (private schema is not exposed through the API)
-- ---------------------------------------------------------------------------

create function private.is_organizer() returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.organizers o where o.user_id = (select auth.uid()));
$$;

create function private.activity_owner(p_activity_id uuid) returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select a.user_id from public.activities a where a.id = p_activity_id;
$$;

revoke all on function private.is_organizer() from public;
revoke all on function private.activity_owner(uuid) from public;
grant usage on schema private to authenticated, service_role;
grant execute on function private.is_organizer() to authenticated, service_role;
grant execute on function private.activity_owner(uuid) to authenticated, service_role;

-- SC-006: only the server-side event boundary (service role) may count events.
create function public.record_event(p_event_name text) returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.analytics_events (event_name, day, count)
  values (p_event_name, (now() at time zone 'utc')::date, 1)
  on conflict (event_name, day) do update set count = public.analytics_events.count + 1;
$$;
revoke all on function public.record_event(text) from public, anon, authenticated;
grant execute on function public.record_event(text) to service_role;

-- ---------------------------------------------------------------------------
-- Enable RLS everywhere
-- ---------------------------------------------------------------------------

alter table public.group_settings enable row level security;
alter table public.organizers enable row level security;
alter table public.profiles enable row level security;
alter table public.member_settings enable row level security;
alter table public.activities enable row level security;
alter table public.cheers enable row level security;
alter table public.weekly_goals enable row level security;
alter table public.group_challenges enable row level security;
alter table public.badge_catalogue enable row level security;
alter table public.user_badges enable row level security;
alter table public.group_badges enable row level security;
alter table public.motivation_items enable row level security;
alter table public.favorites enable row level security;
alter table public.resources enable row level security;
alter table public.content_flags enable row level security;
alter table public.astro_lines enable row level security;
alter table public.analytics_events enable row level security;
alter table public.recap_sent enable row level security;

-- ---------------------------------------------------------------------------
-- Access, profiles, settings
-- ---------------------------------------------------------------------------

grant select, update on public.group_settings to authenticated;
create policy group_settings_organizer_select on public.group_settings
  for select to authenticated using (private.is_organizer());
create policy group_settings_organizer_update on public.group_settings
  for update to authenticated using (private.is_organizer()) with check (private.is_organizer());

grant select on public.organizers to authenticated;
create policy organizers_select on public.organizers
  for select to authenticated using (user_id = (select auth.uid()) or private.is_organizer());

grant select, insert, update on public.profiles to authenticated;
create policy profiles_select_members on public.profiles
  for select to authenticated using (true);
create policy profiles_insert_own on public.profiles
  for insert to authenticated with check (id = (select auth.uid()));
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

grant select, insert, update on public.member_settings to authenticated;
create policy member_settings_select_own on public.member_settings
  for select to authenticated using (user_id = (select auth.uid()));
create policy member_settings_insert_own on public.member_settings
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy member_settings_update_own on public.member_settings
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Members need the trek date for the countdown (FR-9.6) but never the invite code.
create view public.group_info with (security_invoker = false) as
  select g.trek_start_date
  from public.group_settings g
  where (select auth.uid()) is not null;
revoke all on public.group_info from public, anon;
grant select on public.group_info to authenticated;

-- ---------------------------------------------------------------------------
-- Activities: owner-only on the table (FR-2.13); group reads go through masked views
-- ---------------------------------------------------------------------------

grant select, insert, update, delete on public.activities to authenticated;
create policy activities_select_own on public.activities
  for select to authenticated using (user_id = (select auth.uid()));
create policy activities_insert_own on public.activities
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy activities_update_own on public.activities
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy activities_delete_own on public.activities
  for delete to authenticated using (user_id = (select auth.uid()));

-- FR-6.1, FR-6.7, FR-6.8: other members see only the numbers of an only-totals activity.
-- Effort is never exposed to other members.
create view public.feed_activities with (security_invoker = false) as
  select
    a.id,
    a.user_id,
    a.activity_date,
    a.created_at,
    a.duration_minutes,
    a.distance_km,
    a.elevation_gain_m,
    a.imported,
    case when a.only_totals and a.user_id <> (select auth.uid()) then null else a.activity_type end as activity_type,
    case when a.only_totals and a.user_id <> (select auth.uid()) then null else a.notes end as notes
  from public.activities a
  where (select auth.uid()) is not null;
revoke all on public.feed_activities from public, anon;
grant select on public.feed_activities to authenticated;

-- FR-6.4, FR-6.8: group totals count every activity, including only-totals ones.
create view public.group_totals with (security_invoker = false) as
  select
    count(*)::bigint as sessions,
    coalesce(sum(a.duration_minutes), 0)::bigint as total_minutes,
    coalesce(sum(a.elevation_gain_m), 0)::bigint as total_ascent_m,
    coalesce(sum(a.distance_km), 0)::numeric as total_distance_km
  from public.activities a
  where (select auth.uid()) is not null;
revoke all on public.group_totals from public, anon;
grant select on public.group_totals to authenticated;

-- ---------------------------------------------------------------------------
-- Cheers and goals
-- ---------------------------------------------------------------------------

grant select, insert, delete on public.cheers to authenticated;
grant update (reaction) on public.cheers to authenticated;
create policy cheers_select_members on public.cheers
  for select to authenticated using (true);
-- A member reacts only to another member's existing activity.
create policy cheers_insert_own on public.cheers
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and private.activity_owner(activity_id) is not null
    and private.activity_owner(activity_id) <> (select auth.uid())
  );
create policy cheers_update_own on public.cheers
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy cheers_delete_own on public.cheers
  for delete to authenticated using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.weekly_goals to authenticated;
create policy weekly_goals_select_own on public.weekly_goals
  for select to authenticated using (user_id = (select auth.uid()));
create policy weekly_goals_insert_own on public.weekly_goals
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy weekly_goals_update_own on public.weekly_goals
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy weekly_goals_delete_own on public.weekly_goals
  for delete to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Challenges and badges
-- ---------------------------------------------------------------------------

grant select, insert, update, delete on public.group_challenges to authenticated;
create policy group_challenges_select_members on public.group_challenges
  for select to authenticated using (true);
create policy group_challenges_organizer_insert on public.group_challenges
  for insert to authenticated with check (private.is_organizer());
create policy group_challenges_organizer_update on public.group_challenges
  for update to authenticated using (private.is_organizer()) with check (private.is_organizer());
create policy group_challenges_organizer_delete on public.group_challenges
  for delete to authenticated using (private.is_organizer());

grant select, insert, update, delete on public.badge_catalogue to authenticated;
create policy badge_catalogue_select on public.badge_catalogue
  for select to authenticated using (active or private.is_organizer());
create policy badge_catalogue_organizer_insert on public.badge_catalogue
  for insert to authenticated with check (private.is_organizer());
create policy badge_catalogue_organizer_update on public.badge_catalogue
  for update to authenticated using (private.is_organizer()) with check (private.is_organizer());
create policy badge_catalogue_organizer_delete on public.badge_catalogue
  for delete to authenticated using (private.is_organizer());

-- Awards are written by the server operation only (service role); members read their own.
grant select on public.user_badges to authenticated;
create policy user_badges_select_own on public.user_badges
  for select to authenticated using (user_id = (select auth.uid()));

grant select on public.group_badges to authenticated;
create policy group_badges_select_members on public.group_badges
  for select to authenticated using (true);

-- ---------------------------------------------------------------------------
-- Runtime content (SC-016): Organizers write; member suggestions stay pending
-- ---------------------------------------------------------------------------

grant select, insert, update, delete on public.motivation_items to authenticated;
create policy motivation_items_select on public.motivation_items
  for select to authenticated using (
    status = 'approved' or suggested_by = (select auth.uid()) or private.is_organizer()
  );
create policy motivation_items_member_suggest on public.motivation_items
  for insert to authenticated with check (
    private.is_organizer()
    or (
      status = 'pending'
      and kind in ('video', 'quote')
      and suggested_by = (select auth.uid())
      and reviewed_by is null
      and approved_at is null
      and seed_key is null
    )
  );
create policy motivation_items_organizer_update on public.motivation_items
  for update to authenticated using (private.is_organizer()) with check (private.is_organizer());
create policy motivation_items_organizer_delete on public.motivation_items
  for delete to authenticated using (private.is_organizer());

grant select, insert, update, delete on public.resources to authenticated;
create policy resources_select on public.resources
  for select to authenticated using (
    status = 'approved' or suggested_by = (select auth.uid()) or private.is_organizer()
  );
create policy resources_member_suggest on public.resources
  for insert to authenticated with check (
    private.is_organizer()
    or (
      status = 'pending'
      and suggested_by = (select auth.uid())
      and reviewed_by is null
      and approved_at is null
      and seed_key is null
    )
  );
create policy resources_organizer_update on public.resources
  for update to authenticated using (private.is_organizer()) with check (private.is_organizer());
create policy resources_organizer_delete on public.resources
  for delete to authenticated using (private.is_organizer());

-- Favorites: only the member sees their own; the item must be visible to them.
grant select, insert, delete on public.favorites to authenticated;
create policy favorites_select_own on public.favorites
  for select to authenticated using (user_id = (select auth.uid()));
create policy favorites_insert_own on public.favorites
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.motivation_items m
      where m.id = motivation_item_id and m.status = 'approved'
    )
  );
create policy favorites_delete_own on public.favorites
  for delete to authenticated using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.content_flags to authenticated;
create policy content_flags_member_report on public.content_flags
  for insert to authenticated with check (
    source = 'member_report' and reported_by = (select auth.uid()) and resolved_at is null
  );
create policy content_flags_organizer_select on public.content_flags
  for select to authenticated using (private.is_organizer());
create policy content_flags_organizer_update on public.content_flags
  for update to authenticated using (private.is_organizer()) with check (private.is_organizer());
create policy content_flags_organizer_delete on public.content_flags
  for delete to authenticated using (private.is_organizer());

grant select, insert, update, delete on public.astro_lines to authenticated;
create policy astro_lines_select on public.astro_lines
  for select to authenticated using (active or private.is_organizer());
create policy astro_lines_organizer_insert on public.astro_lines
  for insert to authenticated with check (private.is_organizer());
create policy astro_lines_organizer_update on public.astro_lines
  for update to authenticated using (private.is_organizer()) with check (private.is_organizer());
create policy astro_lines_organizer_delete on public.astro_lines
  for delete to authenticated using (private.is_organizer());

-- ---------------------------------------------------------------------------
-- Analytics counter and recap record: server-only (SC-006, SC-014)
-- ---------------------------------------------------------------------------

-- Organizers read the aggregate rows; nobody writes through the API.
grant select on public.analytics_events to authenticated;
create policy analytics_events_organizer_select on public.analytics_events
  for select to authenticated using (private.is_organizer());

-- recap_sent: RLS on, no grants and no policies for anon or authenticated.
