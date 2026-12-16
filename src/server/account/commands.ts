// Application commands for member export and account deletion (REQ-018). Called by Server
// Actions. Each one verifies the member first (SC-001) and acts on that member only: neither takes
// a member identifier, and the deletion form is read for `confirmed` alone (SC-002, SC-013).
import { cookies } from "next/headers";
import { isConfirmed, type DeleteAccountFormState, type ExportFormState } from "@/domain/account";
import { requireMember } from "@/server/access/commands";
import { sessionCookieFlags, type CookieStore } from "@/server/adapters/supabase-access";
import { createAccountStore } from "@/server/adapters/supabase-account";
import { createMemberRemovalStore } from "@/server/adapters/supabase-members";
import { deleteOwnAccount, exportOwnData, type AccountDeps } from "./service";

async function deps(): Promise<AccountDeps> {
  const store = await cookies();
  const jar: CookieStore = {
    getAll: () => store.getAll().map(({ name, value }) => ({ name, value })),
    set: (name, value, options) => store.set(name, value, options),
  };
  return {
    store: createAccountStore(jar),
    removal: createMemberRemovalStore(),
    endSession: () => {
      // The Auth user is gone, so the server already rejects these cookies; clearing them keeps
      // the browser tidy. Supabase names every session cookie `sb-...`.
      for (const { name } of jar.getAll()) {
        if (name.startsWith("sb-")) jar.set(name, "", { ...sessionCookieFlags(), maxAge: 0 });
      }
    },
  };
}

/** FR-11.1: the signed-in member's own activities, goals, and favorites as a JSON file. */
export async function submitDataExport(): Promise<ExportFormState> {
  const member = await requireMember();
  try {
    return await exportOwnData(await deps(), member);
  } catch {
    return { status: "unavailable" };
  }
}

/** FR-11.2, FR-11.3: deletes the signed-in member's account. Reads only `confirmed`. */
export async function submitAccountDeletion(formData: FormData): Promise<DeleteAccountFormState> {
  const member = await requireMember();
  try {
    const result = await deleteOwnAccount(await deps(), member, {
      confirmed: isConfirmed(formData.get("confirmed")),
    });
    return { status: result.status };
  } catch {
    return { status: "unavailable" };
  }
}
