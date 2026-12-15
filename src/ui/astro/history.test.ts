import { beforeEach, describe, expect, it } from "vitest";
import type { AstroLineView } from "@/domain/astro-lines";
import { chooseLine, readRecentLines, recordShownLine, resetRecentLines } from "./history";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const lines = (count: number): AstroLineView[] =>
  Array.from({ length: count }, (_, i) => ({
    id: id(i + 1),
    situation: "logging",
    body: `Line ${i + 1}`,
    pose: null,
  }));

beforeEach(resetRecentLines);

describe("REQ-017 AC-01 what Astro showed last is remembered in memory only", () => {
  it("keeps the newest five per situation and nothing else", () => {
    for (let n = 1; n <= 7; n++) recordShownLine("logging", id(n));
    expect(readRecentLines("logging")).toEqual([id(7), id(6), id(5), id(4), id(3)]);
    expect(readRecentLines("badge")).toEqual([]);
  });

  it("hands out a copy, so a caller cannot change the memory", () => {
    recordShownLine("home", id(1));
    readRecentLines("home").push("x");
    expect(readRecentLines("home")).toEqual([id(1)]);
  });

  it("chooses once per moment and records the choice", () => {
    const owner = {};
    const pool = lines(8);
    const first = chooseLine(owner, pool, "logging", () => 0);
    expect(first?.id).toBe(id(1));
    expect(chooseLine(owner, pool, "logging", () => 0.9)).toBe(first);
    expect(readRecentLines("logging")).toEqual([id(1)]);
  });

  it("two moments for the same situation get different lines", () => {
    const pool = lines(8);
    const a = chooseLine({}, pool, "logging", () => 0);
    const b = chooseLine({}, pool, "logging", () => 0);
    expect(a?.id).not.toBe(b?.id);
  });

  it("chooses again when the lines or the situation change", () => {
    const owner = {};
    const first = chooseLine(owner, lines(8), "logging", () => 0);
    const again = chooseLine(owner, lines(8), "logging", () => 0);
    expect(again?.id).not.toBe(first?.id);
    expect(chooseLine(owner, lines(8), "badge", () => 0)).toBeNull();
  });

  it("chooses nothing, and records nothing, without a situation", () => {
    expect(chooseLine({}, lines(8), undefined, () => 0)).toBeNull();
    expect(readRecentLines("logging")).toEqual([]);
  });
});
