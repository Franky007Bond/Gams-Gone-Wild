import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseSeedFile } from "../../domain/seed.ts";
import type { SeedFile } from "../../domain/seed.ts";

/** Reads and validates every *.json file in a seed directory, in name order. A missing directory means no seeds. */
export async function loadSeedFiles(directory: string): Promise<SeedFile[]> {
  let names: string[];
  try {
    names = (await readdir(directory)).filter((name) => name.endsWith(".json")).sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }

  const files: SeedFile[] = [];
  for (const name of names) {
    const text = await readFile(join(directory, name), "utf8");
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error(`${name}: not valid JSON`);
    }
    files.push(parseSeedFile(parsed, name));
  }
  return files;
}
