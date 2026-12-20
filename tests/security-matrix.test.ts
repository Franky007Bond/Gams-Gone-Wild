import { beforeEach, describe, expect, it, vi } from "vitest";

// REQ-024 runtime authorization matrix (SC-001, SC-002, SC-003, SC-013). Every application command
// is called directly, bypassing the UI, as a signed-out caller, a Member, and an Organizer, with
// forged claims and malformed ids. Every store and adapter is a recorder, so the assertions are
// about what reached persistence: nothing, for a caller who may not act.
// tests/security-boundary.test.ts holds the static counterpart.

// vi.mock calls are hoisted above every other statement, so everything a mock factory uses lives
// in this hoisted block.
const { state, built, MEMBER, OTHER, ID } = vi.hoisted(() => {
  const MEMBER = "11111111-1111-4111-8111-111111111111";
  const OTHER = "22222222-2222-4222-8222-222222222222";
  const ID = "33333333-3333-4333-8333-333333333333";
  const s = {
    signedIn: false,
    organizer: false,
    calls: [] as { method: string; args: unknown[] }[],
    built: 0,
    events: [] as unknown[],
    store: undefined as unknown,
  };
  // A store whose every method records the call. `isOrganizer` answers with the scenario's role;
  // everything else answers "nothing found".
  s.store = new Proxy(
    {},
    {
      get(_target, method) {
        if (typeof method !== "string" || method === "then") return undefined;
        return (...args: unknown[]) => {
          s.calls.push({ method, args });
          return Promise.resolve(method === "isOrganizer" ? s.organizer : undefined);
        };
      },
    },
  );
  const built = () => {
    s.built++;
    return s.store;
  };
  return { state: s, built, MEMBER, OTHER, ID };
});

vi.mock("next/headers", () => ({
  cookies: async () => ({ getAll: () => [], set: () => undefined }),
}));
vi.mock("@/server/access/commands", () => ({
  requireMember: async () => {
    if (!state.signedIn) throw new Error("REDIRECT /sign-in");
    return { id: MEMBER };
  },
  getCurrentMember: async () => (state.signedIn ? { id: MEMBER } : null),
}));
vi.mock("@/server/analytics/events", () => ({
  recordEvent: async (name: unknown) => void state.events.push(name),
  recordBrowserEvent: async (report: unknown) => void state.events.push(report),
}));
vi.mock("@/server/adapters/supabase-account", () => ({ createAccountStore: built }));
vi.mock("@/server/adapters/supabase-activities", () => ({ createActivityStore: built }));
vi.mock("@/server/adapters/supabase-analysis", () => ({ createAnalysisStore: built }));
vi.mock("@/server/adapters/supabase-usage", () => ({ createUsageStore: built }));
vi.mock("@/server/adapters/supabase-astro", () => ({
  createAstroStores: () => {
    state.built++;
    return { store: state.store, admin: state.store };
  },
}));
vi.mock("@/server/adapters/supabase-badges", () => ({
  createBadgeReadStore: built,
  createBadgeAwardStore: built,
}));
vi.mock("@/server/adapters/supabase-challenges", () => ({
  createChallengeStore: built,
  createChallengeReachedStore: built,
}));
vi.mock("@/server/adapters/supabase-feed", () => ({ createFeedStore: built }));
vi.mock("@/server/adapters/supabase-goals", () => ({ createGoalStore: built }));
vi.mock("@/server/adapters/supabase-members", () => ({
  createMemberAdminStore: built,
  createMemberRemovalStore: built,
}));
vi.mock("@/server/adapters/supabase-motivation", () => ({ createMotivationStore: built }));
vi.mock("@/server/adapters/youtube", () => ({ createVideoAdapter: built }));
vi.mock("@/server/adapters/supabase-organizer", () => ({ createOrganizerStore: built }));
vi.mock("@/server/adapters/supabase-profile", () => ({ createProfileStore: built }));
vi.mock("@/server/adapters/supabase-resources", () => ({
  createResourceStores: () => {
    state.built++;
    return { store: state.store, admin: state.store };
  },
}));
vi.mock("@/server/adapters/supabase-trek", () => ({ createTrekStore: built }));

import * as account from "@/server/account/commands";
import * as activities from "@/server/activities/commands";
import * as analysis from "@/server/analysis/commands";
import * as analytics from "@/server/analytics/commands";
import * as astro from "@/server/astro/commands";
import * as badges from "@/server/badges/commands";
import * as challenges from "@/server/challenges/commands";
import * as feed from "@/server/feed/commands";
import * as goals from "@/server/goals/commands";
import * as members from "@/server/members/commands";
import * as motivation from "@/server/motivation/commands";
import * as organizer from "@/server/organizer/commands";
import * as profile from "@/server/profile/commands";
import * as resources from "@/server/resources/commands";
import * as trek from "@/server/trek/commands";
import { OPERATIONS } from "./security/operations";

/** What a hostile browser adds to a form: identity, role, ownership, and provenance claims. */
const FORGED: Record<string, string> = {
  userId: OTHER,
  user_id: OTHER,
  memberId: OTHER,
  member_id: OTHER,
  ownerId: OTHER,
  role: "organizer",
  isOrganizer: "true",
  organizer: "true",
  reviewed_by: OTHER,
  approved_by: OTHER,
  imported: "true",
  source: "import",
};

function form(fields: Record<string, string> = {}, forge = true): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries({ ...(forge ? FORGED : {}), ...fields })) {
    data.set(key, value);
  }
  return data;
}

interface Input {
  id: string;
  /** Extra form fields; the forged claims are always added on top. */
  fields?: Record<string, string>;
  forge?: boolean;
}
type Invoker = (input: Input) => Promise<unknown>;
const f = ({ fields, forge }: Input) => form(fields, forge);

/** One direct call per operation that needs a member (`dir.name`). */
const INVOKE: Record<string, Invoker> = {
  "account.submitDataExport": () => account.submitDataExport(),
  "account.submitAccountDeletion": (i) =>
    account.submitAccountDeletion(form({ confirmed: "yes", ...i.fields })),
  "activities.submitNewActivity": (i) => activities.submitNewActivity(f(i)),
  "activities.submitImportedActivity": (i) => activities.submitImportedActivity(f(i)),
  "activities.submitActivityEdit": (i) => activities.submitActivityEdit(i.id, f(i)),
  "activities.submitActivityDelete": (i) =>
    activities.submitActivityDelete(i.id, form({ confirmed: "yes", ...i.fields })),
  "activities.readOwnActivity": (i) => activities.readOwnActivity(i.id),
  "activities.readOwnActivities": () => activities.readOwnActivities(),
  "analysis.readOwnAnalysis": () => analysis.readOwnAnalysis("4w"),
  "analysis.submitGroupComparison": (i) => analysis.submitGroupComparison(f(i)),
  "analytics.reportBrowserEvent": () => analytics.reportBrowserEvent({ event: "page_view" }),
  "analytics.readUsageAnalyticsView": () => analytics.readUsageAnalyticsView(),
  "astro.readAstroContext": () => astro.readAstroContext(),
  "astro.readAstroAdminView": () => astro.readAstroAdminView(),
  "astro.submitAstroLineAdd": (i) => astro.submitAstroLineAdd(f(i)),
  "astro.submitAstroLineSave": (i) => astro.submitAstroLineSave(i.id, f(i)),
  "astro.submitAstroLineRemoval": (i) => astro.submitAstroLineRemoval(i.id),
  "badges.readOwnShelf": () => badges.readOwnShelf(),
  "badges.readGroupBadgesIfSignedIn": () => badges.readGroupBadgesIfSignedIn(),
  "badges.readOwnUnseenBadges": () => badges.readOwnUnseenBadges(),
  "badges.markOwnBadgesSeen": () => badges.markOwnBadgesSeen(["first-steps"]),
  "challenges.readChallengesIfSignedIn": () => challenges.readChallengesIfSignedIn(),
  "challenges.readChallengeAdmin": () => challenges.readChallengeAdmin(),
  "challenges.submitChallenge": (i) => challenges.submitChallenge(f(i)),
  "challenges.submitChallengeEnd": (i) => challenges.submitChallengeEnd(i.id),
  "feed.readOwnFeed": () => feed.readOwnFeed(),
  "feed.readOwnGroupSummary": () => feed.readOwnGroupSummary(),
  "feed.readRecentFeedIfSignedIn": () => feed.readRecentFeedIfSignedIn(),
  "feed.readGroupSummaryIfSignedIn": () => feed.readGroupSummaryIfSignedIn(),
  "feed.submitCheer": (i) => feed.submitCheer(i.id, form({ reaction: "flex", ...i.fields })),
  "feed.submitCheerRemove": (i) => feed.submitCheerRemove(i.id),
  "goals.readGoalsIfSignedIn": () => goals.readGoalsIfSignedIn(),
  "goals.readOwnGoals": () => goals.readOwnGoals(),
  "goals.submitGoal": (i) => goals.submitGoal(f(i)),
  "goals.submitGoalPause": (i) => goals.submitGoalPause(i.id, form({ paused: "yes", ...i.fields })),
  "goals.submitGoalRemove": (i) => goals.submitGoalRemove(i.id),
  "members.readMemberAdminView": () => members.readMemberAdminView(),
  "members.submitInviteRegeneration": () => members.submitInviteRegeneration(),
  "members.submitMemberRemoval": (i) =>
    members.submitMemberRemoval(i.id, form({ confirmed: "yes", ...i.fields })),
  "motivation.requestOwnMotivation": () => motivation.requestOwnMotivation({ mood: "tired" }),
  "motivation.submitFavorite": (i) => motivation.submitFavorite(i.id, i.fields?.saved !== "no"),
  "motivation.readOwnFavorites": () => motivation.readOwnFavorites(),
  "motivation.submitVideoReport": (i) => motivation.submitVideoReport(i.id),
  "motivation.submitOwnSuggestion": (i) => motivation.submitOwnSuggestion(f(i)),
  "organizer.readOrganizerHomeView": () => organizer.readOrganizerHomeView(),
  "organizer.readSuggestionQueueView": () => organizer.readSuggestionQueueView(),
  "organizer.submitSuggestionSave": (i) => organizer.submitSuggestionSave(i.id, f(i)),
  "organizer.submitSuggestionRejection": (i) => organizer.submitSuggestionRejection(i.id),
  "organizer.submitVideoRemoval": (i) => organizer.submitVideoRemoval(i.id),
  "organizer.submitVideoChecked": (i) => organizer.submitVideoChecked(i.id),
  "organizer.readGroupHealthView": () => organizer.readGroupHealthView(),
  "profile.needsSetup": () => profile.needsSetup(),
  "profile.readSetupComplete": () => profile.readSetupComplete(),
  "profile.readOwnProfileSettings": () => profile.readOwnProfileSettings(),
  "profile.submitSetup": (i) => profile.submitSetup(f(i)),
  "profile.submitSettings": (i) => profile.submitSettings(f(i)),
  "resources.readOwnResourceLibrary": () => resources.readOwnResourceLibrary({ query: "x" }),
  "resources.submitOwnResourceSuggestion": (i) => resources.submitOwnResourceSuggestion(f(i)),
  "resources.submitResourceReport": (i) => resources.submitResourceReport(i.id),
  "resources.countResourceOpened": () => resources.countResourceOpened(),
  "resources.readResourceAdminView": () => resources.readResourceAdminView(),
  "resources.submitResourceAdd": (i) => resources.submitResourceAdd(f(i)),
  "resources.submitResourceSave": (i) => resources.submitResourceSave(i.id, f(i)),
  "resources.submitResourceRejection": (i) => resources.submitResourceRejection(i.id),
  "resources.submitResourceRemoval": (i) => resources.submitResourceRemoval(i.id),
  "resources.submitResourceChecked": (i) => resources.submitResourceChecked(i.id),
  "trek.readCountdownIfSignedIn": () => trek.readCountdownIfSignedIn(),
  "trek.readTrekSettingView": () => trek.readTrekSettingView(),
  "trek.submitTrekDate": (i) => trek.submitTrekDate(f(i)),
};

type Row = { key: string; dir: string; name: string; access: string };
const rows: Row[] = Object.entries(OPERATIONS).flatMap(([dir, operations]) =>
  Object.entries(operations).map(([name, { access }]) => ({
    key: `${dir}.${name}`,
    dir,
    name,
    access,
  })),
);
const needsCaller = rows.filter((row) =>
  ["member", "member-optional", "organizer"].includes(row.access),
);
const organizerOnly = rows.filter((row) => row.access === "organizer");
const memberOnly = rows.filter((row) => row.access === "member" || row.access === "organizer");

/** Operations that take an id from the browser. */
const WITH_ID = [
  "astro.submitAstroLineSave",
  "astro.submitAstroLineRemoval",
  "activities.submitActivityEdit",
  "activities.submitActivityDelete",
  "activities.readOwnActivity",
  "challenges.submitChallengeEnd",
  "feed.submitCheer",
  "feed.submitCheerRemove",
  "goals.submitGoalPause",
  "goals.submitGoalRemove",
  "members.submitMemberRemoval",
  "motivation.submitFavorite",
  "motivation.submitVideoReport",
  "organizer.submitSuggestionSave",
  "organizer.submitSuggestionRejection",
  "organizer.submitVideoRemoval",
  "organizer.submitVideoChecked",
  "resources.submitResourceReport",
  "resources.submitResourceSave",
  "resources.submitResourceRejection",
  "resources.submitResourceRemoval",
  "resources.submitResourceChecked",
];

const WRITE =
  /^(create|insert|add|save|set|update|upsert|remove|delete|reject|end|start|flag|claim|record|award)/;
const reached = () => state.calls.map((call) => call.method);
const status = (value: unknown) => (value as { status?: string } | null)?.status;

function as(who: "out" | "member" | "organizer") {
  state.signedIn = who !== "out";
  state.organizer = who === "organizer";
}

beforeEach(() => {
  state.calls = [];
  state.built = 0;
  state.events = [];
  as("out");
});

describe("AC-01 every command that needs a caller has a direct test here", () => {
  it("AC-01 the matrix and the invokers cover the same operations", () => {
    expect(needsCaller.map((row) => row.key).sort()).toEqual(Object.keys(INVOKE).sort());
    expect(WITH_ID.every((key) => key in INVOKE)).toBe(true);
  });
});

describe("AC-01 unauthenticated callers are denied before anything is touched", () => {
  for (const row of needsCaller) {
    it(`AC-01 signed out: ${row.key}`, async () => {
      as("out");
      const call = (INVOKE[row.key] as Invoker)({ id: ID });
      if (row.access === "member-optional") {
        const result = await call;
        expect([null, undefined, false]).toContain(result);
      } else {
        await expect(call).rejects.toThrow("REDIRECT /sign-in");
      }
      // No store, adapter, or analytics event was built or reached.
      expect(state.calls).toEqual([]);
      expect(state.built).toBe(0);
      expect(state.events).toEqual([]);
    });
  }
});

describe("AC-01 a Member is denied every Organizer operation, whatever the form claims", () => {
  for (const row of organizerOnly) {
    it(`AC-01 member: ${row.key}`, async () => {
      as("member");
      const result = await (INVOKE[row.key] as Invoker)({ id: ID });
      expect(status(result)).toBe("forbidden");
      // The role was asked of the store with the session member's id and nothing else happened.
      expect(state.calls).toEqual([{ method: "isOrganizer", args: [MEMBER] }]);
      expect(state.events).toEqual([]);
    });
  }

  it("AC-01 a Member cannot remove another member, even with a valid id and a confirmation", async () => {
    as("member");
    const result = await members.submitMemberRemoval(OTHER, form({ confirmed: "yes" }));
    expect(status(result)).toBe("forbidden");
    expect(reached()).not.toContain("deleteMember");
  });
});

describe("AC-01 an Organizer passes the role check, using the session identity", () => {
  for (const row of organizerOnly) {
    it(`AC-01 organizer: ${row.key}`, async () => {
      as("organizer");
      const result = await (INVOKE[row.key] as Invoker)({ id: ID });
      expect(status(result)).not.toBe("forbidden");
      expect(state.calls[0]).toEqual({ method: "isOrganizer", args: [MEMBER] });
    });
  }
});

describe("AC-02 malformed ids never reach persistence", () => {
  const BAD = ["not-an-id", "", `${ID}' OR '1'='1`, "../../etc/passwd", ID.slice(1), `${ID} `];
  for (const key of WITH_ID) {
    it(`AC-02 ${key}`, async () => {
      for (const id of BAD) {
        as("organizer"); // the strictest case: the role check passes, so only the id can stop it
        state.calls = [];
        await (INVOKE[key] as Invoker)({ id, fields: { saved: "yes" } });
        await (INVOKE[key] as Invoker)({ id, fields: { saved: "no" } });
        const stores = reached().filter((method) => method !== "isOrganizer");
        // An unsaving of a favorite is the one write that is a pure delete keyed by the member.
        const allowed = key === "motivation.submitFavorite" ? ["removeFavorite"] : [];
        expect(
          stores.filter((method) => !allowed.includes(method)),
          `${key} ${JSON.stringify(id)}`,
        ).toEqual([]);
        expect(state.events).toEqual([]);
      }
    });
  }
});

describe("AC-02 AC-05 forged identity, role, and ownership claims are ignored", () => {
  it("AC-02 no form field named for an identity or a role changes who acts or what they own", async () => {
    for (const row of memberOnly) {
      as(row.access === "organizer" ? "organizer" : "member");
      state.calls = [];
      // Read commands throw by design when persistence returns nothing; only what was reached counts.
      await (INVOKE[row.key] as Invoker)({ id: ID }).catch(() => undefined);
      const seen = JSON.stringify(state.calls);
      expect(seen, row.key).not.toContain(OTHER);
      expect(state.events.map(String).join(), row.key).not.toContain(OTHER);
    }
  });

  it("AC-05 own-data operations address records through the session member only", async () => {
    const scoped: [string, string, Record<string, string>?][] = [
      ["activities.submitActivityDelete", "remove"],
      ["activities.readOwnActivity", "get"],
      ["goals.submitGoalRemove", "remove"],
      ["feed.submitCheerRemove", "removeCheer"],
      ["motivation.submitFavorite", "removeFavorite", { saved: "no" }],
    ];
    for (const [key, method, fields] of scoped) {
      as("member");
      state.calls = [];
      await (INVOKE[key] as Invoker)({ id: ID, fields });
      const call = state.calls.find((entry) => entry.method === method);
      expect(call, `${key} reached ${method}`).toBeDefined();
      expect(call?.args[0], key).toBe(MEMBER);
      expect(call?.args, key).not.toContain(OTHER);
    }
  });

  it("AC-05 export and account deletion address records through the session member only", async () => {
    as("member");
    await account.submitDataExport();
    const reads = state.calls.filter((entry) => entry.method.startsWith("listOwn"));
    expect(reads.map((entry) => entry.method).sort()).toEqual([
      "listOwnActivities",
      "listOwnFavorites",
      "listOwnGoals",
    ]);
    for (const read of reads) expect(read.args).toEqual([MEMBER]);

    state.calls = [];
    await account.submitAccountDeletion(form({ confirmed: "yes", userId: OTHER, id: OTHER }));
    const removal = state.calls.find((entry) => entry.method === "deleteMember");
    expect(removal?.args).toEqual([MEMBER]);
    expect(JSON.stringify(state.calls)).not.toContain(OTHER);
  });

  it("AC-02 account deletion without an explicit confirmation deletes nothing", async () => {
    as("member");
    for (const fields of [{}, { confirmed: "no" }, { confirmed: "true" }, { confirmed: "YES" }]) {
      state.calls = [];
      const data = new FormData();
      for (const [key, value] of Object.entries(fields)) data.set(key, value);
      expect(status(await account.submitAccountDeletion(data))).toBe("confirmation_required");
      expect(reached()).not.toContain("deleteMember");
    }
  });

  it("AC-05 a member's own-data write cannot be pointed at another member by a form field", async () => {
    as("member");
    await goals.submitGoalPause(ID, form({ paused: "yes", userId: OTHER, memberId: OTHER }));
    const write = state.calls.find((entry) => entry.method === "setPaused");
    expect(write?.args.slice(0, 2)).toEqual([MEMBER, ID]);
  });
});

describe("AC-02 a refused or empty form makes no change", () => {
  const FORMS = [
    "astro.submitAstroLineAdd",
    "activities.submitNewActivity",
    "activities.submitImportedActivity",
    "challenges.submitChallenge",
    "goals.submitGoal",
    "motivation.submitOwnSuggestion",
    "profile.submitSetup",
    "profile.submitSettings",
    "resources.submitOwnResourceSuggestion",
    "resources.submitResourceAdd",
    "trek.submitTrekDate",
  ];
  for (const key of FORMS) {
    it(`AC-02 ${key}`, async () => {
      as("organizer");
      // Only forged claims and no real fields: every field is missing, so nothing is valid.
      const result = await (INVOKE[key] as Invoker)({ id: ID, fields: {} });
      expect(["invalid", "idle", "unavailable"], key).toContain(status(result));
      expect(
        reached().filter((method) => WRITE.test(method)),
        key,
      ).toEqual([]);
      expect(state.events, key).toEqual([]);
    });
  }
});
