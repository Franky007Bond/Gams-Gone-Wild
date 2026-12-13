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
  // Progress screen (REQ-010). Astro lines are placeholders until the Astro message system
  // (REQ-017) supplies the real ones (FR-12.1). Never shaming, never medical (FR-4.10, FR-4.11).
  progress: {
    title: "Progress",
    rangeLabel: "Time range",
    ranges: { "7d": "Last 7 days", "4w": "Last 4 weeks", all: "Since the start" },
    metrics: {
      sessions: "Sessions",
      time: "Training time",
      distance: "Distance",
      ascent: "Ascent",
    },
    charts: {
      daily: "per day",
      weekly: "per week",
      time: "Training time",
      distance: "Distance",
      ascent: "Ascent",
      weekOf: "Week of",
    },
    sharesTitle: "Where your time went",
    sharesOfTime: "of training time",
    load: {
      title: "Training load this week",
      explain:
        "Load is minutes times effort, added up for the week. Astro compares it with the average of your previous weeks.",
      value: "Load this week",
      baseline: "Your usual week",
      weeksUsed: "Based on your previous",
      weeksUnit: "weeks",
      weekUnit: "week",
      estimated: "Includes sessions without effort, counted as a 5.",
      labels: { light: "Light week", steady: "Steady week", strong: "Strong week" },
      percentOf: "of your usual week",
    },
    trend: {
      gentle:
        "Your load is climbing this week. Astro suggests building up gently and noticing how your body feels.",
      strong:
        "That is a big jump from your usual week. Astro suggests easing the next sessions so your body can catch up.",
      disclaimer: "This is a rule of thumb, not medical advice.",
    },
    comments: {
      first_week:
        "First weeks on the trail! Astro will compare your weeks once there is a bit more history.",
      light: "A lighter week. Rest is part of training, and Astro is happy you are here.",
      steady: "Steady as a chamois. Astro likes this rhythm.",
      strong: "A strong week! Astro is impressed.",
    },
    empty: {
      no_activities:
        "Nothing here yet. Log your first activity and Astro will start drawing your trail.",
      none_in_range:
        "A quiet stretch. Pick a longer range, or log a session and Astro will fill this in.",
    },
    comparison: {
      title: "Compare with the group",
      explain: "See your weekly totals next to the group average. No individuals are shown.",
      toggle: "Show group comparison",
      save: "Save",
      saved: "Saved.",
      unavailable: "Astro tripped over a root and could not save that. Please try again.",
      week: "Week",
      you: "You",
      group: "Group average",
      load: "Load",
      noAverage: "Not enough group data yet",
      none: "Astro needs a few more active members before an average can be shown.",
      off: "The comparison is off. Turn it on to see how your weeks sit next to the group average.",
    },
  },
  activity: {
    logTitle: "Log activity",
    listTitle: "Your activities",
    editTitle: "Edit activity",
    emptyList: "No activities yet. Astro is ready to cheer for your first one.",
    // Placeholder lines until the Astro message system (REQ-017) supplies the real ones (FR-12.1).
    savedCelebration: "Nice one! Astro is doing a tiny victory dance.",
    deletedNote: "Activity deleted.",
    fields: {
      type: "Activity type",
      date: "Date",
      durationMinutes: "Duration (minutes)",
      distanceKm: "Distance (km)",
      elevationGainM: "Elevation gain (m)",
      effort: "Effort",
      notes: "Notes",
      onlyTotals: "Only totals: other members see just the numbers",
    },
    moreDetails: "More details",
    effortLow: "1 is barely noticed",
    effortHigh: "10 is Astro had to carry me",
    effortOptional: "Optional. Without it, Astro counts a 5 and marks it as estimated.",
    types: {
      hiking_walking: "Hiking or walking",
      running: "Running",
      cycling: "Cycling",
      stair_vertical: "Stair or vertical training",
      strength: "Strength",
      mobility_yoga: "Mobility or yoga",
      other: "Other",
    },
    actions: {
      save: "Save activity",
      saveChanges: "Save changes",
      logAnother: "Log another activity",
      keepEditing: "Keep editing",
      viewAll: "See your activities",
      edit: "Edit",
      delete: "Delete activity",
      confirmDelete: "Yes, delete it",
      keep: "Keep it",
      logFirst: "Log an activity",
    },
    tags: { imported: "Imported", estimated: "Effort estimated", onlyTotals: "Only totals" },
    deleteQuestion: "Delete this activity?",
    deleteExplain: "This cannot be undone. Your analysis, goals, and totals update right away.",
    newBadges: "New badges",
    errors: {
      required: "Please fill this in.",
      invalid: "That does not look right. Please check it.",
      outOfRange: "That number is outside the allowed range.",
      tooLong: "That is a bit long. Please shorten it.",
      futureDate: "Pick today or an earlier day.",
      form: "Please check the highlighted fields.",
      unavailable: "Astro tripped over a root and could not save that. Please try again.",
      notFound: "Astro could not find that activity.",
    },
  },
} as const;
