import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseActivityInput } from "@/domain/activity";
import { isApprovedEmbedUrl, parseYouTubeVideoId } from "@/domain/motivation";
import { parseResourceUrl } from "@/domain/resources";
import { parseSeedFile } from "@/domain/seed";
import { escapeHtml } from "@/server/recap/render";

// REQ-025 (SC-005, SC-008, SC-009, SC-010, SC-016, SC-020): import, external-URL, content-rendering,
// runtime-content, and supply-chain hardening checked across the whole repository, so a feature
// added later is held to the same rules without anyone extending a list. The per-feature tests
// (reader, resources, motivation, seed) check one feature each. Test names start with the
// acceptance criterion they verify (AC-01 ... AC-05).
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

// ---------------------------------------------------------------------------------------------
// AC-01 hostile import fixture
// ---------------------------------------------------------------------------------------------

describe("AC-01 SC-005 the import boundary holds around the reader", () => {
  it("AC-01 a submission carrying GPS tracks, heart rate, and raw file text becomes the eight draft fields only", () => {
    const parsed = parseActivityInput(
      {
        date: "2027-01-05",
        type: "hiking_walking",
        durationMinutes: "90",
        distanceKm: "8.5",
        elevationGainM: "600",
        effort: "6",
        notes: "steady",
        gpsTrack: [[46.5, 11.8]],
        trackpoints: "<trkpt lat='46.5' lon='11.8'/>",
        heartRate: [140, 150],
        heart_rate: 150,
        raw: "<gpx><script>alert(1)</script></gpx>",
        rawFile: "<!DOCTYPE x [<!ENTITY a 'b'>]>",
      },
      "2027-01-10",
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(Object.keys(parsed.value).sort()).toEqual(
      [
        "date",
        "distanceKm",
        "durationMinutes",
        "effort",
        "elevationGainM",
        "notes",
        "onlyTotals",
        "type",
      ].sort(),
    );
    expect(JSON.stringify(parsed.value)).not.toMatch(/gps|trkpt|heart|script|ENTITY/i);
  });

  it("AC-01 only the import screen imports the reader; no server, domain, or adapter code can see file contents", () => {
    for (const path of SOURCE) {
      if (path.startsWith("src/import/") || path.startsWith("src/ui/import/")) continue;
      expect(code(path), path).not.toMatch(/from "(@\/import\/|\.\.?\/import\/)/);
    }
    const flow = code("src/ui/import/ImportFlow.tsx");
    expect(flow).toMatch(/@\/import\/reader/);
  });

  it("AC-01 the reader and the import screen reach no telemetry, monitoring, e-mail, or storage module", () => {
    for (const path of SOURCE.filter(
      (p) => p.startsWith("src/import/") || p.startsWith("src/ui/import/"),
    )) {
      const imports = [...code(path).matchAll(/from "([^"]+)"/g)].map((m) => m[1] as string);
      for (const target of imports) {
        expect(target, path).not.toMatch(
          /sentry|resend|monitoring|analytics\/(service|commands|events)|adapters\/|supabase|node:/,
        );
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------
// AC-02 external URLs
// ---------------------------------------------------------------------------------------------

const HOSTILE_ADDRESSES = [
  "javascript:alert(1)",
  "JaVaScRiPt:alert(1)",
  "java\tscript:alert(1)",
  "data:text/html,<script>alert(1)</script>",
  "vbscript:msgbox(1)",
  "file:///etc/passwd",
  "ftp://example.org/file",
  "blob:https://example.org/uuid",
  "http://example.org/",
  "//example.org/",
  "/relative/path",
  "example.org",
  "https://",
  "https://user@example.org/",
  "https://user:pass@example.org/",
  "https://example.org@evil.example.net/",
  "https://example.org:8443/",
  "https://example.org.:443/",
  "https://example.org./",
  "https://localhost/",
  "https://app.localhost/",
  "https://printer.local/",
  "https://router.lan/",
  "https://intranet/",
  "https://db.internal/",
  "https://127.0.0.1/",
  "https://2130706433/",
  "https://0x7f.0.0.1/",
  "https://0177.0.0.1/",
  "https://10.0.0.1/",
  "https://192.168.1.1/",
  "https://169.254.169.254/latest/meta-data/",
  "https://[::1]/",
  "https://[::ffff:127.0.0.1]/",
  "https://example.org/\nSet-Cookie: x=1",
  "https://example.org/ with space",
  `https://example.org/${"a".repeat(400)}`,
  "https://exa mple.org/",
  "https://example.org/\u0000",
  "",
  "   ",
];

describe("AC-02 SC-009 a member or stored address is accepted only for an approved destination", () => {
  it("AC-02 every hostile address is refused by the resource link check", () => {
    for (const address of HOSTILE_ADDRESSES) {
      expect(parseResourceUrl(address), JSON.stringify(address)).toBeNull();
    }
  });

  it("AC-02 anything that is not text is refused by the resource link check", () => {
    for (const value of [null, undefined, 42, {}, [], ["https://example.org/"], { href: "x" }]) {
      expect(parseResourceUrl(value)).toBeNull();
    }
  });

  it("AC-02 a plain https address on a public host is kept, without its fragment", () => {
    expect(parseResourceUrl("https://www.example.org/guide?id=1#top")).toBe(
      "https://www.example.org/guide?id=1",
    );
  });

  const ID = "dQw4w9WgXcQ";
  const HOSTILE_VIDEOS = [
    `javascript:alert(1)//youtube.com/watch?v=${ID}`,
    `http://www.youtube.com/watch?v=${ID}`,
    `https://youtube.com.evil.example.net/watch?v=${ID}`,
    `https://evil.example.net/watch?v=${ID}`,
    `https://evil.example.net/?u=https://www.youtube.com/watch?v=${ID}`,
    `https://www.youtube.com@evil.example.net/watch?v=${ID}`,
    `https://user@www.youtube.com/watch?v=${ID}`,
    `https://www.youtube.com:8443/watch?v=${ID}`,
    `https://www.youtube-nocookie.com/embed/${ID}`,
    `https://www.youtube.com/watch?v=${ID}x`,
    `https://www.youtube.com/watch?v=${ID.slice(0, 10)}`,
    `https://www.youtube.com/watch?v="><script>alert(1)</script>`,
    `https://www.youtube.com/redirect?q=https://evil.example.net&v=${ID}`,
    `https://youtu.be/${ID}/../../x`,
    `https://youtu.be/${ID}x`,
    "https://www.youtube.com/watch",
    "",
    "not a link",
  ];

  it("AC-02 every hostile video link yields no video id", () => {
    for (const address of HOSTILE_VIDEOS) {
      expect(parseYouTubeVideoId(address), JSON.stringify(address)).toBeNull();
    }
    for (const value of [null, undefined, 7, {}, [`https://youtu.be/${ID}`]]) {
      expect(parseYouTubeVideoId(value)).toBeNull();
    }
  });

  it("AC-02 only an address the adapter could have produced may be embedded", () => {
    const ok = `https://www.youtube-nocookie.com/embed/${ID}?autoplay=1&rel=0`;
    expect(isApprovedEmbedUrl(ok)).toBe(true);
    for (const address of [
      `https://www.youtube.com/embed/${ID}?autoplay=1&rel=0`,
      `https://www.youtube-nocookie.com.evil.example.net/embed/${ID}?autoplay=1&rel=0`,
      `https://www.youtube-nocookie.com/embed/${ID}`,
      `https://www.youtube-nocookie.com/embed/${ID}?autoplay=1&rel=0&x=1`,
      `https://www.youtube-nocookie.com/embed/${ID}/../x?autoplay=1&rel=0`,
      `https://www.youtube-nocookie.com/embed/${ID}x?autoplay=1&rel=0`,
      `http://www.youtube-nocookie.com/embed/${ID}?autoplay=1&rel=0`,
      `${ok}#frag`,
      `${ok}?a=1`,
      `javascript:alert(1)`,
      "",
    ]) {
      expect(isApprovedEmbedUrl(address), address).toBe(false);
    }
    for (const value of [null, undefined, 3, {}]) expect(isApprovedEmbedUrl(value)).toBe(false);
  });

  it("AC-02 the only server-side requests go to the two named adapters, with fixed targets", () => {
    // A new outbound call has to be added here on purpose, in the same change that adds it.
    const allowed = new Set(["src/server/adapters/sentry.ts", "src/server/adapters/youtube.ts"]);
    const found = SOURCE.filter((path) =>
      /\bfetch\b|XMLHttpRequest|sendBeacon|WebSocket/.test(code(path)),
    );
    expect(found.filter((path) => !allowed.has(path))).toEqual([]);

    // YouTube: the host and path are constants; only a validated 11-character id is added.
    const youtube = code("src/server/adapters/youtube.ts");
    expect(youtube).toMatch(/OEMBED_ENDPOINT = "https:\/\/www\.youtube\.com\/oembed"/);
    expect(youtube).toMatch(/isYouTubeVideoId\(videoId\)\) return false/);
    expect(youtube).toMatch(/redirect: "error"/);
  });

  it("AC-02 no redirect, navigation, or new window takes its target from the request", () => {
    for (const path of SOURCE) {
      const source = code(path);
      // Every redirect() goes to a fixed site path written as a literal.
      for (const match of source.matchAll(/(?<![.\w])redirect\(\s*([^)]*)\)/g)) {
        expect(match[1], `${path}: redirect(${match[1]})`).toMatch(/^["'`]\//);
      }
      for (const match of source.matchAll(/NextResponse\.redirect\(\s*(\w+)/g)) {
        // The callback builds its target from literals only (no `next` parameter).
        expect(path, `${path}: ${match[0]}`).toBe("src/app/auth/callback/route.ts");
      }
      expect(source, path).not.toMatch(
        /window\.open|window\.location|location\.(href|assign|replace)\s*[=(]|document\.location/,
      );
    }
    const callback = code("src/app/auth/callback/route.ts");
    expect(callback).toMatch(
      /new URL\(signedIn \? "\/" : "\/sign-in\?link=invalid", request\.url\)/,
    );
  });

  it("AC-02 every link that opens another site keeps the opener and the referrer to itself", () => {
    const withBlank = SOURCE.filter((path) => /target="_blank"/.test(code(path)));
    expect(withBlank.length).toBeGreaterThanOrEqual(3);
    for (const path of withBlank) {
      for (const tag of code(path).matchAll(/<a\b[^>]*target="_blank"[^>]*>/g)) {
        expect(tag[0], path).toMatch(/rel="noopener noreferrer"/);
      }
    }
  });

  it("AC-02 the one place a frame is created refuses any address but the approved embed", () => {
    const frames = SOURCE.filter((path) => /<(iframe|object|embed|script)[\s>/]/i.test(code(path)));
    expect(frames).toEqual(["src/ui/motivation/VideoPlayer.tsx"]);
    const player = code(frames[0] as string);
    expect(player).toMatch(/isApprovedEmbedUrl\(/);
    expect(player.match(/<iframe\b/g)).toHaveLength(1);
    expect(player).not.toMatch(/<(object|embed|script)[\s>/]/i);
  });
});

// ---------------------------------------------------------------------------------------------
// AC-03 untrusted text stays text
// ---------------------------------------------------------------------------------------------

const MARKUP = [
  "<script>alert(1)</script>",
  '"><img src=x onerror=alert(1)>',
  '<a href="javascript:alert(1)">x</a>',
  "' onmouseover='alert(1)",
  "</td><td>",
  "&lt;already&gt; & <b>bold</b>",
];

describe("AC-03 SC-010 untrusted text renders as text; no raw-HTML path exists", () => {
  it("AC-03 no source file inserts markup or parses a string as DOM markup (the import reader is the one parser)", () => {
    for (const path of SOURCE) {
      const source = code(path);
      expect(source, path).not.toMatch(
        /dangerouslySetInnerHTML|innerHTML|outerHTML|insertAdjacentHTML|document\.write|createContextualFragment|srcDoc|\beval\(|new Function\(/,
      );
      if (path !== "src/import/reader.ts") {
        expect(source, path).not.toMatch(/DOMParser|\.parseFromString\(/);
      }
    }
  });

  it("AC-03 the one place that writes HTML, the recap e-mail, escapes every value it prints", () => {
    for (const value of MARKUP) {
      const escaped = escapeHtml(value);
      expect(escaped, value).not.toMatch(/[<>"']/);
      expect(escaped, value).not.toMatch(/&(?!amp;|lt;|gt;|quot;|#39;)/);
    }
    const renderer = code("src/server/recap/render.ts");
    // Every interpolation into the HTML string goes through escapeHtml.
    const htmlPart = renderer.slice(renderer.indexOf("const rows"));
    for (const hole of htmlPart.matchAll(/\$\{([^}]+)\}/g)) {
      expect(hole[1], hole[0]).toMatch(/^escapeHtml\(|^rows$/);
    }
  });

  it("AC-03 the files that ship as content hold plain text only: no markup, scripts, or links", () => {
    const files = readdirSync(join(ROOT, "content/seed")).filter((name) => name.endsWith(".json"));
    expect(files.length).toBeGreaterThanOrEqual(3);
    for (const name of files) {
      const strings: string[] = [];
      const collect = (value: unknown) => {
        if (typeof value === "string") strings.push(value);
        else if (Array.isArray(value)) value.forEach(collect);
        else if (value && typeof value === "object") Object.values(value).forEach(collect);
      };
      collect(JSON.parse(read(`content/seed/${name}`)));
      for (const text of strings) {
        expect(text, `${name}: ${text}`).not.toMatch(/<\/?[a-z!]|javascript:|data:text|on\w+\s*=/i);
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------
// AC-04 pending content and seeding
// ---------------------------------------------------------------------------------------------

/** The text of one adapter method, from its `async name(` line to the next method or the end. */
function method(path: string, name: string): string {
  const source = code(path);
  const start = source.search(new RegExp(`async ${name}\\(`));
  expect(start, `${path} ${name}`).toBeGreaterThan(-1);
  const rest = source.slice(start + 1);
  const next = rest.search(/\n {4}async \w+\(|\n {2}\};/);
  return source.slice(start, next === -1 ? undefined : start + 1 + next);
}

describe("AC-04 SC-016 pending content stays out of live reads; seeding never overwrites or bypasses checks", () => {
  it("AC-04 every member-facing read of suggested content asks for approved rows only", () => {
    // A member can read their own pending rows through the row-level policy, so the read itself
    // has to ask for approved ones; the policy alone is not the live-content rule.
    for (const [path, names] of [
      [
        "src/server/adapters/supabase-motivation.ts",
        ["listApproved", "getApproved", "listFavorites"],
      ],
      ["src/server/adapters/supabase-resources.ts", ["listApproved", "getApproved"]],
    ] as const) {
      for (const name of names) {
        expect(method(path, name), `${path} ${name}`).toMatch(/\.eq\("status", "approved"\)/);
      }
    }
  });

  it("AC-04 the live Astro line reads ask for active lines only", () => {
    expect(method("src/server/adapters/supabase-astro.ts", "listLive")).toMatch(
      /\.eq\("active", true\)/,
    );
    expect(method("src/server/adapters/supabase-motivation.ts", "listAstroLines")).toMatch(
      /\.eq\("active", true\)/,
    );
    expect(method("src/server/adapters/supabase-recap.ts", "listAstroLines")).toMatch(
      /\.eq\("active", true\)/,
    );
  });

  it("AC-04 a member's suggestion is written as pending with no way to choose otherwise", () => {
    for (const path of [
      "src/server/adapters/supabase-motivation.ts",
      "src/server/adapters/supabase-resources.ts",
    ]) {
      expect(method(path, "createSuggestion"), path).toMatch(/status: "pending"/);
    }
  });

  it("AC-04 seeding runs only from its script: no app route, screen, or build step calls it", () => {
    for (const path of SOURCE) {
      if (path.startsWith("src/server/seed/") || path.startsWith("src/domain/seed")) continue;
      expect(code(path), path).not.toMatch(/server\/seed|domain\/seed|runSeed|loadSeedFiles/);
    }
    const scripts = (JSON.parse(read("package.json")) as { scripts: Record<string, string> })
      .scripts;
    for (const [name, command] of Object.entries(scripts)) {
      if (name !== "seed") expect(command, name).not.toMatch(/seed/);
    }
    expect(read("vercel.json")).not.toMatch(/seed/);
  });

  it("AC-04 a seed row is held to the rules for the same content, so it cannot go live with an unsafe value", () => {
    const file = (table: string, row: Record<string, unknown>) => ({
      version: 1,
      table,
      rows: [{ [table === "badge_catalogue" ? "key" : "seed_key"]: "k", ...row }],
    });
    for (const url of ["javascript:alert(1)", "http://example.org/", "https://127.0.0.1/", ""]) {
      expect(() => parseSeedFile(file("resources", { url }))).toThrow(/invalid "url"/);
    }
    expect(() => parseSeedFile(file("resources", { category: "memes" }))).toThrow(/"category"/);
    for (const video_url of ["https://evil.example.net/watch?v=dQw4w9WgXcQ", "javascript:1"]) {
      expect(() =>
        parseSeedFile(file("motivation_items", { kind: "video", body: "x", video_url })),
      ).toThrow(/"video_url"/);
    }
    expect(() => parseSeedFile(file("motivation_items", { kind: "video", body: "x" }))).toThrow(
      /"video_url"/,
    );
    expect(() =>
      parseSeedFile(
        file("motivation_items", {
          kind: "quote",
          body: "x",
          video_url: "https://youtu.be/dQw4w9WgXcQ",
        }),
      ),
    ).toThrow(/"video_url"/);
    expect(() => parseSeedFile(file("astro_lines", { situation: "nowhere" }))).toThrow(
      /"situation"/,
    );
    expect(() => parseSeedFile(file("astro_lines", { body: "x".repeat(500) }))).toThrow(/"body"/);
    expect(() =>
      parseSeedFile(file("badge_catalogue", { criterion: "sessions_total", threshold: 1e9 })),
    ).toThrow(/"threshold"/);
    expect(() =>
      parseSeedFile(file("badge_catalogue", { criterion: "sessions_total", threshold: -1 })),
    ).toThrow(/"threshold"/);
    expect(() =>
      parseSeedFile(file("badge_catalogue", { criterion: "sessions_total", threshold: "NaN" })),
    ).toThrow(/"threshold"/);
    expect(() =>
      parseSeedFile(file("badge_catalogue", { criterion: "eval(1)", threshold: 1 })),
    ).toThrow(/"criterion"/);
  });

  it("AC-04 every shipped seed file passes the contract, and its addresses are already in checked form", () => {
    for (const name of readdirSync(join(ROOT, "content/seed")).filter((n) => n.endsWith(".json"))) {
      const raw = JSON.parse(read(`content/seed/${name}`)) as {
        rows: Array<Record<string, unknown>>;
      };
      const parsed = parseSeedFile(raw, name);
      expect(parsed.rows.length, name).toBe(raw.rows.length);
      // Checking changes nothing in a file that was written correctly.
      expect(parsed.rows, name).toEqual(raw.rows);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// AC-05 supply chain
// ---------------------------------------------------------------------------------------------

interface Manifest {
  scripts: Record<string, string>;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
  pnpm?: unknown;
}

describe("AC-05 SC-020 the lockfile and the audit and secret gates stop unreviewed supply-chain changes", () => {
  const manifest = JSON.parse(read("package.json")) as Manifest;
  const lock = read("pnpm-lock.yaml");
  const workflow = read(".github/workflows/ci.yml");

  it("AC-05 every dependency is pinned by the lockfile at the range package.json states", () => {
    expect(lock).toMatch(/^lockfileVersion: '9\.0'/m);
    const importer = lock.slice(lock.indexOf("importers:"), lock.indexOf("\npackages:"));
    const all = { ...manifest.dependencies, ...manifest.devDependencies };
    expect(Object.keys(all).length).toBeGreaterThan(15);
    for (const [name, range] of Object.entries(all)) {
      const quoted = name.startsWith("@") ? `'${name}'` : name;
      const at = importer.indexOf(`      ${quoted}:\n        specifier: ${range}\n`);
      expect(at, `${name}@${range} is not in pnpm-lock.yaml; run pnpm install`).toBeGreaterThan(-1);
    }
  });

  it("AC-05 no dependency comes from a git address, tarball, local path, or an unbounded range", () => {
    for (const [name, range] of Object.entries({
      ...manifest.dependencies,
      ...manifest.devDependencies,
    })) {
      expect(range, name).not.toMatch(
        /^(git|github|http|https|file|link|workspace|npm):|[/]|^\*$|^latest$|^x$|^$/i,
      );
      expect(range, name).toMatch(/^[~^]?\d+(\.\d+){0,2}(-[\w.]+)?$|^~?\d+\.\d+\.\d+$/);
    }
    // Everything in the lockfile is a registry package: no tarball or git resolution.
    expect(lock).not.toMatch(/tarball:|git\+|codeload\.github\.com|resolution: \{[^}]*repo:/);
  });

  it("AC-05 only the named package may run install scripts, and the project runs none of its own", () => {
    const allowed = read("pnpm-workspace.yaml").match(/allowBuilds:\n((?: {2}\S.*\n?)+)/);
    expect(
      allowed?.[1]
        ?.trim()
        .split("\n")
        .map((line) => line.trim()),
    ).toEqual(["supabase: true"]);
    for (const name of ["preinstall", "install", "postinstall", "prepare", "prepublish"]) {
      expect(manifest.scripts[name], name).toBeUndefined();
    }
  });

  it("AC-05 every CI install uses the frozen lockfile", () => {
    const installs = [...workflow.matchAll(/run: pnpm install[^\n]*/g)].map((m) => m[0]);
    expect(installs.length).toBeGreaterThanOrEqual(6);
    for (const line of installs) expect(line).toMatch(/--frozen-lockfile/);
  });

  it("AC-05 CI runs the audit at high severity and the secret scan, and neither can be skipped or ignored", () => {
    expect(workflow).toMatch(/run: pnpm audit --audit-level=high\s*$/m);
    expect(workflow).toMatch(/uses: gitleaks\/gitleaks-action@/);
    // The scan reads the whole history, so a secret committed and removed later is still found.
    expect(workflow).toMatch(/secret-scan:[\s\S]*?fetch-depth: 0/);
    expect(workflow).not.toMatch(/continue-on-error|\|\| true|if: false|pull_request_target/);
    expect(workflow).toMatch(/^on:\n\s+pull_request:/m);
    expect(workflow).toMatch(/^permissions:\n\s+contents: read/m);
    // No allow-list that would hide a finding from the scanner.
    for (const name of [".gitleaks.toml", ".gitleaksignore", "gitleaks.toml"]) {
      expect(() => readFileSync(join(ROOT, name), "utf8"), name).toThrow();
    }
  });

  it("AC-05 CI uses only the actions it has reviewed, so a new third-party action is a deliberate change", () => {
    const used = new Set([...workflow.matchAll(/uses: ([^@\s]+)@/g)].map((m) => m[1]));
    expect([...used].sort()).toEqual([
      "actions/checkout",
      "actions/setup-node",
      "gitleaks/gitleaks-action",
      "pnpm/action-setup",
    ]);
  });

  it("AC-05 every change needs the project owner as code owner", () => {
    const owners = read(".github/CODEOWNERS")
      .split("\n")
      .filter((line) => line.trim() !== "" && !line.startsWith("#"));
    expect(owners).toEqual(["* @Franky007Bond"]);
  });
});
