// Code-level text for the access screens (AQ-5). Astro speaks warmly and never blames (FR-12.2).
// None of these reveal whether an address belongs to a member.
import type { AccessFormState } from "@/domain/access";

export const joinMessages: Record<AccessFormState["status"], string | null> = {
  idle: null,
  sent: "Check your inbox! Astro sent a sign-in link. Open it on this device.",
  invalid_input: "Astro could not read that. Please check the email address and the invite code.",
  invalid_invite:
    "Astro does not recognise that invite code. It may have been replaced, so ask your Organizer for the current one.",
  unavailable: "Astro tripped on the trail. Nothing was sent, so please try again in a moment.",
};

export const newLinkMessages: Record<AccessFormState["status"], string | null> = {
  idle: null,
  sent: "If that address belongs to a member, Astro sent a new sign-in link. Open it on this device.",
  invalid_input: "Astro could not read that email address. Please check it and try again.",
  invalid_invite: null,
  unavailable: "Astro tripped on the trail. Please try again in a moment.",
};

export const expiredLinkMessage =
  "That sign-in link has expired or was already used. Astro can send a new one.";
