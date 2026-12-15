import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ASTRO_POSE_FILES,
  ASTRO_POSES,
  DEFAULT_ASTRO_POSE,
  astroPoseSrc,
  fallbackAstroPose,
  isAstroPose,
  resolveAstroPose,
} from "@/domain/astro";

// REQ-029 tests: the delivered artwork matches the mapping, and only the Astro module names it.
const root = process.cwd();

function sourceFiles(dir: string): string[] {
  return readdirSync(join(root, dir), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && /\.(ts|tsx|css)$/.test(e.name) && !/\.test\./.test(e.name))
    .map((e) => relative(root, join(e.parentPath, e.name)).replaceAll("\\", "/"));
}

describe("REQ-029 pose mapping", () => {
  it("has the twelve DQ-1 poses", () => {
    expect([...ASTRO_POSES].sort()).toEqual(
      [
        "celebrate",
        "cheer",
        "flex",
        "highfive",
        "hike",
        "oops",
        "point",
        "sleep",
        "snack",
        "summit",
        "think",
        "wave",
      ].sort(),
    );
  });

  it("AC-02 resolves unknown input to the default pose", () => {
    expect(DEFAULT_ASTRO_POSE).toBe("wave");
    for (const value of [undefined, null, 7, "", "Wave", "astro-wave", "constructor", "../x"]) {
      expect(isAstroPose(value)).toBe(false);
      expect(resolveAstroPose(value)).toBe("wave");
    }
    for (const pose of ASTRO_POSES) expect(resolveAstroPose(pose)).toBe(pose);
  });

  it("AC-03 the fallback is a different, valid pose for every pose", () => {
    for (const pose of ASTRO_POSES) {
      const fallback = fallbackAstroPose(pose);
      expect(isAstroPose(fallback)).toBe(true);
      expect(fallback).not.toBe(pose);
    }
    expect(fallbackAstroPose("celebrate")).toBe("cheer");
    expect(fallbackAstroPose("think")).toBe("wave");
    expect(fallbackAstroPose("wave")).toBe("cheer");
  });

  it("builds same-origin paths under /astro/ only", () => {
    for (const pose of ASTRO_POSES) {
      expect(astroPoseSrc(pose)).toBe(`/astro/${ASTRO_POSE_FILES[pose]}`);
    }
  });
});

describe("REQ-029 AC-06 artwork files", () => {
  it.each(ASTRO_POSES)("%s is a 1024 x 1024 PNG with an alpha channel", (pose) => {
    const bytes = readFileSync(join(root, "public", "astro", ASTRO_POSE_FILES[pose]));
    expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    // IHDR: width and height (4 bytes each), bit depth, then colour type.
    expect(bytes.readUInt32BE(16)).toBe(1024);
    expect(bytes.readUInt32BE(20)).toBe(1024);
    expect([4, 6]).toContain(bytes[25]);
  });

  it("no file in public/astro is left unmapped", () => {
    const files = readdirSync(join(root, "public", "astro")).sort();
    expect(files).toEqual(Object.values(ASTRO_POSE_FILES).sort());
  });
});

describe("REQ-029 AC-04 single component", () => {
  it("no code or style outside the Astro module names a pose file", () => {
    const offenders = sourceFiles("src").filter(
      (file) =>
        file !== "src/domain/astro.ts" &&
        /astro-[a-z0-9]+\.png|["'`]\/astro\/(?!astro)/.test(readFileSync(join(root, file), "utf8")),
    );
    expect(offenders).toEqual([]);
  });
});
