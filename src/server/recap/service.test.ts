import { describe, expect, it, vi } from "vitest";
import type { ActivityRow } from "@/domain/records";
import type { EmailMessage } from "@/server/adapters";
import {
  SEND_GAP_MS,
  sendWeeklyRecaps,
  unsubscribeByToken,
  unsubscribeUrl,
  type RecapDeps,
  type RecapStore,
} from "./service";
import { signUnsubscribeToken } from "./token";

const SECRET = "s".repeat(40);
const ALICE = "11111111-1111-4111-8111-111111111111";
const BOB = "22222222-2222-4222-8222-222222222222";
const CARA = "33333333-3333-4333-8333-333333333333";
// Sunday 16:00 UTC; the recapped week is 2026-12-14 to 2026-12-20.
const NOW = new Date("2026-12-20T16:00:00Z");

function activity(
  userId: string,
  date: string,
  minutes: number,
  km: number | null,
  m: number | null,
) {
  return {
    id: `${userId}-${date}`,
    user_id: userId,
    activity_date: date,
    activity_type: "hiking_walking",
    duration_minutes: minutes,
    distance_km: km,
    elevation_gain_m: m,
    effort: 5,
    notes: "private note",
    imported: false,
    only_totals: false,
    created_at: "2026-12-14T10:00:00Z",
    updated_at: "2026-12-14T10:00:00Z",
  } as ActivityRow;
}

interface Fake {
  store: RecapStore;
  optedIn: Set<string>;
  setCalls: [string, boolean][];
  /** The sent record: "year-week:member". */
  record: Set<string>;
}

function fake(): Fake {
  const optedIn = new Set([ALICE, BOB]);
  const emails: Record<string, string> = {
    [ALICE]: "alice@example.com",
    [BOB]: "bob@example.com",
    [CARA]: "cara@example.com",
  };
  const rows: Record<string, ActivityRow[]> = {
    [ALICE]: [activity(ALICE, "2026-12-15", 61, 11.1, 111)],
    [BOB]: [activity(BOB, "2026-12-16", 777, 77.7, 7777)],
    [CARA]: [activity(CARA, "2026-12-16", 555, 55.5, 5555)],
  };
  const setCalls: [string, boolean][] = [];
  const record = new Set<string>();
  const store: RecapStore = {
    listOptedInMembers: async () =>
      [ALICE, BOB, CARA].filter((id) => optedIn.has(id)).map((id) => ({ id, email: emails[id]! })),
    listOwnActivities: async (userId) => rows[userId] ?? [],
    listAstroLines: async () => ["Astro line one", "Astro line two"],
    setWeeklyEmail: async (userId, enabled) => {
      setCalls.push([userId, enabled]);
      if (!enabled) optedIn.delete(userId);
    },
    listSentMemberIds: async (week) =>
      new Set(
        [...record]
          .filter((entry) => entry.startsWith(`${week.year}-${week.week}:`))
          .map((entry) => entry.split(":")[1]!),
      ),
    recordSent: async (userId, week) => {
      record.add(`${week.year}-${week.week}:${userId}`);
    },
  };
  return { store, optedIn, setCalls, record };
}

function deps(store: RecapStore, over: Partial<RecapDeps> = {}) {
  const sent: EmailMessage[] = [];
  const base: RecapDeps = {
    store,
    email: {
      send: async (message) => {
        sent.push(message);
        return true;
      },
    },
    now: () => NOW,
    random: () => 0,
    siteUrl: "https://gams.example",
    unsubscribeSecret: SECRET,
    pause: async () => {},
    ...over,
  };
  return { deps: base, sent };
}

describe("sendWeeklyRecaps (FR-9.3)", () => {
  it("AC-01 sends an opted-in member their week, one Astro line, a nudge, and an unsubscribe link", async () => {
    const { store } = fake();
    const { deps: d, sent } = deps(store);
    await sendWeeklyRecaps(d);
    const alice = sent.find((m) => m.to === "alice@example.com")!;
    expect(alice.text).toContain("1 h 1 min");
    expect(alice.text).toContain("11.1 km");
    expect(alice.text).toContain("111 m");
    expect(alice.text).toContain("Astro line one");
    expect(alice.text).not.toContain("Astro line two");
    expect(alice.text).toContain("For the coming week");
    expect(alice.unsubscribeUrl).toBe(unsubscribeUrl("https://gams.example", ALICE, SECRET));
    expect(alice.text).toContain(alice.unsubscribeUrl!);
    expect(alice.html).toContain(alice.unsubscribeUrl!);
  });

  it("AC-02 sends nothing to a member who opted out", async () => {
    const { store, optedIn } = fake();
    optedIn.delete(BOB);
    const { deps: d, sent } = deps(store);
    const run = await sendWeeklyRecaps(d);
    expect(sent.map((m) => m.to)).toEqual(["alice@example.com"]);
    expect(run).toEqual({ considered: 1, sent: 1, skipped: 0, failed: 0 });
  });

  it("AC-04 never puts one member's numbers in another member's email", async () => {
    const { store } = fake();
    const { deps: d, sent } = deps(store);
    await sendWeeklyRecaps(d);
    const alice = sent.find((m) => m.to === "alice@example.com")!;
    const bob = sent.find((m) => m.to === "bob@example.com")!;
    for (const part of [alice.text, alice.html]) {
      expect(part).not.toMatch(/12 h 57 min|77\.7 km|7777 m|private note/);
    }
    for (const part of [bob.text, bob.html]) {
      expect(part).toContain("12 h 57 min");
      expect(part).not.toMatch(/11\.1 km|111 m|1 h 1 min/);
    }
    expect(alice.unsubscribeUrl).not.toBe(bob.unsubscribeUrl);
    expect(sent.some((m) => m.to === "cara@example.com")).toBe(false);
  });

  it("includes no notes, effort, or activity type in the email", async () => {
    const { store } = fake();
    const { deps: d, sent } = deps(store);
    await sendWeeklyRecaps(d);
    for (const message of sent) {
      expect(message.text + message.html).not.toMatch(/private note|hiking|effort/i);
    }
  });

  it("AC-02 passes the same idempotency key for the same member and ISO week", async () => {
    const { store } = fake();
    const { deps: d, sent } = deps(store);
    await sendWeeklyRecaps(d);
    // 2026-12-14 to 2026-12-20 is ISO week 51 of 2026.
    expect(sent.map((m) => m.idempotencyKey)).toEqual([
      `weekly-recap/2026-W51/${ALICE}`,
      `weekly-recap/2026-W51/${BOB}`,
    ]);
  });

  it("AC-02 sends at most one email per member and ISO week when triggered twice", async () => {
    const { store, record } = fake();
    const { deps: d, sent } = deps(store);
    const first = await sendWeeklyRecaps(d);
    const second = await sendWeeklyRecaps(d);
    expect(first).toEqual({ considered: 2, sent: 2, skipped: 0, failed: 0 });
    expect(second).toEqual({ considered: 2, sent: 0, skipped: 2, failed: 0 });
    expect(sent).toHaveLength(2);
    expect([...record].sort()).toEqual([`2026-51:${ALICE}`, `2026-51:${BOB}`]);
  });

  it("AC-02 sends again the next ISO week", async () => {
    const { store } = fake();
    const { deps: d, sent } = deps(store);
    await sendWeeklyRecaps(d);
    await sendWeeklyRecaps({ ...d, now: () => new Date("2026-12-27T16:00:00Z") });
    expect(sent).toHaveLength(4);
    expect(sent[2]!.idempotencyKey).toBe(`weekly-recap/2026-W52/${ALICE}`);
  });

  it("AC-02 skips only the members already sent and sends the rest, without a pause for a skip", async () => {
    const { store, record } = fake();
    record.add(`2026-51:${ALICE}`);
    const pause = vi.fn(async () => {});
    const { deps: d, sent } = deps(store, { pause });
    const run = await sendWeeklyRecaps(d);
    expect(sent.map((m) => m.to)).toEqual(["bob@example.com"]);
    expect(run).toEqual({ considered: 2, sent: 1, skipped: 1, failed: 0 });
    expect(pause).not.toHaveBeenCalled();
  });

  it("AC-05 writes no sent record for a failed send, and sends nothing a second time for the others", async () => {
    const { store, record } = fake();
    const send = vi.fn(async (message: EmailMessage) => message.to !== "alice@example.com");
    const { deps: d } = deps(store, { email: { send } });
    const run = await sendWeeklyRecaps(d);
    expect(run).toEqual({ considered: 2, sent: 1, skipped: 0, failed: 1 });
    expect([...record]).toEqual([`2026-51:${BOB}`]);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("counts a member as sent when only the sent record could not be written", async () => {
    const { store } = fake();
    const broken: RecapStore = {
      ...store,
      recordSent: async () => {
        throw new Error("db down");
      },
    };
    const { deps: d, sent } = deps(broken);
    const run = await sendWeeklyRecaps(d);
    expect(run).toEqual({ considered: 2, sent: 2, skipped: 0, failed: 0 });
    expect(sent).toHaveLength(2);
  });

  it("sends nothing when the sent record cannot be read", async () => {
    const { store } = fake();
    const { deps: d, sent } = deps({
      ...store,
      listSentMemberIds: async () => {
        throw new Error("db down");
      },
    });
    await expect(sendWeeklyRecaps(d)).rejects.toThrow("db down");
    expect(sent).toEqual([]);
  });

  it("does not retry a failed send and carries on with the next member", async () => {
    const { store } = fake();
    const send = vi.fn(async (message: EmailMessage) => message.to !== "alice@example.com");
    const { deps: d } = deps(store, { email: { send } });
    const run = await sendWeeklyRecaps(d);
    expect(send).toHaveBeenCalledTimes(2);
    expect(run).toEqual({ considered: 2, sent: 1, skipped: 0, failed: 1 });
  });

  it("counts a member whose data cannot be read as failed and still sends the others", async () => {
    const { store } = fake();
    const broken: RecapStore = {
      ...store,
      listOwnActivities: async (userId) => {
        if (userId === ALICE) throw new Error("db down");
        return store.listOwnActivities(userId);
      },
    };
    const { deps: d, sent } = deps(broken);
    const run = await sendWeeklyRecaps(d);
    expect(sent.map((m) => m.to)).toEqual(["bob@example.com"]);
    expect(run).toEqual({ considered: 2, sent: 1, skipped: 0, failed: 1 });
  });

  it("sends nothing and counts failures when the unsubscribe secret is missing", async () => {
    const { store } = fake();
    const { deps: d, sent } = deps(store, { unsubscribeSecret: undefined });
    const run = await sendWeeklyRecaps(d);
    expect(sent).toEqual([]);
    expect(run).toEqual({ considered: 2, sent: 0, skipped: 0, failed: 2 });
  });

  it("returns only counts, nothing about a member", async () => {
    const { store } = fake();
    const run = await sendWeeklyRecaps(deps(store).deps);
    expect(Object.keys(run).sort()).toEqual(["considered", "failed", "sent", "skipped"]);
  });

  it("pauses between sends but not before the first", async () => {
    const { store, optedIn } = fake();
    optedIn.add(CARA);
    const pause = vi.fn(async () => {});
    await sendWeeklyRecaps(deps(store, { pause }).deps);
    expect(pause).toHaveBeenCalledTimes(2);
    expect(pause).toHaveBeenCalledWith(SEND_GAP_MS);
  });

  it("still sends when the Astro catalogue is empty or unreadable", async () => {
    for (const listAstroLines of [
      async () => [] as string[],
      async (): Promise<string[]> => {
        throw new Error("down");
      },
    ]) {
      // A fresh store each time: the sent record of the first run would skip every member.
      const { deps: d, sent } = deps({ ...fake().store, listAstroLines });
      await sendWeeklyRecaps(d);
      expect(sent[0]!.text).toContain("Astro is cheering you on");
    }
  });

  it("picks the Astro line by the random value and clamps at the last line", async () => {
    const { store } = fake();
    const { deps: d, sent } = deps(store, { random: () => 0.999999 });
    await sendWeeklyRecaps(d);
    expect(sent[0]!.text).toContain("Astro line two");
  });

  it("fails as a whole only when the member list cannot be read", async () => {
    const { store } = fake();
    const { deps: d, sent } = deps({
      ...store,
      listOptedInMembers: async () => {
        throw new Error("db down");
      },
    });
    await expect(sendWeeklyRecaps(d)).rejects.toThrow("db down");
    expect(sent).toEqual([]);
  });

  it("handles an empty group", async () => {
    const { store, optedIn } = fake();
    optedIn.clear();
    expect(await sendWeeklyRecaps(deps(store).deps)).toEqual({
      considered: 0,
      sent: 0,
      skipped: 0,
      failed: 0,
    });
  });
});

describe("unsubscribeByToken (FR-9.4)", () => {
  it("AC-03 switches the weekly email off for the member in the link, and only that member", async () => {
    const { store, setCalls, optedIn } = fake();
    const token = signUnsubscribeToken(ALICE, SECRET);
    const result = await unsubscribeByToken({ store, unsubscribeSecret: SECRET }, token);
    expect(result).toEqual({ status: "unsubscribed" });
    expect(setCalls).toEqual([[ALICE, false]]);
    expect(optedIn.has(BOB)).toBe(true);
  });

  it("AC-03 returns no member data", async () => {
    const { store } = fake();
    const token = signUnsubscribeToken(ALICE, SECRET);
    const result = await unsubscribeByToken({ store, unsubscribeSecret: SECRET }, token);
    expect(JSON.stringify(result)).not.toMatch(/alice|@|11111111/);
  });

  it("is harmless when pressed twice", async () => {
    const { store } = fake();
    const token = signUnsubscribeToken(ALICE, SECRET);
    const d = { store, unsubscribeSecret: SECRET };
    expect(await unsubscribeByToken(d, token)).toEqual({ status: "unsubscribed" });
    expect(await unsubscribeByToken(d, token)).toEqual({ status: "unsubscribed" });
  });

  it.each([undefined, "", "garbage", `${ALICE}.forged`])(
    "changes nothing for an invalid link: %s",
    async (token) => {
      const { store, setCalls } = fake();
      const result = await unsubscribeByToken({ store, unsubscribeSecret: SECRET }, token);
      expect(result).toEqual({ status: "invalid" });
      expect(setCalls).toEqual([]);
    },
  );

  it("changes nothing when the server has no secret", async () => {
    const { store, setCalls } = fake();
    const token = signUnsubscribeToken(ALICE, SECRET);
    const result = await unsubscribeByToken({ store, unsubscribeSecret: undefined }, token);
    expect(result).toEqual({ status: "unavailable" });
    expect(setCalls).toEqual([]);
  });

  it("reports unavailable when the setting cannot be saved", async () => {
    const { store } = fake();
    const failing = {
      ...store,
      setWeeklyEmail: async () => {
        throw new Error("db down");
      },
    };
    const token = signUnsubscribeToken(ALICE, SECRET);
    expect(await unsubscribeByToken({ store: failing, unsubscribeSecret: SECRET }, token)).toEqual({
      status: "unavailable",
    });
  });
});
