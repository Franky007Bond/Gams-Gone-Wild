import { describe, expect, it } from "vitest";
import {
  RESOURCE_CATEGORIES,
  RESOURCE_QUERY_MAX_LENGTH,
  RESOURCE_URL_MAX_LENGTH,
  filterResources,
  groupResources,
  isResourceCategory,
  isResourceId,
  parseResourceEntry,
  parseResourceFilter,
  parseResourceSuggestion,
  parseResourceUrl,
  resourceHost,
  toAdminView,
  toResourceView,
  type ResourceAdminRow,
  type ResourceRow,
} from "./resources";

const ID = "00000000-0000-4000-8000-000000000001";

function row(over: Partial<ResourceRow> = {}): ResourceRow {
  return {
    id: ID,
    category: "gear",
    title: "Boots guide",
    description: "How to pick boots for scree",
    url: "https://www.alpenverein.example.org/boots?lang=en#top",
    ...over,
  };
}

describe("categories", () => {
  it("AC-01 FR-8.1 has exactly the six required categories in order", () => {
    expect(RESOURCE_CATEGORIES).toEqual([
      "hiking_strength",
      "stairs_vertical",
      "mobility_injury_prevention",
      "endurance",
      "dolomites_route_safety",
      "gear",
    ]);
  });

  it("recognises only category keys", () => {
    expect(isResourceCategory("gear")).toBe(true);
    expect(isResourceCategory("Gear")).toBe(false);
    expect(isResourceCategory("")).toBe(false);
    expect(isResourceCategory(3)).toBe(false);
    expect(isResourceCategory(undefined)).toBe(false);
  });

  it("recognises only resource ids", () => {
    expect(isResourceId(ID)).toBe(true);
    expect(isResourceId("1; drop table resources")).toBe(false);
    expect(isResourceId(null)).toBe(false);
  });
});

describe("parseResourceUrl", () => {
  it("AC-05 accepts a public https address and drops the fragment", () => {
    expect(parseResourceUrl("https://www.alpenverein.example.org/boots?lang=en#top")).toBe(
      "https://www.alpenverein.example.org/boots?lang=en",
    );
    expect(parseResourceUrl("  https://Example.COM  ")).toBe("https://example.com/");
    expect(parseResourceUrl("https://example.com:443/x")).toBe("https://example.com/x");
    expect(parseResourceUrl("https://xn--bcher-kva.de/")).toBe("https://xn--bcher-kva.de/");
  });

  it.each([
    ["javascript scheme", "javascript:alert(1)"],
    ["data scheme", "data:text/html,<script>alert(1)</script>"],
    ["file scheme", "file:///etc/passwd"],
    ["ftp scheme", "ftp://example.com/file"],
    ["plain http", "http://example.com/"],
    ["scheme-less text", "example.com/path"],
    ["protocol-relative", "//example.com/path"],
    ["mixed-case script scheme", "JaVaScRiPt:alert(1)"],
    ["whitespace in the scheme", "java\tscript:alert(1)"],
    ["a newline inside", "https://exa\nmple.com/"],
    ["a space inside", "https://example.com/a b"],
    ["a control character", "https://example.com/\u0001"],
    ["empty text", ""],
    ["blank text", "   "],
  ])("AC-05 refuses %s", (_name, input) => {
    expect(parseResourceUrl(input)).toBeNull();
  });

  it.each([
    ["localhost", "https://localhost/admin"],
    ["a single-label name", "https://intranet/wiki"],
    ["loopback IPv4", "https://127.0.0.1/"],
    ["private IPv4", "https://10.0.0.5/"],
    ["link-local metadata IPv4", "https://169.254.169.254/latest/meta-data"],
    ["decimal IPv4", "https://2130706433/"],
    ["hex IPv4", "https://0x7f000001/"],
    ["octal IPv4", "https://0177.0.0.1/"],
    ["short IPv4", "https://127.1/"],
    ["IPv6 loopback", "https://[::1]/"],
    ["IPv6 mapped IPv4", "https://[::ffff:127.0.0.1]/"],
    ["a .local name", "https://printer.local/"],
    ["a .internal name", "https://db.internal/"],
    ["a .localhost name", "https://app.localhost/"],
    ["a .lan name", "https://router.lan/"],
    ["a .test name", "https://a.test/"],
    ["a .onion name", "https://abcdef.onion/"],
    ["a reverse-lookup name", "https://1.0.0.127.in-addr.arpa/"],
    ["a trailing dot", "https://example.com./"],
    ["an empty label", "https://exa..mple.com/"],
    ["a label starting with a hyphen", "https://-a.example.com/"],
    ["a numeric last label", "https://example.123/"],
    ["an underscore", "https://exa_mple.com/"],
  ])("AC-05 refuses an unapproved destination: %s", (_name, input) => {
    expect(parseResourceUrl(input)).toBeNull();
  });

  it.each([
    ["credentials", "https://user:pass@example.com/"],
    ["a userinfo trick", "https://trusted.example.com@evil.example.net/"],
    ["a custom port", "https://example.com:8443/"],
  ])("AC-05 refuses %s", (_name, input) => {
    expect(parseResourceUrl(input)).toBeNull();
  });

  it("AC-05 reads a backslash as a path separator, so the host is the first one", () => {
    expect(parseResourceUrl("https://example.com\\@evil.example.net/")).toBe(
      "https://example.com/@evil.example.net/",
    );
  });

  it("refuses text longer than the limit and anything that is not text", () => {
    const long = `https://example.com/${"a".repeat(RESOURCE_URL_MAX_LENGTH)}`;
    expect(parseResourceUrl(long)).toBeNull();
    expect(parseResourceUrl(undefined)).toBeNull();
    expect(parseResourceUrl(null)).toBeNull();
    expect(parseResourceUrl(42)).toBeNull();
    expect(parseResourceUrl({ href: "https://example.com/" })).toBeNull();
  });

  it("names the host that a link leads to, or nothing for a bad address", () => {
    expect(resourceHost("https://www.Example.com/x")).toBe("www.example.com");
    expect(resourceHost("javascript:alert(1)")).toBeNull();
  });
});

describe("views", () => {
  it("SC-009 turns a stored row into a view with the checked address", () => {
    expect(toResourceView(row())).toEqual({
      id: ID,
      category: "gear",
      title: "Boots guide",
      description: "How to pick boots for scree",
      url: "https://www.alpenverein.example.org/boots?lang=en",
    });
  });

  it("SC-009 leaves out a stored row whose address fails the check", () => {
    expect(toResourceView(row({ url: "https://10.0.0.1/admin" }))).toBeNull();
  });

  it("SC-003 the member view carries no review state, author, or note", () => {
    const view = toResourceView({
      ...row(),
      status: "approved",
      suggested_by: "someone",
      suggestion_note: "hi",
    } as ResourceRow);
    expect(Object.keys(view ?? {}).sort()).toEqual(
      ["category", "description", "id", "title", "url"].sort(),
    );
  });

  it("builds the Organizer view with a link only for a checked address", () => {
    const admin: ResourceAdminRow = {
      ...row(),
      status: "pending",
      suggestion_note: "Great read",
    };
    expect(toAdminView(admin, false)).toMatchObject({
      status: "pending",
      note: "Great read",
      flagged: false,
      href: "https://www.alpenverein.example.org/boots?lang=en",
    });
    expect(toAdminView({ ...admin, url: "javascript:alert(1)" }, true)).toMatchObject({
      href: null,
      url: "javascript:alert(1)",
      flagged: true,
    });
  });
});

describe("search and filter", () => {
  const rows = [
    row({ id: "a", category: "gear", title: "Boots guide", description: "Choosing boots" }),
    row({ id: "b", category: "endurance", title: "Long days", description: "Pacing for boots" }),
    row({ id: "c", category: "gear", title: "Poles", description: "Trekking poles" }),
  ];

  it("AC-02 reads a search: trims, collapses spaces, lowercases", () => {
    expect(parseResourceFilter({ query: "  Trekking   POLES ", category: "gear" })).toEqual({
      query: "trekking poles",
      category: "gear",
    });
    expect(parseResourceFilter({})).toEqual({ query: "", category: null });
    expect(parseResourceFilter({ query: null, category: "" })).toEqual({
      query: "",
      category: null,
    });
  });

  it("AC-02 refuses a search that is not text, too long, or names no category", () => {
    expect(parseResourceFilter({ query: 5 })).toBeNull();
    expect(parseResourceFilter({ query: { $ne: "" } })).toBeNull();
    expect(parseResourceFilter({ query: "x".repeat(RESOURCE_QUERY_MAX_LENGTH + 1) })).toBeNull();
    expect(parseResourceFilter({ query: "x".repeat(RESOURCE_QUERY_MAX_LENGTH) })).not.toBeNull();
    expect(parseResourceFilter({ category: "nope" })).toBeNull();
    expect(parseResourceFilter({ category: 1 })).toBeNull();
  });

  it("AC-02 no query and no category returns everything", () => {
    expect(filterResources(rows, { query: "", category: null })).toHaveLength(3);
  });

  it("AC-02 matches every word in the title or description, in any case", () => {
    expect(filterResources(rows, { query: "boots", category: null }).map((r) => r.id)).toEqual([
      "a",
      "b",
    ]);
    expect(
      filterResources(rows, { query: "pacing boots", category: null }).map((r) => r.id),
    ).toEqual(["b"]);
    expect(filterResources(rows, { query: "pacing poles", category: null })).toEqual([]);
  });

  it("AC-02 filters by category and combines it with the search", () => {
    expect(filterResources(rows, { query: "", category: "gear" }).map((r) => r.id)).toEqual([
      "a",
      "c",
    ]);
    expect(filterResources(rows, { query: "boots", category: "gear" }).map((r) => r.id)).toEqual([
      "a",
    ]);
    expect(filterResources(rows, { query: "", category: "hiking_strength" })).toEqual([]);
  });

  it("AC-01 groups into all six categories in order, keeping empty ones", () => {
    const groups = groupResources(rows);
    expect(groups.map((g) => g.category)).toEqual([...RESOURCE_CATEGORIES]);
    expect(groups.map((g) => g.items.length)).toEqual([0, 0, 0, 1, 0, 2]);
  });
});

describe("parseResourceSuggestion", () => {
  const good = {
    category: "gear",
    title: "  Boots guide ",
    url: "https://example.com/boots#x",
    note: "  Helped me a lot ",
  };

  it("AC-03 accepts a suggestion and stores the checked address", () => {
    expect(parseResourceSuggestion(good)).toEqual({
      ok: true,
      value: {
        category: "gear",
        title: "Boots guide",
        url: "https://example.com/boots",
        note: "Helped me a lot",
      },
    });
  });

  it("AC-03 the note is optional", () => {
    const parsed = parseResourceSuggestion({ ...good, note: undefined });
    expect(parsed).toMatchObject({ ok: true, value: { note: null } });
  });

  it("AC-03 the result has no status, so it cannot be stored as approved", () => {
    // A browser can send any extra field; it is not read.
    const sneaky = { ...good, status: "approved", suggested_by: "x" };
    const parsed = parseResourceSuggestion(sneaky);
    expect(parsed.ok && Object.keys(parsed.value).sort()).toEqual(
      ["category", "note", "title", "url"].sort(),
    );
  });

  it("reports each bad field", () => {
    expect(
      parseResourceSuggestion({
        category: "x",
        title: "",
        url: "http://a.b/",
        note: "n".repeat(301),
      }),
    ).toEqual({
      ok: false,
      errors: { category: "category", title: "title", url: "url", note: "note" },
    });
    expect(parseResourceSuggestion({ ...good, title: "t".repeat(101) })).toMatchObject({
      ok: false,
      errors: { title: "title" },
    });
    expect(parseResourceSuggestion({ ...good, url: "javascript:alert(1)" })).toMatchObject({
      ok: false,
      errors: { url: "url" },
    });
  });
});

describe("parseResourceEntry", () => {
  const good = {
    category: "endurance",
    title: "Pacing",
    description: "How to pace a long day",
    url: "https://example.com/pacing",
  };

  it("accepts an Organizer's entry", () => {
    expect(parseResourceEntry({ ...good, description: "  How to pace a long day " })).toEqual({
      ok: true,
      value: good,
    });
  });

  it("FR-8.2 needs a description, within the limit", () => {
    expect(parseResourceEntry({ ...good, description: " " })).toMatchObject({
      ok: false,
      errors: { description: "description" },
    });
    expect(parseResourceEntry({ ...good, description: "d".repeat(301) })).toMatchObject({
      ok: false,
      errors: { description: "description" },
    });
    expect(parseResourceEntry({ ...good, description: "d".repeat(300) }).ok).toBe(true);
  });

  it("reports an unsafe address and a missing category", () => {
    expect(parseResourceEntry({ ...good, url: "https://localhost/", category: undefined })).toEqual(
      {
        ok: false,
        errors: { category: "category", url: "url" },
      },
    );
  });
});
