-- REQ-011: remember the highest goal milestone already announced for a week, so each reaction
-- (50%, 100%, exceeded) is shown once per goal and week (FR-4.17). Own-row policies on
-- public.weekly_goals already cover these columns: a member can only touch their own goal rows.

alter table public.weekly_goals
  add column milestone_week date,
  add column milestone_level smallint not null default 0 check (milestone_level between 0 and 3);
