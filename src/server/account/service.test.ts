// REQ-018 (FR-11.1-FR-11.3; SC-013): export and account deletion act on the session member only.
import { describe, expect, it } from "vitest";
import { deleteOwnAccount, exportOwnData, type AccountDeps } from "./service";

const MEMBER = { id: "11111111-1111-4111-8111-111111111111" };
const NOW = new Date("2026-12-16T10:30:00Z");

function setup(
  options: {
    organizer?: boolean;
    failRead?: boolean;
    failRemoval?: boolean;
    missing?: boolean;
    failSession?: boolean;
  } = {},
) {
  const state = { reads: [] as string[], deleted: [] as string[], sessionsEnded: 0 };
  const read = (name: string) => async (userId: string) => {
    state.reads.push(`${name}:${userId}`);
    if (options.failRead) throw new Error("db down");
    return [];
  };
  const deps: AccountDeps = {
    now: () => NOW,
    store: {
      isOrganizer: async () => options.organizer ?? false,
      listOwnActivities: async (userId) => [
        ...(await read("activities")(userId)),
        {
          activity_date: "2026-12-10",
          activity_type: "running",
          duration_minutes: 30,
          distance_km: 5,
          elevation_gain_m: null,
          effort: null,
          notes: null,
          imported: false,
          only_totals: false,
          created_at: "2026-12-10T08:00:00Z",
        },
      ],
      listOwnGoals: read("goals"),
      listOwnFavorites: read("favorites"),
    },
    removal: {
      deleteMember: async (userId) => {
        if (options.failRemoval) throw new Error("auth down");
        if (options.missing) return false;
        state.deleted.push(userId);
        return true;
      },
    },
    endSession: () => {
      if (options.failSession) throw new Error("cookies");
      state.sessionsEnded++;
    },
  };
  return { deps, state };
}

describe("REQ-018 export", () => {
  it("AC-01 reads only the session member's three record types and returns one file", async () => {
    const { deps, state } = setup();
    const result = await exportOwnData(deps, MEMBER);
    expect(result.status).toBe("ready");
    if (result.status !== "ready") return;
    expect(result.filename).toBe("gams-gone-wild-export-2026-12-16.json");
    expect(JSON.parse(result.json).activities).toHaveLength(1);
    expect(state.reads.sort()).toEqual([
      `activities:${MEMBER.id}`,
      `favorites:${MEMBER.id}`,
      `goals:${MEMBER.id}`,
    ]);
    expect(result.json).not.toContain(MEMBER.id);
  });

  it("uses the real clock when none is given", async () => {
    const { deps } = setup();
    const result = await exportOwnData({ ...deps, now: undefined }, MEMBER);
    expect(result.status).toBe("ready");
  });

  it("a failed read returns a friendly status and no partial file", async () => {
    const { deps } = setup({ failRead: true });
    expect(await exportOwnData(deps, MEMBER)).toEqual({ status: "unavailable" });
  });
});

describe("REQ-018 account deletion", () => {
  it("AC-02 deletes the session member's account after confirmation and ends the session", async () => {
    const { deps, state } = setup();
    expect(await deleteOwnAccount(deps, MEMBER, { confirmed: true })).toEqual({
      status: "deleted",
    });
    expect(state.deleted).toEqual([MEMBER.id]);
    expect(state.sessionsEnded).toBe(1);
  });

  it("AC-02 anything but an explicit true deletes nothing", async () => {
    for (const confirmed of [undefined, null, false, "yes", "true", 1]) {
      const { deps, state } = setup();
      expect(await deleteOwnAccount(deps, MEMBER, { confirmed })).toEqual({
        status: "confirmation_required",
      });
      expect(state.deleted).toEqual([]);
      expect(state.sessionsEnded).toBe(0);
    }
  });

  it("an Organizer is refused, fail closed, and nothing is deleted", async () => {
    const { deps, state } = setup({ organizer: true });
    expect(await deleteOwnAccount(deps, MEMBER, { confirmed: true })).toEqual({
      status: "organizer_blocked",
    });
    expect(state.deleted).toEqual([]);
  });

  it("a provider failure leaves the session alone and reports a friendly error", async () => {
    const { deps, state } = setup({ failRemoval: true });
    expect(await deleteOwnAccount(deps, MEMBER, { confirmed: true })).toEqual({
      status: "unavailable",
    });
    expect(state.sessionsEnded).toBe(0);
  });

  it("a user that no longer exists is not reported as deleted", async () => {
    const { deps } = setup({ missing: true });
    expect(await deleteOwnAccount(deps, MEMBER, { confirmed: true })).toEqual({
      status: "unavailable",
    });
  });

  it("a cookie failure after the deletion still reports the deletion", async () => {
    const { deps, state } = setup({ failSession: true });
    expect(await deleteOwnAccount(deps, MEMBER, { confirmed: true })).toEqual({
      status: "deleted",
    });
    expect(state.deleted).toEqual([MEMBER.id]);
  });

  it("AC-04 takes no member identifier: the operations accept the session user and a flag only", () => {
    expect(deleteOwnAccount.length).toBe(3);
    expect(exportOwnData.length).toBe(2);
  });
});
