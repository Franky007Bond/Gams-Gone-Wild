// Application commands for the Astro message library (REQ-017). Called by Server Components and
// Server Actions. Each one verifies the member first (SC-001), reads only the fields it names
// (SC-002), and returns view models, never rows (SC-003). Writes are Organizer-only: the service
// checks the role on every call and the database policies refuse the same writes (SC-016).
import { cookies } from "next/headers";
import type { AstroLineFormState, AstroLineView } from "@/domain/astro-lines";
import { getCurrentMember, requireMember } from "@/server/access/commands";
import { createAstroStores } from "@/server/adapters/supabase-astro";
import { readOwnProfileSettings } from "@/server/profile/commands";
import {
  addAstroLine,
  readAstroAdmin,
  readAstroCatalogue,
  removeAstroLine,
  saveAstroLine,
  type AstroAdminResult,
  type AstroDeps,
} from "./service";

async function deps(): Promise<AstroDeps> {
  const store = await cookies();
  return createAstroStores({
    getAll: () => store.getAll().map(({ name, value }) => ({ name, value })),
    set: (name, value, options) => store.set(name, value, options),
  });
}

/** What the signed-in screens need for Astro moments (FR-12.1, FR-12.3). */
export interface AstroContext {
  lines: AstroLineView[];
  quiet: boolean;
}

/**
 * The live lines and the member's Quiet Astro setting, for the layout. Nothing for a signed-out
 * caller, and never a redirect: the layout decides who gets in. Either part that cannot be read
 * falls back to no lines and Quiet Astro off, so screens show their fixed text.
 */
export async function readAstroContext(): Promise<AstroContext | null> {
  const member = await getCurrentMember();
  if (!member) return null;
  const [lines, settings] = await Promise.all([
    readAstroCatalogue(await deps()).catch(() => []),
    readOwnProfileSettings().catch(() => null),
  ]);
  return { lines, quiet: settings?.settings.quietAstro ?? false };
}

/** For the Organizer page: every line and the coverage; "forbidden" for a Member. */
export async function readAstroAdminView(): Promise<AstroAdminResult> {
  const member = await requireMember();
  try {
    return await readAstroAdmin(await deps(), member);
  } catch {
    return { status: "unavailable" };
  }
}

/** FR-12.6: adds a line. Reads only `situation`, `body`, `pose`, and `active`. */
export async function submitAstroLineAdd(formData: FormData): Promise<AstroLineFormState> {
  const member = await requireMember();
  try {
    return await addAstroLine(await deps(), member, {
      situation: formData.get("situation"),
      body: formData.get("body"),
      pose: formData.get("pose"),
      active: formData.get("active"),
    });
  } catch {
    return { status: "unavailable" };
  }
}

/** FR-12.6: saves an edit, including switching a line on or off. */
export async function submitAstroLineSave(
  id: string,
  formData: FormData,
): Promise<AstroLineFormState> {
  const member = await requireMember();
  try {
    return await saveAstroLine(await deps(), member, {
      id,
      situation: formData.get("situation"),
      body: formData.get("body"),
      pose: formData.get("pose"),
      active: formData.get("active"),
    });
  } catch {
    return { status: "unavailable" };
  }
}

/** FR-12.6: removes a line. */
export async function submitAstroLineRemoval(id: string): Promise<AstroLineFormState> {
  const member = await requireMember();
  try {
    return await removeAstroLine(await deps(), member, id);
  } catch {
    return { status: "unavailable" };
  }
}
