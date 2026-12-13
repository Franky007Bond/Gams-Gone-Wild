// Code-level UI text catalogue (ARCHITECTURE.md: UI strings). English only in version 1;
// keeping strings here lets a later German localization replace one module (NFR-5.5).
// Sentence case everywhere (DESIGN.md Voice).
export const text = {
  appName: "Gams Gone Wild",
  skipToContent: "Skip to content",
  nav: {
    label: "Main navigation",
    home: "Home",
    progress: "Progress",
    log: "Log",
    logActivity: "Log activity",
    motivation: "Motivation",
    more: "More",
    feed: "Feed",
    resources: "Resources",
    profile: "Profile",
    settings: "Settings",
    organizer: "Organizer",
  },
  more: {
    title: "More",
  },
  astro: {
    name: "Astro",
    alt: "Astro, the group mascot",
  },
  // Shell placeholder until the home screen requirement supplies real Astro lines (FR-12.1).
  homePlaceholder: "Astro is warming up the trail. Your home screen is on its way.",
} as const;
