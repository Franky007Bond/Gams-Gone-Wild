import { afterEach, describe, expect, it, vi } from "vitest";
import { isApprovedEmbedUrl } from "@/domain/motivation";
import {
  AVAILABILITY_TIMEOUT_MS,
  EMBED_ORIGIN,
  createVideoAdapter,
  embedUrl,
  isVideoAvailable,
  type FetchLike,
} from "./youtube";

const VIDEO = "dQw4w9WgXcQ";

afterEach(() => {
  vi.useRealTimers();
});

describe("AC-04 the embed address is privacy-enhanced", () => {
  it("uses youtube-nocookie.com for a valid id only", () => {
    expect(embedUrl(VIDEO)).toBe(`${EMBED_ORIGIN}/embed/${VIDEO}?autoplay=1&rel=0`);
    expect(embedUrl(VIDEO).startsWith("https://www.youtube-nocookie.com/embed/")).toBe(true);
    expect(() => embedUrl("../evil")).toThrow();
    expect(() => embedUrl("")).toThrow();
  });

  it("recognises only addresses the adapter could have produced", () => {
    expect(isApprovedEmbedUrl(embedUrl(VIDEO))).toBe(true);
    for (const bad of [
      `https://www.youtube.com/embed/${VIDEO}?autoplay=1&rel=0`,
      `https://www.youtube-nocookie.com.evil.example/embed/${VIDEO}?autoplay=1&rel=0`,
      `https://www.youtube-nocookie.com/embed/${VIDEO}?autoplay=1&rel=0&x=1`,
      `https://www.youtube-nocookie.com/embed/short?autoplay=1&rel=0`,
      `http://www.youtube-nocookie.com/embed/${VIDEO}?autoplay=1&rel=0`,
      `https://www.youtube-nocookie.com/embed/${VIDEO}`,
      undefined,
      42,
    ]) {
      expect(isApprovedEmbedUrl(bad)).toBe(false);
    }
  });
});

describe("FR-7.13 availability check", () => {
  function fetcher(status: number): FetchLike {
    return vi.fn(async () => ({ status }));
  }

  it("asks the fixed oEmbed host about the one validated id and nothing else", async () => {
    const fetchMock = fetcher(200);
    expect(await isVideoAvailable(VIDEO, fetchMock)).toBe(true);
    const [url, init] = (fetchMock as ReturnType<typeof vi.fn>).mock.calls[0] as [
      string,
      { redirect: string; cache: string },
    ];
    expect(new URL(url).origin).toBe("https://www.youtube.com");
    expect(new URL(url).pathname).toBe("/oembed");
    expect(new URL(url).searchParams.get("url")).toBe(`https://www.youtube.com/watch?v=${VIDEO}`);
    expect(init.redirect).toBe("error");
    expect(init.cache).toBe("no-store");
  });

  it("never fetches for an id that fails validation (SC-009)", async () => {
    const fetchMock = fetcher(200);
    expect(await isVideoAvailable("x/../y", fetchMock)).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([400, 401, 403, 404])("treats status %s as gone", async (status) => {
    expect(await isVideoAvailable(VIDEO, fetcher(status))).toBe(false);
  });

  it.each([200, 500, 503, 429])("treats status %s as still available", async (status) => {
    expect(await isVideoAvailable(VIDEO, fetcher(status))).toBe(true);
  });

  it("treats a network failure as still available", async () => {
    const failing: FetchLike = async () => {
      throw new Error("offline");
    };
    expect(await isVideoAvailable(VIDEO, failing)).toBe(true);
  });

  it("gives up after the timeout and treats the video as available", async () => {
    vi.useFakeTimers();
    const hanging: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener("abort", () => reject(new Error("aborted")));
      });
    const pending = isVideoAvailable(VIDEO, hanging);
    await vi.advanceTimersByTimeAsync(AVAILABILITY_TIMEOUT_MS + 1);
    expect(await pending).toBe(true);
  });

  it("is exposed through the adapter contract", async () => {
    const adapter = createVideoAdapter(fetcher(404));
    expect(adapter.kind).toBe("video");
    expect(adapter.embedUrl(VIDEO)).toBe(embedUrl(VIDEO));
    expect(await adapter.isAvailable(VIDEO)).toBe(false);
  });
});
