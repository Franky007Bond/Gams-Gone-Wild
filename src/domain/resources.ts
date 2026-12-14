// Resource library (REQ-015; FR-8.1-FR-8.8, FR-10.1-FR-10.3; SC-009, SC-010, SC-016). Pure
// functions: no React, Next.js, or vendor imports (DR-2). Nothing in here fetches or follows a
// link. A resource address is only ever checked as text and then shown as a plain link the member
// chooses to open, so there is no server-side fetch target and no redirect to attack (SC-009).

/** FR-8.1. The keys are what the database stores in resources.category, in display order. */
export const RESOURCE_CATEGORIES = [
  "hiking_strength",
  "stairs_vertical",
  "mobility_injury_prevention",
  "endurance",
  "dolomites_route_safety",
  "gear",
] as const;
export type ResourceCategory = (typeof RESOURCE_CATEGORIES)[number];

export function isResourceCategory(value: unknown): value is ResourceCategory {
  return typeof value === "string" && (RESOURCE_CATEGORIES as readonly string[]).includes(value);
}

/**
 * Longest text accepted. PROVISIONAL: the specification gives no limits; these only keep one
 * request from carrying unbounded text, like the limits for activity notes and suggestions.
 */
export const RESOURCE_TITLE_MAX_LENGTH = 100;
export const RESOURCE_DESCRIPTION_MAX_LENGTH = 300;
export const RESOURCE_NOTE_MAX_LENGTH = 300;
export const RESOURCE_URL_MAX_LENGTH = 300;
export const RESOURCE_QUERY_MAX_LENGTH = 100;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isResourceId(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

/** Row of public.resources as the member-facing read takes it: approved rows, these columns only. */
export interface ResourceRow {
  id: string;
  category: ResourceCategory;
  title: string;
  description: string;
  url: string;
}

/** What an Organizer reads in addition: the review state and the suggester's note. */
export interface ResourceAdminRow extends ResourceRow {
  status: "pending" | "approved";
  suggestion_note: string | null;
}

/** One approved resource as the browser receives it (SC-003): no status, author, or approver. */
export interface ResourceView {
  id: string;
  category: ResourceCategory;
  title: string;
  description: string;
  /** Already checked by `parseResourceUrl`; the browser checks it again before it links. */
  url: string;
}

/**
 * One resource in the Organizer screen. `href` is the checked address, or null when the stored
 * address does not pass the check: the text is still shown so the Organizer can fix it, but it
 * never becomes a link (SC-009). There is no author or reporter here, only whether a flag is open.
 */
export interface ResourceAdminView {
  id: string;
  category: ResourceCategory;
  title: string;
  description: string;
  url: string;
  href: string | null;
  status: "pending" | "approved";
  note: string | null;
  flagged: boolean;
}

export interface ResourceAdminOverview {
  /** FR-10.1: suggestions waiting for a decision, oldest first. */
  pending: ResourceAdminView[];
  /** FR-10.3: approved resources with an open broken-link flag. */
  flagged: ResourceAdminView[];
  /** The rest of the live library. */
  approved: ResourceAdminView[];
}

export type ResourceField = "category" | "title" | "description" | "url" | "note";
export type ResourceErrors = Partial<Record<ResourceField, string>>;

/** An Organizer's resource: what they add, or what they edit before saving or approving. */
export interface ResourceEntry {
  category: ResourceCategory;
  title: string;
  description: string;
  url: string;
}

/** A member's suggestion (FR-8.4): the link, what it is, and an optional note. */
export interface ResourceSuggestionInput {
  category: ResourceCategory;
  title: string;
  url: string;
  note: string | null;
}

export type ParseResult<T> = { ok: true; value: T } | { ok: false; errors: ResourceErrors };

/** What the member form and the Organizer forms show after a submit. */
export type ResourceFormState =
  | { status: "idle" }
  | { status: "saved" }
  | { status: "invalid"; errors: ResourceErrors }
  | { status: "forbidden" }
  | { status: "not_found" }
  | { status: "unavailable" };

export interface ResourceFilter {
  query: string;
  category: ResourceCategory | null;
}

// ---------------------------------------------------------------------------------------------
// External addresses (SC-009)
// ---------------------------------------------------------------------------------------------

// A public host name: at least two dot-separated labels, and a last label that is letters (or
// punycode). A numeric last label rules out every IPv4 spelling (the URL parser turns decimal,
// octal, and hex forms into dotted numbers); a name with a colon is an IPv6 literal and fails the
// label pattern; a single label such as `localhost` has no dot.
const HOST_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const HOST_TLD = /^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;
// Names that are reserved for private networks, local use, or documentation (RFC 6761, 6762,
// 6761-adjacent practice). They are letters, so the last-label rule alone would let them pass.
const RESERVED_TLDS = new Set([
  "localhost",
  "local",
  "internal",
  "intranet",
  "private",
  "corp",
  "home",
  "lan",
  "test",
  "invalid",
  "onion",
  "arpa",
]);

function isPublicHost(host: string): boolean {
  const labels = host.split(".");
  const tld = labels[labels.length - 1] ?? "";
  return (
    labels.length >= 2 &&
    labels.slice(0, -1).every((label) => HOST_LABEL.test(label)) &&
    HOST_TLD.test(tld) &&
    !RESERVED_TLDS.has(tld)
  );
}

/**
 * Checks a resource address and returns the form that is stored and linked, or null.
 *
 * Accepted: an https address with a public DNS host name, no credentials, no custom port, and no
 * whitespace or control characters. Everything else is refused: other schemes (javascript:, data:,
 * http:, file:, and so on), IP addresses, `localhost`, single-label and private-network names,
 * userinfo tricks such as `https://a.com@evil.test`, and overlong text. The fragment is dropped.
 *
 * This decides what may be rendered as a link or saved. It never fetches (there is no server-side
 * fetch of a resource address in this version), so no fetch target can be chosen by a member.
 */
export function parseResourceUrl(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const text = input.trim();
  if (text === "" || text.length > RESOURCE_URL_MAX_LENGTH) return null;
  // The URL parser silently strips tabs and newlines; refuse them instead.
  if (
    /\s/.test(text) ||
    [...text].some((ch) => ch.charCodeAt(0) < 0x20 || ch.charCodeAt(0) === 0x7f)
  ) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  if (url.hostname.endsWith(".") || !isPublicHost(url.hostname)) return null;
  return `${url.origin}${url.pathname}${url.search}`;
}

/** The host name shown next to a link, so a member sees where it leads. Null for a bad address. */
export function resourceHost(url: unknown): string | null {
  const checked = parseResourceUrl(url);
  return checked ? new URL(checked).hostname : null;
}

/** A stored row as a view, or null when its stored address fails the check (never rendered). */
export function toResourceView(row: ResourceRow): ResourceView | null {
  const url = parseResourceUrl(row.url);
  if (!url) return null;
  return {
    id: row.id,
    category: row.category,
    title: row.title,
    description: row.description,
    url,
  };
}

export function toAdminView(row: ResourceAdminRow, flagged: boolean): ResourceAdminView {
  return {
    id: row.id,
    category: row.category,
    title: row.title,
    description: row.description,
    url: row.url,
    href: parseResourceUrl(row.url),
    status: row.status,
    note: row.suggestion_note,
    flagged,
  };
}

// ---------------------------------------------------------------------------------------------
// Search and filter (FR-8.3)
// ---------------------------------------------------------------------------------------------

/**
 * Reads what the browser sent for a search. Returns null for anything that is not text within the
 * limit, or a category the library does not have. An empty search and no category list everything.
 */
export function parseResourceFilter(raw: {
  query?: unknown;
  category?: unknown;
}): ResourceFilter | null {
  const queryInput = raw.query ?? "";
  if (typeof queryInput !== "string") return null;
  const query = queryInput.trim().replace(/\s+/g, " ").toLowerCase();
  if (query.length > RESOURCE_QUERY_MAX_LENGTH) return null;

  const categoryInput = raw.category ?? "";
  if (categoryInput === "") return { query, category: null };
  if (!isResourceCategory(categoryInput)) return null;
  return { query, category: categoryInput };
}

/** Keeps the resources in the category whose title or description contains every search word. */
export function filterResources<T extends Pick<ResourceRow, "category" | "title" | "description">>(
  rows: readonly T[],
  filter: ResourceFilter,
): T[] {
  const words = filter.query === "" ? [] : filter.query.split(" ");
  return rows.filter((row) => {
    if (filter.category && row.category !== filter.category) return false;
    const haystack = `${row.title} ${row.description}`.toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}

/** FR-8.1: the six categories in order, each with its resources, oldest first within a category. */
export function groupResources<T extends Pick<ResourceRow, "category">>(
  items: readonly T[],
): { category: ResourceCategory; items: T[] }[] {
  return RESOURCE_CATEGORIES.map((category) => ({
    category,
    items: items.filter((item) => item.category === category),
  }));
}

// ---------------------------------------------------------------------------------------------
// Member suggestions and Organizer entries (FR-8.4, FR-8.7)
// ---------------------------------------------------------------------------------------------

function field(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function checkCommon(
  raw: { category: unknown; title: unknown; url: unknown },
  errors: ResourceErrors,
): { category: ResourceCategory | null; title: string; url: string | null } {
  const category = isResourceCategory(raw.category) ? raw.category : null;
  if (!category) errors.category = "category";
  const title = field(raw.title);
  if (title === "" || title.length > RESOURCE_TITLE_MAX_LENGTH) errors.title = "title";
  const url = parseResourceUrl(raw.url);
  if (!url) errors.url = "url";
  return { category, title, url };
}

/**
 * Validates a member's suggested resource. The value returned holds the checked address, never
 * the text the member typed. It has no status field: a suggestion can only ever be stored as
 * pending (SC-016).
 */
export function parseResourceSuggestion(raw: {
  category: unknown;
  title: unknown;
  url: unknown;
  note: unknown;
}): ParseResult<ResourceSuggestionInput> {
  const errors: ResourceErrors = {};
  const { category, title, url } = checkCommon(raw, errors);
  const note = field(raw.note);
  if (note.length > RESOURCE_NOTE_MAX_LENGTH) errors.note = "note";
  if (!category || !url || Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { category, title, url, note: note === "" ? null : note } };
}

/**
 * Validates what an Organizer adds or edits. A live entry shows a title, a description, a
 * category, and a link (FR-8.2), so the description is required here.
 */
export function parseResourceEntry(raw: {
  category: unknown;
  title: unknown;
  description: unknown;
  url: unknown;
}): ParseResult<ResourceEntry> {
  const errors: ResourceErrors = {};
  const { category, title, url } = checkCommon(raw, errors);
  const description = field(raw.description);
  if (description === "" || description.length > RESOURCE_DESCRIPTION_MAX_LENGTH) {
    errors.description = "description";
  }
  if (!category || !url || Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { category, title, description, url } };
}
