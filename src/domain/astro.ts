/**
 * Astro poses (DQ-1, DESIGN.md). The pose key is what message lines and a later pose avatar
 * store; the file is where the delivered artwork lives in `public/astro/`. This is the only
 * place that names the artwork files, and the pose set is closed so no path is ever built from
 * free text.
 */
export const ASTRO_POSE_FILES = {
  wave: "astro-wave.png",
  cheer: "astro-armsup.png",
  celebrate: "astro-jumping.png",
  highfive: "astro-high5.png",
  flex: "astro-flexing.png",
  hike: "astro-walking.png",
  think: "astro-thinking.png",
  sleep: "astro-napping.png",
  point: "astro-pointing.png",
  oops: "astro-tripped.png",
  summit: "astro-flag.png",
  snack: "astro-snack.png",
} as const;

export type AstroPose = keyof typeof ASTRO_POSE_FILES;

export const ASTRO_POSES = Object.keys(ASTRO_POSE_FILES) as AstroPose[];

/** Pose used when none is given or the key is not one of the twelve. */
export const DEFAULT_ASTRO_POSE: AstroPose = "wave";

const ASTRO_PUBLIC_PATH = "/astro/";

export function isAstroPose(value: unknown): value is AstroPose {
  return typeof value === "string" && Object.hasOwn(ASTRO_POSE_FILES, value);
}

/** Maps any input to one of the twelve poses; anything else is the default pose. */
export function resolveAstroPose(value: unknown): AstroPose {
  return isAstroPose(value) ? value : DEFAULT_ASTRO_POSE;
}

export function astroPoseSrc(pose: AstroPose): string {
  return `${ASTRO_PUBLIC_PATH}${ASTRO_POSE_FILES[pose]}`;
}

const CELEBRATORY: ReadonlySet<AstroPose> = new Set([
  "celebrate",
  "highfive",
  "flex",
  "summit",
  "snack",
]);

/**
 * The closest pose to show when a pose file cannot load (FR-12.7): cheer for celebratory poses,
 * wave otherwise, and cheer for wave itself so a failed default still has a different file.
 */
export function fallbackAstroPose(pose: AstroPose): AstroPose {
  if (pose === "wave") return "cheer";
  return CELEBRATORY.has(pose) ? "cheer" : "wave";
}
