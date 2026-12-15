-- REQ-017 / DQ-1: "Pose keys are what message lines store." An Astro line may name the pose that
-- goes with it; null leaves the pose to the screen. The key set is the twelve DQ-1 poses.
alter table public.astro_lines
  add column pose text
    check (
      pose is null or pose in (
        'wave', 'cheer', 'celebrate', 'highfive', 'flex', 'hike',
        'think', 'sleep', 'point', 'oops', 'summit', 'snack'
      )
    );
