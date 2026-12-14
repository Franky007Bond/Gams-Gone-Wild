// Application commands for access (OD-003). Called by Server Actions and the callback Route
// Handler; this is the only place that wires Next.js cookies to the Supabase adapter.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { AccessFormState } from "@/domain/access";
import { createAccessPort } from "@/server/adapters/supabase-access";
import {
  completeSignIn,
  currentMember,
  requestJoin,
  requestNewLink,
  type SessionUser,
} from "./service";

async function port() {
  const store = await cookies();
  return createAccessPort({
    getAll: () => store.getAll().map(({ name, value }) => ({ name, value })),
    set: (name, value, options) => store.set(name, value, options),
  });
}

/** Join form (FR-1.1, FR-1.2, FR-1.4). Reads only the two fields it names; nothing else counts. */
export async function submitJoin(formData: FormData): Promise<AccessFormState> {
  try {
    const status = await requestJoin(await port(), {
      email: formData.get("email"),
      inviteCode: formData.get("inviteCode"),
    });
    return { status };
  } catch {
    return { status: "unavailable" };
  }
}

/** Request-new-link form for members whose session has expired (FR-1.11). */
export async function submitNewLink(formData: FormData): Promise<AccessFormState> {
  try {
    return { status: await requestNewLink(await port(), { email: formData.get("email") }) };
  } catch (error) {
    // Reaching here means the access port could not be built (usually missing server config).
    console.error("submitNewLink failed:", error instanceof Error ? error.message : "unknown");
    return { status: "unavailable" };
  }
}

/** Magic-link callback (FR-1.3). True when the code produced a session. */
export async function finishSignIn(code: string | null): Promise<boolean> {
  try {
    return await completeSignIn(await port(), code);
  } catch {
    return false;
  }
}

/** The verified member for this request, or null (SC-001). */
export async function getCurrentMember(): Promise<SessionUser | null> {
  try {
    return await currentMember(await port());
  } catch (error) {
    console.error("getCurrentMember failed:", error instanceof Error ? error.message : "unknown");
    return null;
  }
}

/** For protected pages and actions: the verified member, or a redirect to the re-entry page. */
export async function requireMember(): Promise<SessionUser> {
  const member = await getCurrentMember();
  if (!member) redirect("/sign-in");
  return member;
}
