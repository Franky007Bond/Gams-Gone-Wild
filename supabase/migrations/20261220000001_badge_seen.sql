-- Badge celebration: a member sees the "you earned a badge" moment once. `seen_at` is null for a
-- badge whose moment has not been shown yet. Badges that exist today count as already seen, so
-- nobody gets confetti for old badges. Members still only read their own rows; the mark is
-- written by the server (service role), like the award itself (SC-004).

alter table public.user_badges add column seen_at timestamptz;

update public.user_badges set seen_at = now();
