// Application rules for admission and sign-in (REQ-003). Depends only on the AccessPort contract,
// never on Supabase or Next.js types (DR-2, DR-5).
import {
  inviteCodeMatches,
  parseAuthCode,
  parseEmail,
  parseInviteCode,
  type AccessStatus,
} from "@/domain/access";

export interface SessionUser {
  id: string;
}

/** What the access service needs from the auth provider. Implemented by the Supabase adapter. */
export interface AccessPort {
  /** The current invite code, or null when none is configured. */
  getInviteCode(): Promise<string | null>;
  /** Makes sure an Auth user exists for the email. Admits nobody if it throws. */
  ensureMember(email: string): Promise<void>;
  /** Asks the provider to send one passwordless link to an existing user. Never creates users. */
  sendLink(email: string): Promise<void>;
  /** Trades the one-time callback code for a cookie session. False when it is invalid or used. */
  exchangeCode(code: string): Promise<boolean>;
  /** The member behind the current session, verified with the provider; null when none. */
  getUser(): Promise<SessionUser | null>;
}

/** FR-1.1, FR-1.2, FR-1.4: invite-gated join. Only a current code leads to an email link. */
export async function requestJoin(
  port: AccessPort,
  input: { email: unknown; inviteCode: unknown },
): Promise<AccessStatus> {
  const email = parseEmail(input.email);
  const supplied = parseInviteCode(input.inviteCode);
  if (!email || !supplied) return "invalid_input";

  try {
    const current = await port.getInviteCode();
    if (current === null || !inviteCodeMatches(supplied, current)) return "invalid_invite";
    await port.ensureMember(email);
    await port.sendLink(email);
    return "sent";
  } catch {
    return "unavailable";
  }
}

/**
 * FR-1.11: a returning member asks for a new link. The answer is the same whether or not the
 * address belongs to a member, so it cannot be used to find out who has joined.
 */
export async function requestNewLink(
  port: AccessPort,
  input: { email: unknown },
): Promise<AccessStatus> {
  const email = parseEmail(input.email);
  if (!email) return "invalid_input";
  try {
    await port.sendLink(email);
  } catch {
    // Deliberately indistinguishable from success (AC-04).
  }
  return "sent";
}

/** FR-1.3: completes sign-in from the magic-link callback. */
export async function completeSignIn(port: AccessPort, code: unknown): Promise<boolean> {
  const authCode = parseAuthCode(code);
  if (!authCode) return false;
  try {
    return await port.exchangeCode(authCode);
  } catch {
    return false;
  }
}

/** SC-001: the verified member behind the request, or null. Never trusts a client-supplied id. */
export async function currentMember(port: AccessPort): Promise<SessionUser | null> {
  try {
    return await port.getUser();
  } catch {
    return null;
  }
}
