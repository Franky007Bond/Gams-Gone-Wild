import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { text } from "@/ui/text";

// REQ-011 AC-04, FR-4.19, DESIGN.md Voice: nothing a member can see around goals may shame,
// guilt, or judge a week that fell short.
const NEGATIVE =
  /\b(miss(ed|es)?|fail(ed|s|ure)?|behind|short|lazy|slack(er|ing)?|disappoint\w*|guilt\w*|shame\w*|ashamed|should(n't| have)?|must|lose|lost|loser|worse|poor|bad|only)\b/i;

function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "object" && value !== null) return Object.values(value).flatMap(strings);
  return [];
}

describe("REQ-011 tone rules", () => {
  it("AC-04 no goal text contains a negative, shaming, or guilt-inducing word", () => {
    const all = strings(text.goals);
    expect(all.length).toBeGreaterThan(20);
    const offenders = all.filter((line) => NEGATIVE.test(line));
    expect(offenders).toEqual([]);
  });

  it("AC-04 the tone check really catches negative wording (guards against a vacuous pass)", () => {
    for (const line of [
      "You missed your goal",
      "You are behind this week",
      "Goal failed",
      "Try harder, you should have done more",
    ]) {
      expect(NEGATIVE.test(line), line).toBe(true);
    }
  });

  it("AC-02 there is exactly one reaction line per milestone: 50%, 100%, and exceeded", () => {
    expect(Object.keys(text.goals.reactions).sort()).toEqual(["exceeded", "half", "reached"]);
  });

  it("AC-04 the read model has no 'missed' state to render: reactions exist only for milestones reached", () => {
    const domain = readFileSync(join(process.cwd(), "src/domain/goals.ts"), "utf8");
    expect(domain).not.toMatch(/missed|failed|behind|overdue/i);
    expect(domain).toMatch(/GoalReactionKey = "half" \| "reached" \| "exceeded"/);
  });
});

// REQ-013 FR-6.6, DESIGN.md Voice and Terminology: the group celebrates together. No ranking, no
// leaderboard, no comparing people, and no shame.
describe("REQ-013 tone rules", () => {
  const RANKING =
    /\b(leaderboard|rank(ed|ing|s)?|top\s?\d*|best|winner|loser|beat|streak|workout)\b/i;

  it("AC-04 no feed text is negative, shaming, or ranking language", () => {
    const all = strings(text.feed);
    expect(all.length).toBeGreaterThan(25);
    expect(all.filter((line) => NEGATIVE.test(line) || RANKING.test(line))).toEqual([]);
  });

  it("AC-04 the ranking check really catches ranking wording (guards against a vacuous pass)", () => {
    for (const line of ["Leaderboard", "Top 3 members", "Best this week", "You beat Bob"]) {
      expect(RANKING.test(line), line).toBe(true);
    }
  });

  it("AC-04 the feed read model has no ranking, ordering by person, or score", () => {
    const domain = readFileSync(join(process.cwd(), "src/domain/feed.ts"), "utf8");
    expect(domain).not.toMatch(/leaderboard|ranking|score|\bplace\b/i);
  });
});

// REQ-012 FR-5.4, FR-4.19, DESIGN.md Voice: nothing around badges or the group challenge may shame
// or guilt a member, or judge a badge not yet earned or a challenge not reached.
describe("REQ-012 tone rules", () => {
  it("no badge or challenge text contains a negative, shaming, or guilt-inducing word", () => {
    const all = [...strings(text.badges), ...strings(text.challenge)];
    expect(all.length).toBeGreaterThan(40);
    expect(all.filter((line) => NEGATIVE.test(line))).toEqual([]);
  });

  it("the badge read models have no 'missed' or 'lost' state to render", () => {
    const domain = readFileSync(join(process.cwd(), "src/domain/badges.ts"), "utf8");
    // Earned badges are insert-only: nothing in the rules revokes or expires one (FR-5.3, FR-5.4).
    expect(domain).not.toMatch(/revoke|expire|lost|missed|failed|overdue/i);
  });
});
