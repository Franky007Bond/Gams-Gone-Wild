import { describe, expect, it } from "vitest";
import {
  BADGE_FAMILIES,
  CRITERION_KINDS,
  buildGroupBadges,
  buildShelf,
  earnedGroupKeys,
  earnedMemberKeys,
  everyoneActiveInSomeWeek,
  isBadgeFamily,
  isCriterionKind,
  measureGroup,
  measureMember,
  readCatalogue,
  toBadgeDefinition,
  type BadgeDefinition,
  type BadgeSession,
  type CriterionKind,
  type GroupFacts,
  type MemberFacts,
} from "./badges";
import type { BadgeCatalogueRow } from "./records";

// 2026-12-14 is a Monday. Weeks: 2026-11-30, 12-07, 12-14 ...
const TODAY = "2026-12-14";

function session(date: string, overrides: Partial<BadgeSession> = {}): BadgeSession {
  return {
    date,
    type: "hiking_walking",
    durationMinutes: 60,
    distanceKm: null,
    elevationGainM: null,
    effortForLoad: 5,
    effortEstimated: true,
    imported: false,
    ...overrides,
  };
}

function facts(sessions: BadgeSession[] = [], overrides: Partial<MemberFacts> = {}): MemberFacts {
  return {
    sessions,
    today: TODAY,
    cheersGiven: 0,
    favoritesSaved: 0,
    approvedSuggestions: 0,
    ...overrides,
  };
}

function row(overrides: Partial<BadgeCatalogueRow> = {}): BadgeCatalogueRow {
  return {
    key: "first-steps",
    family: "consistency",
    name: "First Steps",
    description: "Log a first session",
    criterion: "sessions_total",
    threshold: 1,
    sort_order: 1,
    active: true,
    ...overrides,
  };
}

function rule(kind: CriterionKind, threshold: number | null, key: string = kind): BadgeDefinition {
  return {
    key,
    family:
      kind.startsWith("group") || kind === "everyone_active" || kind === "challenge_completed"
        ? "group"
        : "consistency",
    name: key,
    description: "",
    kind,
    threshold,
    sortOrder: 0,
  };
}

function earnedBy(kind: CriterionKind, threshold: number | null, member: MemberFacts): boolean {
  return earnedMemberKeys([rule(kind, threshold)], member).length === 1;
}

describe("REQ-012 catalogue validation (AC-05)", () => {
  it("AC-05 accepts a valid row and keeps the threshold as a number", () => {
    expect(toBadgeDefinition(row({ threshold: "2.00" }))).toMatchObject({
      key: "first-steps",
      kind: "sessions_total",
      threshold: 2,
    });
  });

  it("AC-05 ignores an inactive row, an unknown family, and an unknown criterion", () => {
    expect(toBadgeDefinition(row({ active: false }))).toBeNull();
    expect(toBadgeDefinition(row({ family: "legendary" }))).toBeNull();
    expect(toBadgeDefinition(row({ criterion: "free_stuff" }))).toBeNull();
    expect(toBadgeDefinition(row({ criterion: "__proto__" }))).toBeNull();
  });

  it("AC-05 ignores a row whose key is blank", () => {
    expect(toBadgeDefinition(row({ key: "  " }))).toBeNull();
  });

  it("AC-05 keeps group criteria in the group family and member criteria out of it", () => {
    expect(toBadgeDefinition(row({ family: "group" }))).toBeNull();
    expect(
      toBadgeDefinition(row({ family: "consistency", criterion: "everyone_active" })),
    ).toBeNull();
    expect(
      toBadgeDefinition(
        row({ family: "group", criterion: "group_ascent_total", threshold: 10000 }),
      ),
    ).toMatchObject({ kind: "group_ascent_total", threshold: 10000 });
  });

  it("AC-05 refuses a missing, zero, negative, non-numeric, or out-of-range threshold", () => {
    expect(toBadgeDefinition(row({ threshold: null }))).toBeNull();
    expect(toBadgeDefinition(row({ threshold: 0 }))).toBeNull();
    expect(toBadgeDefinition(row({ threshold: -3 }))).toBeNull();
    expect(toBadgeDefinition(row({ threshold: "lots" }))).toBeNull();
    expect(toBadgeDefinition(row({ threshold: Infinity }))).toBeNull();
    expect(toBadgeDefinition(row({ criterion: "activity_types", threshold: 8 }))).toBeNull();
    expect(toBadgeDefinition(row({ criterion: "activity_types", threshold: 7 }))).not.toBeNull();
  });

  it("AC-05 requires a whole number for counts but allows decimals for amounts", () => {
    expect(toBadgeDefinition(row({ threshold: 2.5 }))).toBeNull();
    expect(
      toBadgeDefinition(row({ family: "climbing", criterion: "ascent_total", threshold: 2519.5 })),
    ).toMatchObject({ threshold: 2519.5 });
  });

  it("AC-05 ignores the stored threshold of a criterion that needs none", () => {
    expect(
      toBadgeDefinition(row({ family: "one_off", criterion: "first_import", threshold: null })),
    ).toMatchObject({ kind: "first_import", threshold: null });
    expect(
      toBadgeDefinition(row({ family: "one_off", criterion: "first_import", threshold: -1 })),
    ).toMatchObject({ threshold: null });
  });

  it("AC-05 readCatalogue skips invalid rows and orders by sort order, then key", () => {
    const rules = readCatalogue([
      row({ key: "b", sort_order: 2 }),
      row({ key: "a", sort_order: 2 }),
      row({ key: "bad", criterion: "nope" }),
      row({ key: "first", sort_order: 1 }),
    ]);
    expect(rules.map((r) => r.key)).toEqual(["first", "a", "b"]);
  });

  it("knows its families and criteria", () => {
    expect(BADGE_FAMILIES).toHaveLength(6);
    expect(isBadgeFamily("group")).toBe(true);
    expect(isBadgeFamily("x")).toBe(false);
    expect(isCriterionKind("weekly_streak")).toBe(true);
    expect(isCriterionKind(3)).toBe(false);
    expect(CRITERION_KINDS).toContain("comeback");
  });
});

describe("REQ-012 consistency criteria (AC-03)", () => {
  it("AC-03 First Steps: the first session, and not before", () => {
    expect(earnedBy("sessions_total", 1, facts())).toBe(false);
    expect(earnedBy("sessions_total", 1, facts([session("2026-12-01")]))).toBe(true);
  });

  it("AC-03 Warm-up Week and Trail Regular: sessions within one Monday-Sunday week", () => {
    // Sunday 12-13 and Monday 12-14 are different weeks.
    const split = facts([session("2026-12-13"), session("2026-12-14")]);
    expect(earnedBy("sessions_in_week", 2, split)).toBe(false);
    const same = facts([session("2026-12-14"), session("2026-12-20")]);
    expect(earnedBy("sessions_in_week", 2, same)).toBe(true);
    expect(earnedBy("sessions_in_week", 3, same)).toBe(false);
  });

  it("AC-03 weekly streak: at least two sessions a week for N weeks in a row", () => {
    const weeks = ["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23"];
    const sessions = weeks.flatMap((w) => [session(w), session(w)]);
    expect(earnedBy("weekly_streak", 4, facts(sessions))).toBe(true);
    expect(earnedBy("weekly_streak", 5, facts(sessions))).toBe(false);
  });

  it("AC-03 a week with one session breaks the streak, a gap week breaks it too", () => {
    const withOne = [
      session("2026-11-02"),
      session("2026-11-02"),
      session("2026-11-09"),
      session("2026-11-16"),
      session("2026-11-16"),
      session("2026-11-23"),
      session("2026-11-23"),
    ];
    expect(earnedBy("weekly_streak", 3, facts(withOne))).toBe(false);
    expect(earnedBy("weekly_streak", 2, facts(withOne))).toBe(true);
    const gap = [
      session("2026-11-02"),
      session("2026-11-02"),
      session("2026-11-16"),
      session("2026-11-16"),
    ];
    expect(earnedBy("weekly_streak", 2, facts(gap))).toBe(false);
  });

  it("AC-02 a streak that ended long ago still counts: earned badges are never taken back", () => {
    const old = ["2026-01-05", "2026-01-12"].flatMap((w) => [session(w), session(w)]);
    expect(earnedBy("weekly_streak", 2, facts(old))).toBe(true);
  });

  it("AC-03 Welcome Back: a session after a break of at least 14 days", () => {
    expect(
      earnedBy("welcome_back", 14, facts([session("2026-11-01"), session("2026-11-14")])),
    ).toBe(false);
    expect(
      earnedBy("welcome_back", 14, facts([session("2026-11-01"), session("2026-11-15")])),
    ).toBe(true);
    expect(earnedBy("welcome_back", 14, facts([session("2026-11-01")]))).toBe(false);
    expect(
      earnedBy("welcome_back", 14, facts([session("2026-11-01"), session("2026-11-01")])),
    ).toBe(false);
  });
});

describe("REQ-012 climbing, distance, time, and variety criteria (AC-03)", () => {
  it("AC-03 climbing badges use cumulative ascent and treat a missing value as zero", () => {
    const m = facts([
      session("2026-12-01", { elevationGainM: 400 }),
      session("2026-12-02", { elevationGainM: 100 }),
      session("2026-12-03"),
    ]);
    expect(earnedBy("ascent_total", 500, m)).toBe(true);
    expect(earnedBy("ascent_total", 501, m)).toBe(false);
  });

  it("AC-03 distance badges use cumulative kilometres", () => {
    const m = facts([
      session("2026-12-01", { distanceKm: 30.5 }),
      session("2026-12-02", { distanceKm: 19.5 }),
      session("2026-12-03"),
    ]);
    expect(earnedBy("distance_total", 50, m)).toBe(true);
    expect(earnedBy("distance_total", 51, m)).toBe(false);
  });

  it("AC-03 time badges use cumulative hours", () => {
    const m = facts(
      Array.from({ length: 10 }, (_, i) =>
        session(`2026-12-0${(i % 9) + 1}`, { durationMinutes: 60 }),
      ),
    );
    expect(earnedBy("hours_total", 10, m)).toBe(true);
    expect(earnedBy("hours_total", 11, m)).toBe(false);
  });

  it("AC-03 variety badges count different activity types", () => {
    const m = facts([
      session("2026-12-01", { type: "running" }),
      session("2026-12-02", { type: "running" }),
      session("2026-12-03", { type: "cycling" }),
      session("2026-12-04", { type: "strength" }),
    ]);
    expect(earnedBy("activity_types", 3, m)).toBe(true);
    expect(earnedBy("activity_types", 4, m)).toBe(false);
  });
});

describe("REQ-012 one-off criteria (AC-03)", () => {
  it("AC-03 Data Whisperer: the first successful import", () => {
    expect(earnedBy("first_import", null, facts([session("2026-12-01")]))).toBe(false);
    expect(earnedBy("first_import", null, facts([session("2026-12-01", { imported: true })]))).toBe(
      true,
    );
  });

  it("AC-03 Weekend Warrior: Saturday and Sunday of one week", () => {
    expect(
      earnedBy("weekend_week", null, facts([session("2026-12-05"), session("2026-12-06")])),
    ).toBe(true);
    // Sunday 12-06 and Saturday 12-12 belong to different weeks.
    expect(
      earnedBy("weekend_week", null, facts([session("2026-12-06"), session("2026-12-12")])),
    ).toBe(false);
    expect(earnedBy("weekend_week", null, facts([session("2026-12-05")]))).toBe(false);
  });

  it("AC-03 Smart Rester: a finished week with 3 sessions and at least 2 rest days", () => {
    const rested = facts([session("2026-12-01"), session("2026-12-03"), session("2026-12-05")]);
    expect(earnedBy("smart_rest", 3, rested)).toBe(true);
    // Two sessions on one day still leave 3 rest days among 4 session days.
    const sameDay = facts([session("2026-12-01"), session("2026-12-01"), session("2026-12-03")]);
    expect(earnedBy("smart_rest", 3, sameDay)).toBe(true);
    // Only one rest day.
    const busy = facts(
      ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"].map(
        (d) => session(d),
      ),
    );
    expect(earnedBy("smart_rest", 3, busy)).toBe(false);
    // Too few sessions.
    expect(earnedBy("smart_rest", 3, facts([session("2026-12-01"), session("2026-12-03")]))).toBe(
      false,
    );
  });

  it("AC-03 Smart Rester waits for the week to end", () => {
    const running = facts([session("2026-12-14"), session("2026-12-15"), session("2026-12-16")], {
      today: "2026-12-16",
    });
    expect(earnedBy("smart_rest", 3, running)).toBe(false);
    const finished = { ...running, today: "2026-12-21" };
    expect(earnedBy("smart_rest", 3, finished)).toBe(true);
  });

  it("AC-03 Cheerleader, First Favorite, and Helpful Hiker read the member's own counts", () => {
    expect(earnedBy("cheers_given", 10, facts([], { cheersGiven: 9 }))).toBe(false);
    expect(earnedBy("cheers_given", 10, facts([], { cheersGiven: 10 }))).toBe(true);
    expect(earnedBy("favorites_saved", 1, facts([], { favoritesSaved: 1 }))).toBe(true);
    expect(earnedBy("suggestion_approved", 1, facts([], { approvedSuggestions: 0 }))).toBe(false);
    expect(earnedBy("suggestion_approved", 1, facts([], { approvedSuggestions: 1 }))).toBe(true);
  });

  // Very-high week: 12-07 has load 60*10*3 = 1800 against a 300 baseline (week 11-30: 60*5).
  const base = [session("2026-11-30")];
  const high = ["2026-12-07", "2026-12-08", "2026-12-09"].map((d) =>
    session(d, { effortForLoad: 10 }),
  );

  it("AC-03 Comeback Kid: a very-high-load week followed by a week with at most half of that load", () => {
    const week3 = [session("2026-12-14", { durationMinutes: 60, effortForLoad: 5 })];
    // today is in the week of 12-21, so weeks 12-07 and 12-14 are finished.
    const m = facts([...base, ...high, ...week3], { today: "2026-12-21" });
    expect(measureMember("comeback", m)).toBe(1);
  });

  it("AC-03 Comeback Kid needs the next week to be finished and lighter", () => {
    const stillRunning = facts([...base, ...high, session("2026-12-14")], { today: "2026-12-14" });
    expect(measureMember("comeback", stillRunning)).toBe(0);
    // The week after has load 960, more than half of 1800.
    const notLight = facts(
      [...base, ...high, session("2026-12-14", { durationMinutes: 120, effortForLoad: 8 })],
      { today: "2026-12-21" },
    );
    expect(measureMember("comeback", notLight)).toBe(0);
  });

  it("AC-03 Comeback Kid needs a very-high week first", () => {
    const steady = facts([session("2026-11-30"), session("2026-12-07"), session("2026-12-14")], {
      today: "2026-12-28",
    });
    expect(measureMember("comeback", steady)).toBe(0);
  });
});

describe("REQ-012 evaluation (AC-01, AC-02)", () => {
  it("AC-01 awards every badge whose criterion is true, including several at once", () => {
    const rules = [
      rule("sessions_total", 1, "first"),
      rule("ascent_total", 500, "molehill"),
      rule("ascent_total", 1000, "rifugio"),
      rule("first_import", null, "whisperer"),
    ];
    const m = facts([session("2026-12-01", { elevationGainM: 600, imported: true })]);
    expect(earnedMemberKeys(rules, m)).toEqual(["first", "molehill", "whisperer"]);
  });

  it("AC-02 deleting every activity makes no criterion false by itself: awards are not recomputed away", () => {
    // Evaluation only lists what is true now; permanence is the store's insert-only award.
    expect(earnedMemberKeys([rule("sessions_total", 1)], facts())).toEqual([]);
  });

  it("evaluates member and group families apart", () => {
    const rules = [rule("sessions_total", 1, "m"), rule("everyone_active", null, "g")];
    expect(earnedMemberKeys(rules, facts([session("2026-12-01")]))).toEqual(["m"]);
    const group: GroupFacts = {
      ascentM: 0,
      minutes: 0,
      everyoneActive: true,
      challengeCompleted: false,
    };
    expect(earnedGroupKeys(rules, group)).toEqual(["g"]);
  });

  it("measures an unknown or wrong-scope kind as zero", () => {
    expect(measureMember("everyone_active", facts())).toBe(0);
    expect(
      measureGroup("sessions_total", {
        ascentM: 1,
        minutes: 1,
        everyoneActive: true,
        challengeCompleted: true,
      }),
    ).toBe(0);
  });
});

describe("REQ-012 group criteria (AC-03)", () => {
  const group = (overrides: Partial<GroupFacts> = {}): GroupFacts => ({
    ascentM: 0,
    minutes: 0,
    everyoneActive: false,
    challengeCompleted: false,
    ...overrides,
  });

  it("AC-03 Group Summit badges use combined ascent", () => {
    const rules = [
      rule("group_ascent_total", 10000, "s1"),
      rule("group_ascent_total", 25000, "s2"),
    ];
    expect(earnedGroupKeys(rules, group({ ascentM: 9999 }))).toEqual([]);
    expect(earnedGroupKeys(rules, group({ ascentM: 10000 }))).toEqual(["s1"]);
    expect(earnedGroupKeys(rules, group({ ascentM: 25000 }))).toEqual(["s1", "s2"]);
  });

  it("AC-03 Team Hours badges use combined hours", () => {
    const rules = [rule("group_hours_total", 100, "h1")];
    expect(earnedGroupKeys(rules, group({ minutes: 5999 }))).toEqual([]);
    expect(earnedGroupKeys(rules, group({ minutes: 6000 }))).toEqual(["h1"]);
  });

  it("AC-03 Everyone Active and Challenge Champions are true or false", () => {
    const rules = [
      rule("everyone_active", null, "all"),
      rule("challenge_completed", null, "champs"),
    ];
    expect(earnedGroupKeys(rules, group())).toEqual([]);
    expect(
      earnedGroupKeys(rules, group({ everyoneActive: true, challengeCompleted: true })),
    ).toEqual(["all", "champs"]);
  });

  it("AC-03 everyone active: every current member has a session in the same week", () => {
    const members = ["a", "b"];
    expect(everyoneActiveInSomeWeek([], [])).toBe(false);
    expect(everyoneActiveInSomeWeek(members, [{ userId: "a", date: "2026-12-14" }])).toBe(false);
    expect(
      everyoneActiveInSomeWeek(members, [
        { userId: "a", date: "2026-12-13" },
        { userId: "b", date: "2026-12-14" },
      ]),
    ).toBe(false);
    expect(
      everyoneActiveInSomeWeek(members, [
        { userId: "a", date: "2026-12-14" },
        { userId: "a", date: "2026-12-15" },
        { userId: "b", date: "2026-12-20" },
        { userId: "gone", date: "2026-12-21" },
      ]),
    ).toBe(true);
  });
});

describe("REQ-012 badge shelf and group badges (AC-04 shelf)", () => {
  const rules = [
    {
      ...rule("ascent_total", 500, "molehill"),
      family: "climbing" as const,
      sortOrder: 1,
      name: "Molehill",
    },
    {
      ...rule("ascent_total", 1000, "rifugio"),
      family: "climbing" as const,
      sortOrder: 2,
      name: "Rifugio",
    },
    {
      ...rule("ascent_total", 2519, "seceda"),
      family: "climbing" as const,
      sortOrder: 3,
      name: "Seceda",
    },
    {
      ...rule("first_import", null, "whisperer"),
      family: "one_off" as const,
      sortOrder: 4,
      name: "Whisperer",
    },
    { ...rule("everyone_active", null, "all"), name: "All" },
  ];

  it("shows earned badges newest first and one teaser per criterion with progress", () => {
    const earned = new Map([
      ["molehill", "2026-12-01T10:00:00Z"],
      ["rifugio", "2026-12-02T10:00:00Z"],
    ]);
    const shelf = buildShelf(
      rules,
      earned,
      facts([session("2026-12-01", { elevationGainM: 1200.04 })]),
    );
    expect(shelf.earned.map((b) => b.key)).toEqual(["rifugio", "molehill"]);
    expect(shelf.teasers.map((t) => t.key)).toEqual(["seceda", "whisperer"]);
    expect(shelf.teasers[0]!.progress).toEqual({ current: 1200, target: 2519 });
    expect(shelf.teasers[1]!.progress).toBeNull();
  });

  it("caps the shown progress at the target and keeps ties in key order", () => {
    const tie = [
      { ...rule("sessions_total", 5, "b"), family: "consistency" as const },
      { ...rule("sessions_total", 5, "a"), family: "consistency" as const },
      { ...rule("sessions_total", 3, "c"), family: "consistency" as const },
    ];
    const shelf = buildShelf(
      tie,
      new Map(),
      facts([
        session("2026-12-01"),
        session("2026-12-02"),
        session("2026-12-03"),
        session("2026-12-04"),
      ]),
    );
    expect(shelf.teasers).toHaveLength(1);
    expect(shelf.teasers[0]).toMatchObject({ key: "c", progress: { current: 3, target: 3 } });
  });

  it("keeps the first of two unearned badges with the same threshold", () => {
    const same = [
      { ...rule("sessions_total", 5, "x"), family: "consistency" as const },
      { ...rule("sessions_total", 5, "y"), family: "consistency" as const },
    ];
    expect(buildShelf(same, new Map(), facts()).teasers.map((t) => t.key)).toEqual(["x"]);
  });

  it("orders teasers of different criteria with the same sort order by key", () => {
    const tied = [
      { ...rule("sessions_total", 5, "zeta"), family: "consistency" as const },
      { ...rule("ascent_total", 500, "alpha"), family: "climbing" as const },
    ];
    expect(buildShelf(tied, new Map(), facts()).teasers.map((t) => t.key)).toEqual([
      "alpha",
      "zeta",
    ]);
  });

  it("keeps the first of two unearned badges of a criterion without a threshold", () => {
    const flags = [
      { ...rule("first_import", null, "p"), family: "one_off" as const },
      { ...rule("first_import", null, "q"), family: "one_off" as const },
    ];
    expect(buildShelf(flags, new Map(), facts()).teasers.map((t) => t.key)).toEqual(["p"]);
  });

  it("never puts group badges or other members on a member's shelf", () => {
    const shelf = buildShelf(rules, new Map([["all", "2026-12-01T00:00:00Z"]]), facts());
    expect(shelf.earned).toEqual([]);
    expect(shelf.teasers.map((t) => t.key)).not.toContain("all");
  });

  it("orders earned badges with the same time by key", () => {
    const at = "2026-12-01T10:00:00Z";
    const shelf = buildShelf(
      rules,
      new Map([
        ["rifugio", at],
        ["molehill", at],
      ]),
      facts(),
    );
    expect(shelf.earned.map((b) => b.key)).toEqual(["molehill", "rifugio"]);
  });

  it("lists earned group badges newest first", () => {
    const groupRules = [
      rule("group_ascent_total", 10000, "s1"),
      rule("group_hours_total", 100, "h1"),
      rule("everyone_active", null, "all"),
      rule("sessions_total", 1, "member"),
    ].map((r, i) => ({ ...r, sortOrder: i }));
    const earned = new Map([
      ["s1", "2026-12-01T00:00:00Z"],
      ["h1", "2026-12-05T00:00:00Z"],
      ["all", "2026-12-05T00:00:00Z"],
      ["member", "2026-12-06T00:00:00Z"],
    ]);
    expect(buildGroupBadges(groupRules, earned).map((b) => b.key)).toEqual(["all", "h1", "s1"]);
    expect(buildGroupBadges(groupRules, new Map())).toEqual([]);
  });
});
