import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadSeedFiles } from "./load-seed-files";

let dir: string | undefined;

async function makeDir() {
  dir = await mkdtemp(join(tmpdir(), "seed-"));
  return dir;
}

afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
  dir = undefined;
});

describe("seed file loading", () => {
  it("AC-02 treats a missing seed directory as no seeds", async () => {
    expect(await loadSeedFiles(join(tmpdir(), "does-not-exist-gams"))).toEqual([]);
  });

  it("AC-02 loads and validates json files in name order, ignoring other files", async () => {
    const d = await makeDir();
    const file = (key: string) =>
      JSON.stringify({
        version: 1,
        table: "astro_lines",
        rows: [{ seed_key: key, situation: "home", body: "x" }],
      });
    await writeFile(join(d, "b.json"), file("b"));
    await writeFile(join(d, "a.json"), file("a"));
    await writeFile(join(d, "notes.txt"), "ignore me");
    const files = await loadSeedFiles(d);
    expect(files.map((f) => f.rows[0]?.seed_key)).toEqual(["a", "b"]);
  });

  it("AC-02 rejects invalid json and invalid contracts with the file name", async () => {
    const d = await makeDir();
    await writeFile(join(d, "bad.json"), "{not json");
    await expect(loadSeedFiles(d)).rejects.toThrow(/bad\.json: not valid JSON/);
    await writeFile(join(d, "bad.json"), JSON.stringify({ version: 1, table: "nope", rows: [] }));
    await expect(loadSeedFiles(d)).rejects.toThrow(/bad\.json: unknown table/);
  });

  it("AC-02 rethrows unexpected filesystem errors", async () => {
    const d = await makeDir();
    await writeFile(join(d, "afile"), "x");
    await expect(loadSeedFiles(join(d, "afile"))).rejects.toThrow();
  });
});
