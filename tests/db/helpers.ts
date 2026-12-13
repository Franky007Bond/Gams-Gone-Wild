// Helpers for tests against a local Supabase stack (`supabase start`). Never point these at a
// hosted project: they create and delete Auth users with the service-role key.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { expect } from "vitest";

interface Stack {
  url: string;
  anonKey: string;
  serviceKey: string;
}

let cached: Stack | undefined;

export function stack(): Stack {
  if (cached) return cached;
  const env = process.env;
  if (env.SUPABASE_URL && env.SUPABASE_ANON_KEY && env.SUPABASE_SERVICE_ROLE_KEY) {
    cached = {
      url: env.SUPABASE_URL,
      anonKey: env.SUPABASE_ANON_KEY,
      serviceKey: env.SUPABASE_SERVICE_ROLE_KEY,
    };
  } else {
    const raw = execFileSync("supabase", ["status", "-o", "json"], {
      encoding: "utf8",
      shell: process.platform === "win32",
    });
    const status = JSON.parse(raw) as Record<string, string>;
    cached = {
      url: status.API_URL ?? "",
      anonKey: status.ANON_KEY ?? status.PUBLISHABLE_KEY ?? "",
      serviceKey: status.SERVICE_ROLE_KEY ?? status.SECRET_KEY ?? "",
    };
  }
  if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(cached.url)) {
    throw new Error("Database tests only run against a local Supabase stack");
  }
  return cached;
}

const clientOptions = { auth: { persistSession: false, autoRefreshToken: false } };

export function adminClient(): SupabaseClient {
  const { url, serviceKey } = stack();
  return createClient(url, serviceKey, clientOptions);
}

export function anonymousClient(): SupabaseClient {
  const { url, anonKey } = stack();
  return createClient(url, anonKey, clientOptions);
}

export interface TestMember {
  id: string;
  email: string;
  client: SupabaseClient;
}

const created: string[] = [];

/** Creates an Auth user, a profile, and optionally an Organizer role; returns a signed-in client. */
export async function createMember(
  label: string,
  options: { organizer?: boolean } = {},
): Promise<TestMember> {
  const admin = adminClient();
  const email = `${label}-${randomUUID()}@example.test`;
  const password = randomUUID();

  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`createUser failed: ${error?.message}`);
  const id = data.user.id;
  created.push(id);

  const profile = await admin
    .from("profiles")
    .insert({ id, display_name: label, avatar_kind: "emoji", avatar_value: "🐐" });
  expect(profile.error).toBeNull();
  if (options.organizer)
    expect((await admin.from("organizers").insert({ user_id: id })).error).toBeNull();

  const client = anonymousClient();
  const signIn = await client.auth.signInWithPassword({ email, password });
  expect(signIn.error).toBeNull();
  return { id, email, client };
}

/** Deletes every user created by createMember; their member-owned rows cascade. */
export async function deleteCreatedMembers(): Promise<void> {
  const admin = adminClient();
  for (const id of created.splice(0)) await admin.auth.admin.deleteUser(id);
}

type Res = { data: unknown; error: unknown };

/** A read or update/delete that must return nothing (RLS filtered it) or fail outright. */
export function expectNoRows(result: Res): void {
  const empty = Array.isArray(result.data) && result.data.length === 0;
  expect(result.error !== null || empty, JSON.stringify(result)).toBe(true);
}

export function expectError(result: Res): void {
  expect(result.error, "expected the operation to be rejected").not.toBeNull();
}

export function expectOk(result: Res): void {
  expect(result.error, JSON.stringify(result.error)).toBeNull();
}

export const runId = randomUUID().slice(0, 8);
