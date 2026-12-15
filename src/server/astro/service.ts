// Application rules for the Astro message library (REQ-017; FR-12.1-FR-12.6; SC-001, SC-003,
// SC-010, SC-016). Depends only on the ports below, never on Supabase or Next.js types (DR-2,
// DR-5). Every member can read the live lines. Everything that changes a line checks the Organizer
// role here on every call, and the database policies refuse the same writes independently.
import {
  isAstroLineId,
  parseAstroLineEntry,
  situationCoverage,
  toAstroLineAdminView,
  toAstroLineView,
  type AstroAdminOverview,
  type AstroLineEntry,
  type AstroLineFormState,
  type AstroLineRow,
  type AstroLineView,
} from "@/domain/astro-lines";
import type { SessionUser } from "@/server/access/service";

/** Member-session persistence. The adapter runs under the member's session, so policies apply. */
export interface AstroStore {
  isOrganizer(userId: string): Promise<boolean>;
  /** Live lines only. */
  listLive(): Promise<AstroLineRow[]>;
}

/** Organizer persistence, under the Organizer's own session (row-level policies apply). */
export interface AstroAdminStore {
  /** Every line, live or switched off. */
  listAll(): Promise<AstroLineRow[]>;
  create(entry: AstroLineEntry): Promise<void>;
  /** Replaces the editable fields. Says whether a row was changed. */
  update(id: string, entry: AstroLineEntry): Promise<boolean>;
  /** Says whether a row was deleted. */
  remove(id: string): Promise<boolean>;
}

export interface AstroDeps {
  store: AstroStore;
  admin: AstroAdminStore;
}

/**
 * The live lines a screen can choose from (FR-12.1, FR-12.4). Selection itself happens where the
 * message is shown, because "the last five shown" is what this browser session has shown. When the
 * library cannot be read, the answer is an empty list and screens keep their fixed text.
 */
export async function readAstroCatalogue(deps: AstroDeps): Promise<AstroLineView[]> {
  try {
    return (await deps.store.listLive()).map(toAstroLineView);
  } catch {
    return [];
  }
}

export type AstroAdminResult =
  | { status: "ok"; overview: AstroAdminOverview }
  | { status: "forbidden" }
  | { status: "unavailable" };

/** FR-12.6: every line, with how many live ones each situation has against the minimum. */
export async function readAstroAdmin(
  deps: AstroDeps,
  member: SessionUser,
): Promise<AstroAdminResult> {
  try {
    if (!(await deps.store.isOrganizer(member.id))) return { status: "forbidden" };
  } catch {
    return { status: "unavailable" };
  }
  try {
    const rows = await deps.admin.listAll();
    return {
      status: "ok",
      overview: { lines: rows.map(toAstroLineAdminView), coverage: situationCoverage(rows) },
    };
  } catch {
    return { status: "unavailable" };
  }
}

interface LineForm {
  situation: unknown;
  body: unknown;
  pose: unknown;
  active: unknown;
}

/** FR-12.6, SC-016: an Organizer adds a line. A Member's attempt changes nothing. */
export async function addAstroLine(
  deps: AstroDeps,
  member: SessionUser,
  form: LineForm,
): Promise<AstroLineFormState> {
  try {
    if (!(await deps.store.isOrganizer(member.id))) return { status: "forbidden" };
  } catch {
    return { status: "unavailable" };
  }
  const parsed = parseAstroLineEntry(form);
  if (!parsed.ok) return { status: "invalid", errors: parsed.errors };
  try {
    await deps.admin.create(parsed.value);
    return { status: "saved" };
  } catch {
    return { status: "unavailable" };
  }
}

/** FR-12.6: an Organizer edits a line, including switching it on or off. */
export async function saveAstroLine(
  deps: AstroDeps,
  member: SessionUser,
  form: LineForm & { id: unknown },
): Promise<AstroLineFormState> {
  try {
    if (!(await deps.store.isOrganizer(member.id))) return { status: "forbidden" };
  } catch {
    return { status: "unavailable" };
  }
  if (!isAstroLineId(form.id)) return { status: "not_found" };
  const parsed = parseAstroLineEntry(form);
  if (!parsed.ok) return { status: "invalid", errors: parsed.errors };
  try {
    return (await deps.admin.update(form.id, parsed.value))
      ? { status: "saved" }
      : { status: "not_found" };
  } catch {
    return { status: "unavailable" };
  }
}

/** FR-12.6: an Organizer removes a line. */
export async function removeAstroLine(
  deps: AstroDeps,
  member: SessionUser,
  id: unknown,
): Promise<AstroLineFormState> {
  try {
    if (!(await deps.store.isOrganizer(member.id))) return { status: "forbidden" };
  } catch {
    return { status: "unavailable" };
  }
  if (!isAstroLineId(id)) return { status: "not_found" };
  try {
    return (await deps.admin.remove(id)) ? { status: "saved" } : { status: "not_found" };
  } catch {
    return { status: "unavailable" };
  }
}
