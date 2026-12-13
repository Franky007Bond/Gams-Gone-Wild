import type { IconName } from "./navigation";

// Simple 24px outline icons. They are decorative: every use sits beside a text label
// (NFR-3.5), so they are hidden from assistive technology.
const paths: Record<IconName, string> = {
  home: "M3 11 12 4l9 7M5 10v10h14V10M10 20v-6h4v6",
  progress: "M4 20V10M10 20V4M16 20v-8M22 20H2",
  plus: "M12 5v14M5 12h14",
  motivation: "M12 21s-8-5.3-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.7-8 11-8 11Z",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  feed: "M4 6h16M4 12h16M4 18h10",
  resources: "M5 4h10a4 4 0 0 1 4 4v12H9a4 4 0 0 1-4-4V4ZM9 8h6M9 12h6",
  profile: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0",
  settings: "M4 7h10M18 7h2M4 17h2M10 17h10M16 4v6M8 14v6",
  organizer: "M6 21V4M6 5h12l-2.5 4L18 13H6",
};

export function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="gw-nav-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={paths[name]} />
    </svg>
  );
}
