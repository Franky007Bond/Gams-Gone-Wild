import { afterAll, describe, expect, it } from "vitest";
import { parseSeedFile } from "@/domain/seed";
import { runSeed } from "@/server/seed/run-seed";
import { createSupabaseSeedStore } from "@/server/seed/supabase-seed-store";
import { adminClient, runId } from "./helpers";

const admin = adminClient();
const store = createSupabaseSeedStore(admin);

const files = () => [
  parseSeedFile({
    version: 1,
    table: "resources",
    rows: [
      {
        seed_key: `seed-${runId}-r1`,
        category: "gear",
        title: `seed-${runId} Boots`,
        url: "https://example.org/boots",
      },
      {
        seed_key: `seed-${runId}-r2`,
        category: "endurance",
        title: `seed-${runId} Base`,
        url: "https://example.org/base",
      },
    ],
  }),
  parseSeedFile({
    version: 1,
    table: "astro_lines",
    rows: [{ seed_key: `seed-${runId}-l1`, situation: "home", body: `seed-${runId} Hello` }],
  }),
  parseSeedFile({
    version: 1,
    table: "motivation_items",
    rows: [
      {
        seed_key: `seed-${runId}-m1`,
        kind: "pep_talk",
        body: `seed-${runId} Go`,
        mood_tags: ["tired"],
      },
    ],
  }),
  parseSeedFile({
    version: 1,
    table: "badge_catalogue",
    rows: [
      {
        key: `seed-${runId}-b1`,
        family: "climbing",
        name: "Seed Badge",
        description: "d",
        criterion: "ascent_total",
        threshold: 500,
      },
    ],
  }),
];

afterAll(async () => {
  await admin.from("resources").delete().like("seed_key", `seed-${runId}%`);
  await admin.from("astro_lines").delete().like("seed_key", `seed-${runId}%`);
  await admin.from("motivation_items").delete().like("seed_key", `seed-${runId}%`);
  await admin.from("badge_catalogue").delete().like("key", `seed-${runId}%`);
});

describe("AC-02 add-only seeding against the database", () => {
  it("AC-02 seeding twice keeps an Organizer edit and adds only missing rows", async () => {
    const first = await runSeed(files(), store);
    expect(first.resources).toEqual({ inserted: 2, skipped: 0 });
    expect(first.astro_lines?.inserted).toBe(1);
    expect(first.motivation_items?.inserted).toBe(1);
    expect(first.badge_catalogue?.inserted).toBe(1);

    const edited = await admin
      .from("resources")
      .update({ title: "Edited by Organizer" })
      .eq("seed_key", `seed-${runId}-r1`)
      .select();
    expect(edited.error).toBeNull();
    await admin.from("badge_catalogue").update({ threshold: 750 }).eq("key", `seed-${runId}-b1`);

    const extra = parseSeedFile({
      version: 1,
      table: "resources",
      rows: [
        {
          seed_key: `seed-${runId}-r3`,
          category: "gear",
          title: `seed-${runId} New`,
          url: "https://example.org/new",
        },
      ],
    });
    const second = await runSeed([...files(), extra], store);
    expect(second.resources).toEqual({ inserted: 1, skipped: 2 });
    expect(second.astro_lines?.inserted).toBe(0);
    expect(second.motivation_items?.inserted).toBe(0);
    expect(second.badge_catalogue?.inserted).toBe(0);

    const r1 = await admin
      .from("resources")
      .select("title")
      .eq("seed_key", `seed-${runId}-r1`)
      .single();
    expect(r1.data).toEqual({ title: "Edited by Organizer" });
    const badge = await admin
      .from("badge_catalogue")
      .select("threshold")
      .eq("key", `seed-${runId}-b1`)
      .single();
    expect(Number((badge.data as { threshold: number }).threshold)).toBe(750);
  });

  it("AC-02 seeded resources and motivation items go live without a member attribution", async () => {
    const resource = await admin
      .from("resources")
      .select("status,suggested_by")
      .eq("seed_key", `seed-${runId}-r2`)
      .single();
    expect(resource.data).toEqual({ status: "approved", suggested_by: null });
    const item = await admin
      .from("motivation_items")
      .select("status,suggested_by")
      .eq("seed_key", `seed-${runId}-m1`)
      .single();
    expect(item.data).toEqual({ status: "approved", suggested_by: null });
  });
});
