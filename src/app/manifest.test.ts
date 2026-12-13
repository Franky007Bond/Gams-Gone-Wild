import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import manifest from "./manifest";

const root = process.cwd();

function pngSize(path: string) {
  const bytes = readFileSync(path);
  // PNG signature, then the IHDR chunk: width and height are big-endian at bytes 16 and 20.
  expect(bytes.subarray(1, 4).toString("ascii")).toBe("PNG");
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

describe("web app manifest", () => {
  const m = manifest();

  it("AC-03 describes an installable standalone app", () => {
    expect(m.name).toBe("Gams Gone Wild");
    expect(m.start_url).toBe("/");
    expect(m.display).toBe("standalone");
    expect(m.theme_color).toBe("#0b3c49");
    expect(m.background_color).toBe("#fff8f2");
  });

  it("AC-03 icons exist at their declared sizes, including a maskable one", () => {
    const icons = m.icons ?? [];
    for (const icon of icons.filter((i) => i.type === "image/png")) {
      const [w, h] = (icon.sizes ?? "").split("x").map(Number);
      expect(pngSize(join(root, "public", icon.src))).toEqual({ width: w, height: h });
    }
    expect(icons.some((i) => i.sizes === "192x192")).toBe(true);
    expect(icons.some((i) => i.sizes === "512x512" && i.purpose === "any")).toBe(true);
    expect(icons.some((i) => i.purpose === "maskable")).toBe(true);
    expect(pngSize(join(root, "public/icons/apple-touch-icon.png"))).toEqual({
      width: 180,
      height: 180,
    });
  });

  it("AC-03 declares no push or offline members", () => {
    const keys = Object.keys(m);
    for (const forbidden of ["gcm_sender_id", "serviceworker", "related_applications"]) {
      expect(keys).not.toContain(forbidden);
    }
  });
});

describe("no offline or push subsystem (NFR-4.10)", () => {
  function files(dir: string): string[] {
    return readdirSync(join(root, dir), { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => relative(root, join(e.parentPath, e.name)).replaceAll("\\", "/"));
  }

  it("AC-03 ships no service worker file", () => {
    const names = [...files("public"), ...files("src")].map((f) => f.split("/").pop()!);
    expect(names.filter((n) => /^(sw|service-?worker|workbox.*)\.(js|ts)$/i.test(n))).toEqual([]);
  });

  it("AC-03 application code never registers a worker, subscribes to push, or asks for notifications", () => {
    const offenders = files("src")
      .filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f))
      .filter((f) =>
        /serviceWorker|PushManager|pushManager|Notification\.requestPermission|CacheStorage|caches\.open/.test(
          readFileSync(join(root, f), "utf8"),
        ),
      );
    expect(offenders).toEqual([]);
  });
});
