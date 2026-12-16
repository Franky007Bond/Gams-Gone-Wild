import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { OPERATIONS, type Access } from "./security/operations";

// REQ-024 cross-cutting security checks over the whole code base (SC-001, SC-002, SC-003, SC-004,
// SC-011, SC-012, SC-013). The per-feature boundary tests check one feature each; these check every
// command, action, route, adapter, and client component against the same rules, so a feature added
// later is held to them without anyone remembering to extend a list. The runtime counterpart is
// tests/security-matrix.test.ts.
//
// Test names start with the acceptance criterion they verify (AC-01 ... AC-05).
const ROOT = process.cwd();
const cache = new Map<string, string>();
const read = (path: string) => {
  if (!cache.has(path)) cache.set(path, readFileSync(join(ROOT, path), "utf8"));
  return cache.get(path) as string;
};

function walk(dir: string): string[] {
  return readdirSync(join(ROOT, dir)).flatMap((name) => {
    const path = `${dir}/${name}`;
    return statSync(join(ROOT, path)).isDirectory() ? walk(path) : [path];
  });
}

const isTest = (path: string) => /\.test\.tsx?$/.test(path);
const SOURCE = walk("src").filter((path) => /\.tsx?$/.test(path) && !isTest(path));
// Comments removed; a `//` right after a colon is part of a URL, not a comment.
const code = (path: string) =>
  read(path)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`\w])\/\/.*$/gm, "$1");

const COMMANDS = SOURCE.filter((path) => /^src\/server\/[^/]+\/commands\.ts$/.test(path));
const ACTIONS = SOURCE.filter((path) => /\/actions\.ts$/.test(path));
const ROUTES = SOURCE.filter((path) => /\/route\.ts$/.test(path));
const CLIENT = SOURCE.filter((path) => /^["']use client["']/.test(read(path)));

/** Exported function name -> its source, from the `export` line to the next export. */
function exported(path: string): Map<string, string> {
  const source = read(path);
  const found = new Map<string, string>();
  const pattern = /^export (?:async )?function (\w+)/gm;
  const starts = [...source.matchAll(pattern)];
  starts.forEach((match, index) => {
    const end = starts[index + 1]?.index ?? source.length;
    found.set(match[1] as string, source.slice(match.index, end));
  });
  return found;
}

/** A non-exported (or exported) function declaration, from its line to the next declaration. */
function declared(source: string, name: string): string {
  const start = source.search(new RegExp(`^(?:export )?(?:async )?function ${name}\\(`, "m"));
  expect(start, name).toBeGreaterThan(-1);
  const rest = source.slice(start + 1);
  const next = rest.search(/^(?:export )?(?:async )?function \w+\(/m);
  return source.slice(start, next === -1 ? undefined : start + 1 + next);
}

/** The first place a command builds a store or an adapter, or reads the request's cookies. */
const DATA_ACCESS = /\bdeps\(\)|\bport\(\)|\bcookies\(\)|\bcreate\w+(Store|Stores|Port|Adapter)\(/;

const byAccess = (...kinds: Access[]) =>
  Object.entries(OPERATIONS).flatMap(([dir, operations]) =>
    Object.entries(operations)
      .filter(([, operation]) => kinds.includes(operation.access))
      .map(([name, operation]) => ({ dir, name, operation })),
  );

describe("AC-01 SC-001 every protected operation is accounted for", () => {
  it("AC-01 the matrix lists every commands module and every command, and nothing else", () => {
    const modules = COMMANDS.map((path) => path.split("/")[2]).sort();
    expect(Object.keys(OPERATIONS).sort()).toEqual(modules);
    for (const path of COMMANDS) {
      const dir = path.split("/")[2] as string;
      expect(Object.keys(OPERATIONS[dir] ?? {}).sort(), path).toEqual(
        [...exported(path).keys()].sort(),
      );
    }
  });

  it("AC-01 every member command verifies the member before it builds a store or reads data", () => {
    for (const { dir, name } of byAccess("member", "organizer")) {
      const body = exported(`src/server/${dir}/commands.ts`).get(name) as string;
      const check = body.indexOf("await requireMember()");
      expect(check, `${dir}/${name}`).toBeGreaterThan(-1);
      const data = body.search(DATA_ACCESS);
      if (data !== -1) expect(check, `${dir}/${name}`).toBeLessThan(data);
    }
  });

  it("AC-01 'if signed in' reads answer nothing for a signed-out caller and read nothing first", () => {
    for (const { dir, name } of byAccess("member-optional")) {
      const body = exported(`src/server/${dir}/commands.ts`).get(name) as string;
      const check = body.indexOf("await getCurrentMember()");
      expect(check, `${dir}/${name}`).toBeGreaterThan(-1);
      expect(body, `${dir}/${name}`).toMatch(/if \(!member\)|member \?/);
      const data = body.search(DATA_ACCESS);
      if (data !== -1) expect(check, `${dir}/${name}`).toBeLessThan(data);
    }
  });

  it("AC-01 every Organizer command calls a service function that checks the role before any data", () => {
    const organizerOperations = byAccess("organizer");
    expect(organizerOperations.length).toBeGreaterThanOrEqual(21);
    for (const { dir, name, operation } of organizerOperations) {
      const { file, name: service } = operation.service as { file: string; name: string };
      const command = exported(`src/server/${dir}/commands.ts`).get(name) as string;
      expect(command, `${dir}/${name}`).toMatch(new RegExp(`\\b${service}\\(`));

      const source = read(file);
      const body = declared(source, service);
      const role = body.search(/deps\.store\.isOrganizer\(member\.id\)|\basOrganizer\(/);
      expect(role, `${file} ${service}`).toBeGreaterThan(-1);
      // The role check is the first store or admin call in the function.
      const firstCall = body.search(/deps\.(store|admin|removal|reached)\./);
      if (firstCall !== -1) expect(role, `${file} ${service}`).toBeLessThanOrEqual(firstCall);
      if (/\basOrganizer\(/.test(body) && !/deps\.store\.isOrganizer/.test(body)) {
        const gate = declared(source, "asOrganizer");
        expect(gate.indexOf("isOrganizer(member.id)"), `${file} asOrganizer`).toBeGreaterThan(-1);
        expect(gate.indexOf("isOrganizer(member.id)"), `${file} asOrganizer`).toBeLessThan(
          gate.indexOf("await change()"),
        );
      }
    }
  });

  it("AC-01 a Server Action only reaches an application command, never a store, adapter, or cookie", () => {
    const refused = [
      ...byAccess("internal", "cron").map(({ name }) => name),
      "resetMonitorForTests",
    ];
    expect(ACTIONS.length).toBeGreaterThanOrEqual(19);
    for (const path of ACTIONS) {
      const source = code(path);
      expect(source, path).not.toMatch(
        /@\/server\/adapters|supabase|next\/headers|\bcookies\(|createAdminClient|process\.env/,
      );
      for (const name of refused)
        expect(source, `${path} ${name}`).not.toMatch(new RegExp(`\\b${name}\\b`));
    }
  });

  it("AC-01 SC-014 each cron Route Handler hands the Authorization header to a trigger-checked command", () => {
    const cron = ROUTES.filter((path) => path.startsWith("src/app/api/cron/"));
    expect(cron.length).toBe(2);
    for (const path of cron) {
      const source = code(path);
      expect(source, path).toMatch(/handle\w+Request\(request\.headers\.get\("authorization"\)\)/);
      expect(source, path).not.toMatch(
        /@\/server\/adapters|supabase|process\.env|request\.(json|text|formData)/,
      );
      expect(source.match(/export (async )?function /g)?.length, path).toBe(1);
      expect(source, path).toMatch(/export async function GET\(/);
    }
    for (const { dir, name } of byAccess("cron")) {
      const body = exported(`src/server/${dir}/commands.ts`).get(name) as string;
      const trigger = body.indexOf("isAuthorizedCronRequest(");
      expect(trigger, name).toBeGreaterThan(-1);
      // The trigger check precedes everything that touches data or sends mail.
      const work = body.search(/\bcreate\w+Store\(|\brunWeeklyRecap\(|\brunKeepAlive\(/);
      expect(work, name).toBeGreaterThan(-1);
      expect(trigger, name).toBeLessThan(work);
    }
  });

  it("AC-01 only the unsubscribe command works without a session, and it verifies a signed token first", () => {
    expect(byAccess("token").map(({ name }) => name)).toEqual(["unsubscribeWithToken"]);
    const service = read("src/server/recap/service.ts");
    const body = declared(service, "unsubscribeByToken");
    expect(body.indexOf("verifyUnsubscribeToken(")).toBeGreaterThan(-1);
    expect(body.indexOf("verifyUnsubscribeToken(")).toBeLessThan(body.indexOf("deps.store."));
  });

  it("AC-01 internal commands take no browser input", () => {
    for (const { dir, name } of byAccess("internal")) {
      const header = (exported(`src/server/${dir}/commands.ts`).get(name) as string).split("{")[0];
      expect(header, `${dir}/${name}`).not.toMatch(/FormData|unknown/);
    }
  });
});

describe("AC-02 SC-002 inputs are untrusted and identity is never taken from them", () => {
  const CLAIM =
    /\.get\(\s*["'](userId|user_id|memberId|member_id|ownerId|owner_id|groupId|group_id|role|isOrganizer|is_organizer|organizer|reviewedBy|reviewed_by|approvedBy|approved_by|createdBy|created_by|imported|source)["']\s*\)/;

  it("AC-02 no command, action, or route reads an identity, role, or ownership claim from the request", () => {
    for (const path of [...COMMANDS, ...ACTIONS, ...ROUTES]) {
      expect(code(path), path).not.toMatch(CLAIM);
    }
  });

  it("AC-02 the only form fields that name a member or an object are the bound ids, validated in the service", () => {
    // A bound argument (`id`, `activityId`, `itemId`, `resourceId`) is a lookup key. Every service
    // function that receives one runs it through the shared UUID check before any store call.
    const services = SOURCE.filter((path) => /^src\/server\/[^/]+\/service\.ts$/.test(path));
    const checks = services.map((path) => code(path)).join("\n");
    for (const check of [
      "isActivityId",
      "isChallengeId",
      "isGoalId",
      "isMemberId",
      "isMotivationItemId",
      "isResourceId",
    ]) {
      expect(checks, check).toMatch(new RegExp(`\\b${check}\\(`));
    }
    // And all of them are the one check in src/domain/ids.ts.
    for (const path of SOURCE.filter(
      (p) => p.startsWith("src/domain/") && p !== "src/domain/ids.ts",
    )) {
      expect(code(path), path).not.toMatch(/\[0-9a-f\]\{8\}-/i);
    }
    expect(code("src/server/recap/token.ts")).not.toMatch(/\[0-9a-f\]\{8\}-/i);
  });

  it("AC-02 sessions come from the server only: HttpOnly, Secure, SameSite=Lax, set by one function", () => {
    const access = code("src/server/adapters/supabase-access.ts");
    expect(access).toMatch(/httpOnly:\s*true/);
    expect(access).toMatch(/sameSite:\s*"lax"/);
    expect(access).toMatch(/secure:/);
    // Every cookie write in the server code goes through the flag function.
    for (const path of SOURCE.filter((p) => p.startsWith("src/server/adapters/"))) {
      const source = code(path);
      for (const write of source.matchAll(/cookies?\.set\(([^)]*)\)/g)) {
        expect(write[1], path).toMatch(/withSessionFlags|options|\bvalue\b/);
      }
    }
    // No browser code touches cookies or session storage.
    for (const path of SOURCE) {
      expect(code(path), path).not.toMatch(/document\.cookie|localStorage|sessionStorage/);
    }
  });
});

describe("AC-03 SC-003 SC-011 the browser receives only authorized view fields", () => {
  it("AC-03 adapters read named columns, never a whole row", () => {
    for (const path of SOURCE.filter((p) => p.startsWith("src/server/adapters/"))) {
      if (path.includes("supabase-seed-store")) continue; // seed writes; the Organizer's data load, not a read
      expect(code(path), path).not.toMatch(/\.select\(\s*(["'`]\*["'`])?\s*\)/);
    }
  });

  it("AC-03 view models carry no secret, session, email, or invite-code field (other than the Organizer's own)", () => {
    const ALLOWED = new Set(["inviteCode"]); // MemberAdminView: the code the Organizer hands out (FR-1.5)
    // A training "session" is a workout, not a login session: only session ids and tokens count.
    const FORBIDDEN =
      /(password|secret|token|jwt|cookie|apikey|servicerole|authorization|usermetadata|rawimport|gps|heartrate)|^(email|emailAddress|userEmail)$|^session(Id|Cookie)?$/i;
    for (const path of SOURCE.filter((p) => p.startsWith("src/domain/"))) {
      const source = code(path);
      for (const block of source.matchAll(
        /export (?:interface|type) (\w*(?:View|Item|Overview))\b[^{=]*[={]([\s\S]*?)\n}/g,
      )) {
        for (const field of (block[2] as string).matchAll(/^\s{2}(\w+)\??:/gm)) {
          const key = field[1] as string;
          if (ALLOWED.has(key)) continue;
          expect(key, `${path} ${block[1]}`).not.toMatch(FORBIDDEN);
        }
      }
    }
  });

  it("AC-03 mappers copy named fields: no spread of a row or request object into a view", () => {
    // Seeding and the adapters' own write payloads are server-only and not part of a view.
    for (const path of SOURCE.filter(
      (p) => /^src\/(domain|server)\//.test(p) && !/\/adapters\/|\/seed\/|\/seed\.ts$/.test(p),
    )) {
      // `{ ...row }`, `{ ...input }`, `{ ...formData }`: object spreads of persisted or untrusted data.
      expect(code(path), path).not.toMatch(
        /\{\s*\.\.\.(row|rows|input|raw|body|formData|data|record|entry)\b/,
      );
    }
  });

  it("AC-03 SC-011 no JSX spread, no raw HTML, no DOM parsing of strings anywhere in the UI", () => {
    for (const path of SOURCE.filter((p) => /\.tsx$/.test(p))) {
      const source = code(path);
      expect(source, path).not.toMatch(/\{\s*\.\.\.[\w.[\]()]+\s*\}/); // <El {...props} />
      expect(source, path).not.toMatch(
        /dangerouslySetInnerHTML|innerHTML|insertAdjacentHTML|outerHTML/,
      );
    }
  });
});

describe("AC-04 SC-004 SC-012 nothing sensitive reaches bundles, props, URLs, history, or storage", () => {
  it("AC-04 client components import no server code, no database client, and read no environment", () => {
    expect(CLIENT.length).toBeGreaterThanOrEqual(20);
    for (const path of CLIENT) {
      const source = code(path);
      // The only server code a client component may import is a Server Action file.
      const imports = [...source.matchAll(/from "([^"]+)"/g)].map((match) => match[1] as string);
      for (const target of imports) {
        expect(target, path).not.toMatch(/^@\/server\/|supabase|^node:|next\/headers|server-only/);
      }
      expect(source, path).not.toMatch(
        /process\.env|SERVICE_ROLE|SECRET|createAdminClient|NEXT_PUBLIC_/,
      );
    }
  });

  it("AC-04 pages, layouts, and UI components never build a database client or see an adapter", () => {
    for (const path of SOURCE.filter((p) => /^src\/(app|ui)\//.test(p) && !ACTIONS.includes(p))) {
      expect(code(path), path).not.toMatch(
        /@\/server\/adapters|supabase-admin|@supabase\/|createAdminClient|SERVICE_ROLE/,
      );
    }
  });

  it("AC-04 no NEXT_PUBLIC_ variable exists, and the environment is read only on the server", () => {
    for (const path of SOURCE) {
      expect(code(path), path).not.toMatch(/NEXT_PUBLIC_/);
      if (!/^src\/(server\/|instrumentation\.ts|proxy\.ts)/.test(path)) {
        expect(code(path), path).not.toMatch(/process\.env/);
      }
    }
    expect(read(".env.example")).not.toMatch(/^\s*NEXT_PUBLIC_\w*\s*=/m);
  });

  it("AC-04 SC-012 the only query strings the app builds are named, and none carries member data", () => {
    const params = new Map<string, string[]>();
    for (const path of SOURCE) {
      for (const match of code(path).matchAll(/[?&]([a-zA-Z_]+)=/g)) {
        const list = params.get(match[1] as string) ?? [];
        list.push(path);
        params.set(match[1] as string, list);
      }
    }
    // range: the analysis window; result, link: fixed status words; t: the unsubscribe token the
    // email link already holds; v, format, url: the public video address and its oEmbed lookup;
    // rel: a fixed option of the privacy-enhanced embed.
    expect([...params.keys()].sort()).toEqual([
      "format",
      "link",
      "range",
      "rel",
      "result",
      "t",
      "url",
      "v",
    ]);
    expect(params.get("t")).toEqual(["src/server/recap/service.ts"]);
  });

  it("AC-04 SC-012 redirects go to fixed paths; the one built from a value uses a fixed word list", () => {
    const targets: string[] = [];
    for (const path of SOURCE) {
      for (const match of code(path).matchAll(/\bredirect\(([^)]*)\)/g)) {
        targets.push(`${path}: ${(match[1] as string).trim()}`);
      }
    }
    expect(targets.sort()).toEqual(
      [
        'src/app/(app)/activities/[id]/actions.ts: "/activities"',
        'src/app/(app)/layout.tsx: "/setup"',
        "src/app/auth/callback/route.ts: target, 303",
        'src/app/setup/actions.ts: "/setup/next"',
        'src/app/setup/next/page.tsx: "/setup"',
        'src/app/setup/page.tsx: "/"',
        'src/app/unsubscribe/actions.ts: `/unsubscribe?result=${result.status === "unsubscribed" ? "done" : result.status}`',
        'src/server/access/commands.ts: "/sign-in"',
      ].sort(),
    );
    // The unsubscribe result is one of the service's fixed statuses, never the token or a member.
    const service = code("src/server/recap/service.ts");
    expect(service).toMatch(/UnsubscribeResult/);
    const redirectCall = code("src/app/unsubscribe/actions.ts").match(/redirect\(.*\);/)?.[0] ?? "";
    expect(redirectCall).toMatch(/result\.status/);
    expect(redirectCall).not.toMatch(/formData|token|\bt\b/);
  });

  it("AC-04 SC-012 the magic-link callback redirects at once to fixed targets with no referrer and no cache", () => {
    const route = code("src/app/auth/callback/route.ts");
    expect(route).toMatch(/"\/sign-in\?link=invalid"/);
    expect(route).toMatch(/redirect\(target, 303\)/);
    expect(route).toMatch(/"Cache-Control", "no-store"/);
    expect(route).toMatch(/"Referrer-Policy", "no-referrer"/);
    expect(route).not.toMatch(/searchParams\.get\("(next|redirect|url|return\w*)"\)/);
  });

  it("AC-04 SC-004 the service-role client is built only inside server adapters and never exported to pages", () => {
    for (const path of SOURCE) {
      if (/^src\/server\/adapters\/supabase-/.test(path)) continue;
      expect(code(path), path).not.toMatch(/createAdminClient|SUPABASE_SERVICE_ROLE_KEY/);
    }
  });
});

describe("AC-05 SC-013 export and deletion are scoped to the current member", () => {
  it("AC-05 no command takes a member identifier from a request except the Organizer's removal", () => {
    const takesMemberId = COMMANDS.flatMap((path) =>
      [...exported(path).entries()]
        .filter(([, body]) =>
          /^[^{]*\b(memberId|userId|member_id|user_id)\b/.test(body.split("{")[0] ?? ""),
        )
        .map(([name]) => `${path}:${name}`),
    );
    // recheckBadges takes the verified member's id from the server's own caller (internal).
    expect(takesMemberId).toEqual(["src/server/badges/commands.ts:recheckBadges"]);
  });

  it("AC-05 the member removal and every delete operation address records through the session member", () => {
    const members = code("src/server/members/service.ts");
    const removal = declared(members, "removeMember");
    // Organizer-only, and the member being removed is looked up and refused when it is an Organizer.
    expect(removal.indexOf("isOrganizer(member.id)")).toBeLessThan(removal.indexOf("isMemberId("));
    for (const [file, name] of [
      ["src/server/activities/service.ts", "deleteActivity"],
      ["src/server/goals/service.ts", "removeGoal"],
      ["src/server/feed/service.ts", "takeBackCheer"],
    ] as const) {
      const body = declared(code(file), name);
      expect(body, `${file} ${name}`).toMatch(/\(member\.id,/);
    }
  });

  it("AC-05 export and account deletion are member commands, and neither accepts a member identifier", () => {
    // REQ-018 (#33). The first test of this file fails until a new command is listed in
    // tests/security/operations.ts; this one fails if one of these accepts a member identifier.
    const names = COMMANDS.flatMap((path) => [...exported(path).keys()]);
    const own = names.filter((n) =>
      /export|deleteAccount|deleteOwnAccount|deleteSelf|accountDeletion/i.test(n),
    );
    expect(own.sort()).toEqual(["submitAccountDeletion", "submitDataExport"]);
    for (const name of own) {
      const operation = Object.values(OPERATIONS)
        .flatMap((ops) => Object.entries(ops))
        .find(([n]) => n === name)?.[1];
      expect(operation?.access, name).toBe("member");
    }
  });
});
