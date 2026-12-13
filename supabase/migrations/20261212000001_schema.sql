-- REQ-006: persistence schema (ARCHITECTURE.md "Persistence and derived data").
-- Enumerations and numeric ranges below are the ones the specification states.
-- Lengths and upper bounds the specification leaves silent are NOT invented here; they are
-- validated at the command boundary once decided (see PR notes).

create schema if not exists private;

-- Least privilege: nothing is reachable by default; 20261212000002_rls.sql grants per table.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from public, anon, authenticated;

create function private.touch_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Access, profiles, group settings
-- ---------------------------------------------------------------------------

-- One row only (FR-1.5, FR-9.5). The invite code is readable by Organizers only (SC-001).
create table public.group_settings (
  id boolean primary key default true check (id),
  invite_code text not null check (btrim(invite_code) <> ''),
  invite_code_updated_at timestamptz not null default now(),
  trek_start_date date
);

insert into public.group_settings (invite_code)
values (substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));

-- Presence of a row makes the user an Organizer. Written by the project owner / server only.
create table public.organizers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Public member profile (visible to every signed-in member for the feed).
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (btrim(display_name) <> ''),
  avatar_kind text not null check (avatar_kind in ('emoji', 'astro_pose')),
  avatar_value text not null check (btrim(avatar_value) <> ''),
  created_at timestamptz not null default now()
);

-- Private member preferences (FR-1.9, FR-1.12, FR-9.2, FR-4.12, FR-12.3).
create table public.member_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  privacy_acknowledged_at timestamptz,
  weekly_email_opt_in boolean not null default false,
  quiet_astro boolean not null default false,
  group_comparison boolean not null default false,
  updated_at timestamptz not null default now()
);
create trigger member_settings_touch before update on public.member_settings
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Activities, reactions, goals
-- ---------------------------------------------------------------------------

create table public.activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  activity_date date not null,
  activity_type text not null check (
    activity_type in (
      'hiking_walking', 'running', 'cycling', 'stair_vertical', 'strength', 'mobility_yoga', 'other'
    )
  ),
  duration_minutes integer not null check (duration_minutes > 0),
  distance_km numeric(6, 1) check (distance_km >= 0),
  elevation_gain_m integer check (elevation_gain_m >= 0),
  effort smallint check (effort between 1 and 10),
  notes text,
  imported boolean not null default false,
  only_totals boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index activities_user_date_idx on public.activities (user_id, activity_date desc);
create index activities_date_idx on public.activities (activity_date desc, created_at desc);
create trigger activities_touch before update on public.activities
  for each row execute function private.touch_updated_at();

-- One reaction per member per activity (FR-6.2, FR-6.3). The reaction key is Astro content.
create table public.cheers (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.activities (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  reaction text not null check (btrim(reaction) <> ''),
  created_at timestamptz not null default now(),
  unique (activity_id, user_id)
);
create index cheers_user_idx on public.cheers (user_id);

create table public.weekly_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  metric text not null check (metric in ('hours', 'ascent', 'distance', 'sessions')),
  target numeric(10, 2) not null check (target > 0),
  paused boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, metric)
);
create trigger weekly_goals_touch before update on public.weekly_goals
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Challenges and badges
-- ---------------------------------------------------------------------------

create table public.group_challenges (
  id uuid primary key default gen_random_uuid(),
  metric text not null check (metric in ('ascent', 'time', 'distance', 'sessions')),
  target numeric(12, 2) not null check (target > 0),
  period_start date not null,
  period_end date not null,
  status text not null default 'active' check (status in ('active', 'ended')),
  target_reached_at timestamptz,
  ended_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check (period_end >= period_start)
);
-- FR-4.20: at most one active challenge.
create unique index group_challenges_one_active_idx on public.group_challenges ((true)) where status = 'active';

-- Editable runtime catalogue (FR-12.6, SC-016). Values validated as in-range numbers on write.
create table public.badge_catalogue (
  key text primary key check (btrim(key) <> ''),
  family text not null check (
    family in ('consistency', 'climbing', 'distance_time', 'variety', 'one_off', 'group')
  ),
  name text not null check (btrim(name) <> ''),
  description text not null,
  criterion text not null check (btrim(criterion) <> ''),
  threshold numeric(12, 2) check (threshold is null or threshold > 0),
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Earned badges are permanent (FR-5.3); the catalogue row can be deactivated but not deleted.
create table public.user_badges (
  user_id uuid not null references public.profiles (id) on delete cascade,
  badge_key text not null references public.badge_catalogue (key) on delete restrict,
  earned_at timestamptz not null default now(),
  primary key (user_id, badge_key)
);

-- Group badges carry no member reference, so member removal keeps them (FR-1.14).
create table public.group_badges (
  badge_key text primary key references public.badge_catalogue (key) on delete restrict,
  challenge_id uuid references public.group_challenges (id) on delete set null,
  earned_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Runtime content: motivation, resources, Astro lines
-- ---------------------------------------------------------------------------

-- seed_key identifies rows created from versioned seed files so seeding can be add-only (AQ-5).
create table public.motivation_items (
  id uuid primary key default gen_random_uuid(),
  seed_key text unique,
  kind text not null check (kind in ('pep_talk', 'quote', 'video')),
  body text not null check (btrim(body) <> ''),
  attribution text,
  video_url text check (video_url is null or video_url ~ '^https://'),
  mood_tags text[] not null default '{}'
    check (mood_tags <@ array['tired', 'no_time', 'bad_weather', 'sore_muscles', 'just_lazy']),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  -- ON DELETE SET NULL keeps approved suggestions without attribution after removal (FR-1.14).
  suggested_by uuid references public.profiles (id) on delete set null,
  reviewed_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  check (kind <> 'video' or video_url is not null)
);
create index motivation_items_status_idx on public.motivation_items (status);

create table public.resources (
  id uuid primary key default gen_random_uuid(),
  seed_key text unique,
  category text not null check (
    category in (
      'hiking_strength', 'stairs_vertical', 'mobility_injury_prevention',
      'endurance', 'dolomites_route_safety', 'gear'
    )
  ),
  title text not null check (btrim(title) <> ''),
  description text not null default '',
  url text not null check (url ~ '^https://'),
  suggestion_note text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  suggested_by uuid references public.profiles (id) on delete set null,
  reviewed_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now()
);
create index resources_status_idx on public.resources (status, category);

-- FR-7.7: a member's saved motivation items (own rows only).
create table public.favorites (
  user_id uuid not null references public.profiles (id) on delete cascade,
  motivation_item_id uuid not null references public.motivation_items (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, motivation_item_id)
);

-- FR-7.13, FR-8.6, FR-10.3: broken-link / unavailable-video flags for Organizers.
create table public.content_flags (
  id uuid primary key default gen_random_uuid(),
  resource_id uuid references public.resources (id) on delete cascade,
  motivation_item_id uuid references public.motivation_items (id) on delete cascade,
  source text not null check (source in ('member_report', 'system_detected')),
  reported_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  check ((resource_id is not null)::int + (motivation_item_id is not null)::int = 1)
);

create table public.astro_lines (
  id uuid primary key default gen_random_uuid(),
  seed_key text unique,
  situation text not null check (
    situation in (
      'welcome', 'home', 'logging', 'badge', 'goal', 'analysis', 'trend', 'rest',
      'empty', 'motivation', 'countdown', 'loading', 'error', 'not_found'
    )
  ),
  body text not null check (btrim(body) <> ''),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index astro_lines_situation_idx on public.astro_lines (situation) where active;

-- ---------------------------------------------------------------------------
-- Analytics counter and recap sent record
-- ---------------------------------------------------------------------------

-- SC-006: event name, day, count only. No identity, cookie, health, or per-person column.
create table public.analytics_events (
  event_name text not null check (
    event_name in (
      'page_view', 'activity_log_started', 'activity_saved_manual', 'activity_saved_import',
      'import_error', 'motivation_used', 'mood_picker_used', 'favorite_saved',
      'resource_opened', 'badge_shelf_opened', 'weekly_email_opt_in'
    )
  ),
  day date not null,
  count bigint not null default 0 check (count >= 0),
  primary key (event_name, day)
);

-- SC-014: one sent record per member per ISO week.
create table public.recap_sent (
  user_id uuid not null references public.profiles (id) on delete cascade,
  iso_year integer not null,
  iso_week integer not null check (iso_week between 1 and 53),
  sent_at timestamptz not null default now(),
  primary key (user_id, iso_year, iso_week)
);
