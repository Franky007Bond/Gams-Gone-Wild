// Seed-file contract (AQ-5; SC-009, SC-010, SC-016). Versioned plain files in content/seed/ are
// validated here, then inserted add-only: rows that already exist are never overwritten. Seeded
// resources and motivation items go live as approved, so their values pass the same checks an
// Organizer's or a member's input does before they are inserted (REQ-025 AC-02, AC-04).
// This module is also run directly by Node (scripts/seed.ts), so every import below names its file
// with `.ts` and leads only to modules written the same way.
import { isAstroPose } from "./astro.ts";
import { ASTRO_LINE_MAX_LENGTH, isAstroSituation } from "./astro-lines.ts";
import { isBadgeFamily, isCriterionKind, isFamilyForKind, readThreshold } from "./badge-kinds.ts";
import {
  MOTIVATION_KINDS,
  SUGGESTION_ATTRIBUTION_MAX_LENGTH,
  SUGGESTION_BODY_MAX_LENGTH,
  canonicalVideoUrl,
  isMoodKey,
  parseYouTubeVideoId,
} from "./motivation.ts";
import {
  RESOURCE_DESCRIPTION_MAX_LENGTH,
  RESOURCE_TITLE_MAX_LENGTH,
  isResourceCategory,
  parseResourceUrl,
} from "./resources.ts";

export const SEED_VERSION = 1;

/** Per seedable table: the unique column that identifies a seed row, and the columns a seed may set. */
export const SEED_TABLES = {
  badge_catalogue: {
    conflictColumn: "key",
    columns: [
      "key",
      "family",
      "name",
      "description",
      "criterion",
      "threshold",
      "sort_order",
      "active",
    ],
  },
  astro_lines: {
    conflictColumn: "seed_key",
    columns: ["seed_key", "situation", "body", "pose", "active"],
  },
  resources: {
    conflictColumn: "seed_key",
    columns: ["seed_key", "category", "title", "description", "url"],
  },
  motivation_items: {
    conflictColumn: "seed_key",
    columns: ["seed_key", "kind", "body", "attribution", "video_url", "mood_tags"],
  },
} as const;

export type SeedTable = keyof typeof SEED_TABLES;
export type SeedRow = Record<string, unknown>;

export interface SeedFile {
  version: typeof SEED_VERSION;
  table: SeedTable;
  rows: SeedRow[];
}

export class SeedFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SeedFileError";
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isSeedTable(value: unknown): value is SeedTable {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(SEED_TABLES, value);
}

/**
 * Validates untrusted seed-file content. Rejects unknown tables and unknown columns, so a seed
 * can never set ids, status, approval, attribution, or any other server-owned column.
 */
export function parseSeedFile(input: unknown, label = "seed file"): SeedFile {
  if (!isPlainObject(input)) throw new SeedFileError(`${label}: expected an object`);
  if (input.version !== SEED_VERSION) {
    throw new SeedFileError(`${label}: unsupported version (expected ${SEED_VERSION})`);
  }
  if (!isSeedTable(input.table)) throw new SeedFileError(`${label}: unknown table`);
  if (!Array.isArray(input.rows)) throw new SeedFileError(`${label}: rows must be an array`);

  const table = input.table;
  const { conflictColumn, columns } = SEED_TABLES[table];
  const allowed: readonly string[] = columns;
  const seen = new Set<string>();

  const rows = input.rows.map((row: unknown, index: number): SeedRow => {
    if (!isPlainObject(row)) throw new SeedFileError(`${label}: row ${index} must be an object`);
    for (const column of Object.keys(row)) {
      if (!allowed.includes(column)) {
        throw new SeedFileError(`${label}: row ${index} has unsupported column "${column}"`);
      }
    }
    const key = row[conflictColumn];
    if (typeof key !== "string" || key.trim() === "") {
      throw new SeedFileError(`${label}: row ${index} needs a non-empty "${conflictColumn}"`);
    }
    if (seen.has(key)) throw new SeedFileError(`${label}: duplicate "${conflictColumn}" ${key}`);
    seen.add(key);
    return checkRowValues(table, { ...row }, `${label}: row ${index}`);
  });

  return { version: SEED_VERSION, table, rows };
}

function fail(where: string, column: string): never {
  throw new SeedFileError(`${where} has an invalid "${column}"`);
}

function hasControlCharacter(value: string): boolean {
  return [...value].some((ch) => {
    const code = ch.charCodeAt(0);
    return code < 0x20 || code === 0x7f;
  });
}

/** Plain text of 1..max characters with no control characters; markup is not special here, it is
 * stored as typed and every screen renders it as text (SC-010). */
function checkText(row: SeedRow, column: string, max: number, where: string): void {
  const value = row[column];
  if (value === undefined) return;
  if (typeof value !== "string" || value.trim() === "" || value.length > max) fail(where, column);
  if (hasControlCharacter(value)) fail(where, column);
}

function checkOptionalText(row: SeedRow, column: string, max: number, where: string): void {
  if (row[column] === undefined || row[column] === null) return;
  checkText(row, column, max, where);
}

/**
 * Checks the values of one seed row against the rules that apply to the same content elsewhere.
 * A column the row does not carry is left to the database's own constraints. An address is
 * replaced by its checked form, so what is stored is what the link renderer accepts (SC-009).
 */
function checkRowValues(table: SeedTable, row: SeedRow, where: string): SeedRow {
  if (table === "resources") {
    if (row.category !== undefined && !isResourceCategory(row.category)) fail(where, "category");
    checkText(row, "title", RESOURCE_TITLE_MAX_LENGTH, where);
    checkText(row, "description", RESOURCE_DESCRIPTION_MAX_LENGTH, where);
    if (row.url !== undefined) {
      const url = parseResourceUrl(row.url);
      if (url === null) fail(where, "url");
      row.url = url;
    }
  } else if (table === "motivation_items") {
    if (row.kind !== undefined && !(MOTIVATION_KINDS as readonly unknown[]).includes(row.kind)) {
      fail(where, "kind");
    }
    checkText(row, "body", SUGGESTION_BODY_MAX_LENGTH, where);
    checkOptionalText(row, "attribution", SUGGESTION_ATTRIBUTION_MAX_LENGTH, where);
    const hasVideo = row.video_url !== undefined && row.video_url !== null;
    if (hasVideo) {
      const id = parseYouTubeVideoId(row.video_url);
      if (id === null) fail(where, "video_url");
      row.video_url = canonicalVideoUrl(id);
    }
    if (row.kind === "video" && !hasVideo) fail(where, "video_url");
    if (row.kind !== undefined && row.kind !== "video" && hasVideo) fail(where, "video_url");
    if (row.mood_tags !== undefined) {
      const tags = row.mood_tags;
      if (!Array.isArray(tags) || !tags.every((tag) => isMoodKey(tag))) fail(where, "mood_tags");
    }
  } else if (table === "astro_lines") {
    if (row.situation !== undefined && !isAstroSituation(row.situation)) fail(where, "situation");
    checkText(row, "body", ASTRO_LINE_MAX_LENGTH, where);
    if (row.pose !== undefined && row.pose !== null && !isAstroPose(row.pose)) fail(where, "pose");
    if (row.active !== undefined && typeof row.active !== "boolean") fail(where, "active");
  } else {
    if (row.family !== undefined && !isBadgeFamily(row.family)) fail(where, "family");
    if (row.criterion !== undefined && !isCriterionKind(row.criterion)) fail(where, "criterion");
    if (isCriterionKind(row.criterion)) {
      if (isBadgeFamily(row.family) && !isFamilyForKind(row.criterion, row.family)) {
        fail(where, "family");
      }
      // SC-016: an in-range number for the criterion, or none where the criterion takes none.
      if (readThreshold(row.criterion, row.threshold) === undefined) fail(where, "threshold");
    } else if (
      row.threshold !== undefined &&
      row.threshold !== null &&
      (typeof row.threshold !== "number" || !Number.isFinite(row.threshold) || row.threshold <= 0)
    ) {
      fail(where, "threshold");
    }
    if (row.sort_order !== undefined && !Number.isInteger(row.sort_order))
      fail(where, "sort_order");
    if (row.active !== undefined && typeof row.active !== "boolean") fail(where, "active");
  }
  return row;
}

/** Columns the server adds to seeded rows so they go live without a member attribution. */
export function seedDefaults(table: SeedTable, nowIso: string): SeedRow {
  if (table === "resources" || table === "motivation_items") {
    return { status: "approved", approved_at: nowIso };
  }
  return {};
}
