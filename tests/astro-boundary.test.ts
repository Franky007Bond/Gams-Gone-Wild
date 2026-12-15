import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ASTRO_POSES } from "@/domain/astro";
import { ASTRO_SITUATIONS } from "@/domain/astro-lines";

// REQ-017 static checks on the Astro message boundary (SC-003, SC-010, SC-016). The runtime checks
// are in tests/security-matrix.test.ts and src/server/astro/service.test.ts.
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const migrations = read("supabase/migrations/20261212000001_schema.sql");
const pose = read("supabase/migrations/20261219000001_astro_line_pose.sql");
const rls = read("supabase/migrations/20261212000002_rls.sql");

describe("REQ-017 persistence matches the domain", () => {
  it("AC-04 the situation check constraint lists exactly the domain situations", () => {
    const block = migrations.slice(migrations.indexOf("create table public.astro_lines"));
    const listed = [...(block.slice(0, block.indexOf(");")).match(/'([a-z_]+)'/g) ?? [])].map((m) =>
      m.replaceAll("'", ""),
    );
    expect(listed.sort()).toEqual([...ASTRO_SITUATIONS].sort());
  });

  it("AC-04 the pose check constraint lists exactly the twelve DQ-1 poses", () => {
    const listed = (pose.match(/'([a-z]+)'/g) ?? []).map((m) => m.replaceAll("'", ""));
    expect(listed.sort()).toEqual([...ASTRO_POSES].sort());
    expect(pose).toMatch(/add column pose text/);
  });

  it("SC-016 only Organizers can insert, update, or delete Astro lines; members read live ones", () => {
    expect(rls).toMatch(/astro_lines_select[\s\S]*?using \(active or private\.is_organizer\(\)\)/);
    for (const verb of ["insert", "update", "delete"]) {
      expect(rls).toMatch(
        new RegExp(`astro_lines_organizer_${verb}[\\s\\S]*?private\\.is_organizer\\(\\)`),
      );
    }
  });
});

describe("REQ-017 the browser receives explicit fields only (SC-003, SC-010)", () => {
  const adapter = read("src/server/adapters/supabase-astro.ts");

  it("AC-04 the adapter names its columns and never asks for the seed key or every column", () => {
    expect(adapter).toContain('const COLUMNS = "id, situation, body, pose, active"');
    expect(adapter).not.toMatch(/select\(\s*["'`]\*/);
    expect(adapter).not.toContain("seed_key");
  });

  it("AC-04 a member read asks for live rows only", () => {
    expect(adapter).toMatch(/\.eq\("active", true\)/);
  });

  it("AC-04 line text reaches the page as text, never as markup", () => {
    for (const file of [
      "src/ui/astro/AstroMoment.tsx",
      "src/ui/astro/AstroLineAdmin.tsx",
      "src/ui/astro/AstroProvider.tsx",
    ]) {
      expect(read(file), file).not.toMatch(/dangerouslySetInnerHTML|innerHTML|insertAdjacentHTML/);
    }
  });

  it("AC-04 the signed-in layout reads the lines and the setting on the server", () => {
    const layout = read("src/app/(app)/layout.tsx");
    expect(layout).toContain("readAstroContext");
    expect(layout).toContain("astro?.quiet");
    expect(layout).toContain("AstroProvider");
  });
});
