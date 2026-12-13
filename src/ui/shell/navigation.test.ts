import { describe, expect, it } from "vitest";
import { isActive, moreItems, phoneBarItems, sidebarItems, visibleItems } from "./navigation";

const labels = (items: readonly { label: string }[]) => items.map((i) => i.label);

describe("navigation map", () => {
  it("AC-01 phone bar is Home, Progress, Log, Motivation, More with Log at the centre", () => {
    expect(labels(phoneBarItems)).toEqual(["Home", "Progress", "Log", "Motivation", "More"]);
    expect(phoneBarItems[2]?.id).toBe("log");
  });

  it("AC-02 desktop sidebar lists the defined entries in order", () => {
    expect(labels(sidebarItems)).toEqual([
      "Home",
      "Feed",
      "Progress",
      "Motivation",
      "Resources",
      "Profile",
      "Settings",
      "Organizer",
    ]);
  });

  it("AC-01 More holds the entries that do not fit the phone bar", () => {
    expect(labels(moreItems)).toEqual(["Feed", "Resources", "Profile", "Settings", "Organizer"]);
  });

  it("AC-02 the Organizer entry is listed only for Organizers", () => {
    expect(labels(visibleItems(sidebarItems, false))).not.toContain("Organizer");
    expect(labels(visibleItems(sidebarItems, true))).toContain("Organizer");
    expect(labels(visibleItems(moreItems, false))).not.toContain("Organizer");
  });

  it("AC-01 every item has a text label and a route without private values (SC-012)", () => {
    for (const item of [...phoneBarItems, ...sidebarItems, ...moreItems]) {
      expect(item.label.length).toBeGreaterThan(0);
      expect(item.href).toMatch(/^\/[a-z-]*$/);
    }
  });

  it("AC-01 marks the current route, and More for the pages inside it", () => {
    const [home, progress, , , more] = phoneBarItems;
    expect(isActive("/", home!)).toBe(true);
    expect(isActive("/progress", home!)).toBe(false);
    expect(isActive("/progress/goals", progress!)).toBe(true);
    expect(isActive("/progressive", progress!)).toBe(false);
    expect(isActive("/settings", more!)).toBe(true);
    expect(isActive("/more", more!)).toBe(true);
  });
});
