import { describe, expect, it } from "vitest";
import type { GroupPeriodTotals } from "@/domain/challenges";
import type { ChallengeRow } from "@/domain/records";
import {
  DeniedError,
  createChallengeEffects,
  endChallenge,
  readChallenges,
  startChallenge,
  type ChallengeDeps,
} from "./service";

const ORGANIZER = { id: "11111111-1111-4111-8111-111111111111" };
const MEMBER = { id: "22222222-2222-4222-8222-222222222222" };
const NOW = new Date("2026-12-16T10:00:00Z");

const input = {
  metric: "ascent",
  target: "1000",
  periodStart: "2026-12-14",
  periodEnd: "2026-12-31",
};

function rowOf(n: number, overrides: Partial<ChallengeRow> = {}): ChallengeRow {
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    metric: "ascent",
    target: "1000.00",
    period_start: "2026-12-14",
    period_end: "2026-12-31",
    status: "active",
    target_reached_at: null,
    ended_at: null,
    created_at: NOW.toISOString(),
    ...overrides,
  };
}

function setup(options: { organizers?: string[]; totals?: GroupPeriodTotals } = {}) {
  const rows: ChallengeRow[] = [];
  const state = {
    totals: options.totals ?? { sessions: 0, minutes: 0, ascentM: 0, distanceKm: 0 },
    claims: [] as string[],
    failWrite: false,
    denyWrite: false,
    failRead: false,
  };
  const organizers = options.organizers ?? [ORGANIZER.id];
  const deps: ChallengeDeps = {
    store: {
      async isOrganizer(userId) {
        return organizers.includes(userId);
      },
      async getActive() {
        if (state.failRead) throw new Error("down");
        return rows.find((r) => r.status === "active") ?? null;
      },
      async listEnded(limit) {
        return rows
          .filter((r) => r.status === "ended")
          .sort((a, b) => (b.ended_at ?? "").localeCompare(a.ended_at ?? ""))
          .slice(0, limit);
      },
      async periodTotals() {
        return state.totals;
      },
      async replaceActive(draft) {
        if (state.denyWrite) throw new DeniedError();
        if (state.failWrite) throw new Error("down");
        for (const r of rows)
          if (r.status === "active")
            Object.assign(r, { status: "ended", ended_at: NOW.toISOString() });
        const row = rowOf(rows.length + 1, {
          metric: draft.metric,
          target: String(draft.target),
          period_start: draft.periodStart,
          period_end: draft.periodEnd,
        });
        rows.push(row);
        return row;
      },
      async end(id) {
        if (state.denyWrite) throw new DeniedError();
        if (state.failWrite) throw new Error("down");
        const row = rows.find((r) => r.id === id && r.status === "active");
        if (!row) return null;
        Object.assign(row, { status: "ended", ended_at: NOW.toISOString() });
        return row;
      },
    },
    reached: {
      async claimReached(id) {
        state.claims.push(id);
        const row = rows.find(
          (r) => r.id === id && r.status === "active" && r.target_reached_at === null,
        );
        if (!row) return false;
        row.target_reached_at = NOW.toISOString();
        return true;
      },
    },
    now: () => NOW,
  };
  return { deps, rows, state };
}

describe("REQ-012 organizer challenge management (AC-04, SC-001)", () => {
  it("AC-04 an Organizer starts one active challenge with a valid target and period", async () => {
    const { deps, rows } = setup();
    const result = await startChallenge(deps, ORGANIZER, input);
    expect(result).toMatchObject({
      status: "saved",
      challenge: { metric: "ascent", target: 1000, percent: 0 },
    });
    expect(rows.filter((r) => r.status === "active")).toHaveLength(1);
  });

  it("AC-04 starting another replaces the active one and keeps it in the history", async () => {
    const { deps, rows } = setup();
    await startChallenge(deps, ORGANIZER, input);
    await startChallenge(deps, ORGANIZER, { ...input, metric: "sessions", target: "30" });
    expect(rows.filter((r) => r.status === "active")).toHaveLength(1);
    const view = await readChallenges(deps);
    expect(view.active?.metric).toBe("sessions");
    expect(view.history.map((c) => c.metric)).toEqual(["ascent"]);
  });

  it("AC-04 an Organizer can end the challenge, which moves it to the history", async () => {
    const { deps, rows } = setup();
    await startChallenge(deps, ORGANIZER, input);
    expect(await endChallenge(deps, ORGANIZER, rows[0]!.id)).toEqual({ status: "done" });
    expect((await readChallenges(deps)).active).toBeNull();
    expect((await readChallenges(deps)).history).toHaveLength(1);
    expect(await endChallenge(deps, ORGANIZER, rows[0]!.id)).toEqual({ status: "not_found" });
    expect(await endChallenge(deps, ORGANIZER, "nope")).toEqual({ status: "not_found" });
  });

  it("AC-04 invalid input is rejected and changes nothing", async () => {
    const { deps, rows } = setup();
    const result = await startChallenge(deps, ORGANIZER, {
      ...input,
      target: "-4",
      metric: "steps",
    });
    expect(result).toMatchObject({
      status: "invalid",
      errors: { metric: "invalid", target: "invalid" },
    });
    expect(rows).toHaveLength(0);
  });

  it("security: a member who is not an Organizer cannot start or end a challenge", async () => {
    const { deps, rows } = setup();
    await startChallenge(deps, ORGANIZER, input);
    expect(await startChallenge(deps, MEMBER, input)).toEqual({ status: "forbidden" });
    expect(await endChallenge(deps, MEMBER, rows[0]!.id)).toEqual({ status: "forbidden" });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.status).toBe("active");
  });

  it("security: forged role, status, or owner fields in the input have no effect", async () => {
    const { deps } = setup();
    const result = await startChallenge(deps, MEMBER, {
      ...input,
      role: "organizer",
      isOrganizer: true,
    });
    expect(result).toEqual({ status: "forbidden" });
  });

  it("security: a database refusal is a denial, and any other failure is an outage", async () => {
    const denied = setup();
    denied.state.denyWrite = true;
    expect(await startChallenge(denied.deps, ORGANIZER, input)).toEqual({ status: "forbidden" });
    expect(await endChallenge(denied.deps, ORGANIZER, rowOf(1).id)).toEqual({
      status: "forbidden",
    });

    const down = setup();
    down.state.failWrite = true;
    expect(await startChallenge(down.deps, ORGANIZER, input)).toEqual({ status: "unavailable" });
    expect(await endChallenge(down.deps, ORGANIZER, rowOf(1).id)).toEqual({
      status: "unavailable",
    });
    expect(down.rows).toHaveLength(0);
  });

  it("security: a failed replace leaves the current challenge in place", async () => {
    const { deps, rows, state } = setup();
    await startChallenge(deps, ORGANIZER, input);
    state.failWrite = true;
    await startChallenge(deps, ORGANIZER, { ...input, metric: "time", target: "10" });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.status).toBe("active");
  });
});

describe("REQ-012 shared group progress (AC-04)", () => {
  it("AC-04 every member sees the same combined progress, with no member in it", async () => {
    const { deps, state } = setup({
      totals: { sessions: 3, minutes: 0, ascentM: 250, distanceKm: 0 },
    });
    await startChallenge(deps, ORGANIZER, input);
    state.totals = { sessions: 3, minutes: 0, ascentM: 250, distanceKm: 0 };
    const view = await readChallenges(deps);
    expect(view.active).toMatchObject({ current: 250, percent: 25, reached: false });
    expect(JSON.stringify(view)).not.toContain(ORGANIZER.id);
  });

  it("AC-04 reads the history at most up to the short-list limit", async () => {
    const { deps, rows } = setup();
    for (let i = 0; i < 8; i += 1) await startChallenge(deps, ORGANIZER, input);
    expect(rows).toHaveLength(8);
    expect((await readChallenges(deps)).history).toHaveLength(5);
  });
});

describe("REQ-012 target reached (AC-04)", () => {
  const change = { kind: "created", activityId: "x" } as const;

  it("AC-04 records the reached target once, when the group total gets there", async () => {
    const { deps, rows, state } = setup();
    await startChallenge(deps, ORGANIZER, input);
    const effects = createChallengeEffects(deps);
    state.totals = { sessions: 1, minutes: 0, ascentM: 999, distanceKm: 0 };
    await effects.afterChange(MEMBER.id, change);
    expect(rows[0]!.target_reached_at).toBeNull();
    state.totals = { sessions: 2, minutes: 0, ascentM: 1000, distanceKm: 0 };
    await effects.afterChange(MEMBER.id, change);
    expect(rows[0]!.target_reached_at).not.toBeNull();
    await effects.afterChange(MEMBER.id, change);
    expect(state.claims).toHaveLength(1);
  });

  it("FR-5.3 a deletion that lowers the total never takes the reached target back", async () => {
    const { deps, rows, state } = setup();
    await startChallenge(deps, ORGANIZER, input);
    state.totals = { sessions: 1, minutes: 0, ascentM: 1500, distanceKm: 0 };
    const effects = createChallengeEffects(deps);
    await effects.afterChange(MEMBER.id, change);
    state.totals = { sessions: 0, minutes: 0, ascentM: 0, distanceKm: 0 };
    await effects.afterChange(MEMBER.id, { kind: "deleted", activityId: "x" });
    expect(rows[0]!.target_reached_at).not.toBeNull();
  });

  it("does nothing without an active challenge", async () => {
    const { deps, state } = setup();
    expect(await createChallengeEffects(deps).afterChange(MEMBER.id, change)).toEqual({
      newBadges: [],
    });
    expect(state.claims).toEqual([]);
  });

  it("an ended challenge is not recorded as reached", async () => {
    const { deps, rows, state } = setup();
    await startChallenge(deps, ORGANIZER, input);
    await endChallenge(deps, ORGANIZER, rows[0]!.id);
    state.totals = { sessions: 1, minutes: 0, ascentM: 5000, distanceKm: 0 };
    await createChallengeEffects(deps).afterChange(MEMBER.id, change);
    expect(rows[0]!.target_reached_at).toBeNull();
  });
});
