// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  RECENT_ITEMS_LIMIT,
  youtubeEmbedUrl,
  type FavoriteView,
  type MotivationItemView,
  type MotivationResult,
  type SuggestionFormState,
} from "@/domain/motivation";
import { text } from "@/ui/text";
import { FavoritesList } from "./FavoritesList";
import { MotivationExperience, type MotivationActions } from "./MotivationExperience";
import { SuggestForm } from "./SuggestForm";
import { VideoPlayer } from "./VideoPlayer";

afterEach(cleanup);

const t = text.motivation;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const VIDEO = youtubeEmbedUrl("dQw4w9WgXcQ");

/** Buttons are disabled while a request is in flight; wait until the page is idle again. */
async function press(name: string) {
  const button = await screen.findByRole("button", { name });
  await waitFor(() => expect(button).toBeEnabled());
  await userEvent.click(button);
}

function item(n: number, over: Partial<MotivationItemView> = {}): MotivationItemView {
  return {
    id: id(n),
    kind: "pep_talk",
    body: `Pep talk ${n}`,
    attribution: null,
    video: null,
    favorite: false,
    ...over,
  };
}

function shown(view: MotivationItemView, astroLine: string | null = null): MotivationResult {
  return { status: "shown", item: view, astroLine };
}

function actions(over: Partial<MotivationActions> = {}): MotivationActions {
  return {
    request: vi.fn(async () => shown(item(1))),
    favorite: vi.fn(async (_id: string, saved: boolean) => ({
      status: saved ? "saved" : "removed",
    })),
    report: vi.fn(async () => ({ status: "reported" })),
    ...over,
  };
}

describe("AC-04 a video loads nothing until the member taps play", () => {
  it("shows a notice and a play button before the tap, and no frame or external element", () => {
    const { container } = render(
      <VideoPlayer embedUrl={VIDEO} showNotice onPlay={() => {}} onReport={async () => true} />,
    );
    expect(screen.getByText(t.video.notice)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t.video.play })).toBeInTheDocument();
    expect(
      container.querySelector("iframe, img:not(.gw-astro-img), video, script, link, source"),
    ).toBeNull();
    expect(container.innerHTML).not.toContain("youtube");
  });

  it("creates one privacy-enhanced frame after the tap and tells the page it played", async () => {
    const onPlay = vi.fn();
    const { container } = render(
      <VideoPlayer embedUrl={VIDEO} showNotice onPlay={onPlay} onReport={async () => true} />,
    );
    await userEvent.click(screen.getByRole("button", { name: t.video.play }));
    const frames = container.querySelectorAll("iframe");
    expect(frames).toHaveLength(1);
    expect(frames[0]!.getAttribute("src")).toBe(VIDEO);
    expect(
      frames[0]!.getAttribute("src")!.startsWith("https://www.youtube-nocookie.com/embed/"),
    ).toBe(true);
    expect(frames[0]!.getAttribute("referrerpolicy")).toBe("strict-origin-when-cross-origin");
    expect(frames[0]!.getAttribute("sandbox")).toContain("allow-scripts");
    expect(onPlay).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(t.video.notice)).toBeNull();
  });

  it("leaves the notice out once a video was played", () => {
    render(
      <VideoPlayer
        embedUrl={VIDEO}
        showNotice={false}
        onPlay={() => {}}
        onReport={async () => true}
      />,
    );
    expect(screen.queryByText(t.video.notice)).toBeNull();
  });

  it("renders nothing for an address that is not the approved privacy-enhanced one", () => {
    for (const bad of [
      "https://www.youtube.com/embed/dQw4w9WgXcQ",
      "https://evil.example/embed/dQw4w9WgXcQ",
      "javascript:alert(1)",
      "",
    ]) {
      const { container, unmount } = render(
        <VideoPlayer embedUrl={bad} showNotice onPlay={() => {}} onReport={async () => true} />,
      );
      expect(container.innerHTML).toBe("");
      unmount();
    }
  });

  it("lets the member report a video that will not play (FR-7.13)", async () => {
    const onReport = vi.fn(async () => true);
    render(<VideoPlayer embedUrl={VIDEO} showNotice onPlay={() => {}} onReport={onReport} />);
    await userEvent.click(screen.getByRole("button", { name: t.video.play }));
    await userEvent.click(screen.getByRole("button", { name: t.video.report }));
    expect(onReport).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(t.video.reported)).toBeInTheDocument();
  });

  it("says so, and allows another try, when the report could not be passed on", async () => {
    render(
      <VideoPlayer embedUrl={VIDEO} showNotice onPlay={() => {}} onReport={async () => false} />,
    );
    await userEvent.click(screen.getByRole("button", { name: t.video.play }));
    await userEvent.click(screen.getByRole("button", { name: t.video.report }));
    expect(await screen.findByRole("alert")).toHaveTextContent(t.video.reportFailed);
    expect(screen.getByRole("button", { name: t.video.report })).toBeEnabled();
  });
});

describe("AC-01 a request with no mood shows one item and an Astro introduction", () => {
  it("offers the five moods and a one-action skip, and loads nothing on its own", () => {
    const a = actions();
    render(<MotivationExperience actions={a} />);
    for (const label of Object.values(t.moods)) {
      expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
    }
    expect(screen.getByRole("button", { name: t.skipMood })).toBeInTheDocument();
    expect(a.request).not.toHaveBeenCalled();
  });

  it("skipping asks for an item with no mood and shows it with the Astro line", async () => {
    const a = actions({
      request: vi.fn(async () => shown(item(1), "Let's go, together.")),
    });
    render(<MotivationExperience actions={a} />);
    await press(t.skipMood);
    expect(await screen.findByText("Pep talk 1")).toBeInTheDocument();
    expect(a.request).toHaveBeenCalledExactlyOnceWith({ mood: null, recent: [] });
    expect(screen.getByText("Let's go, together.")).toBeInTheDocument();
  });

  it("uses the built-in Astro line when the catalogue gave none", async () => {
    render(<MotivationExperience actions={actions()} />);
    await press(t.skipMood);
    expect(await screen.findByText(t.astroIntro)).toBeInTheDocument();
  });

  it("reports what it showed lately so the server can avoid repeats, and no more than the limit", async () => {
    let n = 0;
    const a = actions({ request: vi.fn(async () => shown(item(++n))) });
    render(<MotivationExperience actions={a} />);
    await press(t.skipMood);
    for (let i = 0; i < RECENT_ITEMS_LIMIT + 2; i++) {
      await press(t.anotherOne);
      await screen.findByText(`Pep talk ${i + 2}`);
    }
    const calls = (a.request as ReturnType<typeof vi.fn>).mock.calls as [{ recent: string[] }][];
    expect(calls[0]![0].recent).toEqual([]);
    expect(calls[1]![0].recent).toEqual([id(1)]);
    expect(calls[2]![0].recent).toEqual([id(2), id(1)]);
    expect(calls.at(-1)![0].recent).toHaveLength(RECENT_ITEMS_LIMIT);
  });
});

describe("AC-02 a mood tailors the pick and skipping stays one action", () => {
  it("sends the chosen mood and keeps it for Another one", async () => {
    const a = actions();
    render(<MotivationExperience actions={a} />);
    await userEvent.click(screen.getByRole("button", { name: t.moods.sore_muscles }));
    await press(t.anotherOne);
    await waitFor(() => expect(a.request).toHaveBeenCalledTimes(2));
    const calls = (a.request as ReturnType<typeof vi.fn>).mock.calls as [{ mood: string | null }][];
    expect(calls.map(([call]) => call.mood)).toEqual(["sore_muscles", "sore_muscles"]);
  });

  it("goes back to the mood picker on request", async () => {
    render(<MotivationExperience actions={actions()} />);
    await press(t.skipMood);
    await press(t.changeMood);
    expect(screen.getByRole("heading", { name: t.moodTitle })).toBeInTheDocument();
  });

  it("keeps the mood out of the address", async () => {
    render(<MotivationExperience actions={actions()} />);
    await userEvent.click(screen.getByRole("button", { name: t.moods.tired }));
    await screen.findByText("Pep talk 1");
    expect(window.location.href).not.toMatch(/tired|mood/i);
  });
});

describe("AC-03 favorites and next actions", () => {
  it("saves and takes back a favorite through the action", async () => {
    const a = actions();
    render(<MotivationExperience actions={a} />);
    await press(t.skipMood);
    await press(t.favoriteSave);
    expect(a.favorite).toHaveBeenLastCalledWith(id(1), true);
    const saved = await screen.findByRole("button", { name: t.favoriteSaved });
    expect(saved).toHaveAttribute("aria-pressed", "true");
    await press(t.favoriteSaved);
    expect(a.favorite).toHaveBeenLastCalledWith(id(1), false);
    expect(await screen.findByRole("button", { name: t.favoriteSave })).toBeInTheDocument();
  });

  it("leaves the heart as it was when the server could not save", async () => {
    const a = actions({ favorite: vi.fn(async () => ({ status: "unavailable" })) });
    render(<MotivationExperience actions={a} />);
    await press(t.skipMood);
    await press(t.favoriteSave);
    await waitFor(() => expect(a.favorite).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: t.favoriteSave })).toBeInTheDocument();
  });

  it("offers all three next steps after an item", async () => {
    render(<MotivationExperience actions={actions()} />);
    await press(t.skipMood);
    expect(await screen.findByRole("link", { name: t.logQuick })).toHaveAttribute("href", "/log");
    expect(screen.getByRole("link", { name: t.tenMinutes })).toHaveAttribute("href", "/resources");
    expect(screen.getByRole("button", { name: t.maybeTomorrow })).toBeInTheDocument();
  });

  it("ends Maybe tomorrow with a cheerful Astro and no disappointment", async () => {
    const a = actions();
    render(<MotivationExperience actions={a} />);
    await press(t.skipMood);
    await press(t.maybeTomorrow);
    expect(screen.getByText(t.tomorrow)).toBeInTheDocument();
    expect(t.tomorrow).not.toMatch(/disappoint|sorry|shame|guilt|lazy|should/i);
    expect(screen.getByRole("link", { name: t.backHome })).toHaveAttribute("href", "/");
    expect(a.request).toHaveBeenCalledTimes(1);
  });
});

describe("item types and failure states", () => {
  it("shows a quote with its attribution", async () => {
    const a = actions({
      request: vi.fn(async () =>
        shown(item(2, { kind: "quote", body: "Onward.", attribution: "John Muir" })),
      ),
    });
    render(<MotivationExperience actions={a} />);
    await press(t.skipMood);
    expect(await screen.findByText("Onward.")).toBeInTheDocument();
    expect(screen.getByText("John Muir")).toBeInTheDocument();
    expect(screen.getByText(t.kinds.quote)).toBeInTheDocument();
  });

  it("AC-04 shows a video item without a frame until the member taps play", async () => {
    const a = actions({
      request: vi.fn(async () =>
        shown(item(3, { kind: "video", body: "Goat clip", video: { embedUrl: VIDEO } })),
      ),
    });
    const { container } = render(<MotivationExperience actions={a} />);
    await press(t.skipMood);
    expect(await screen.findByText("Goat clip")).toBeInTheDocument();
    expect(container.querySelector("iframe")).toBeNull();
    expect(screen.getByText(t.video.notice)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: t.video.play }));
    expect(container.querySelectorAll("iframe")).toHaveLength(1);
  });

  it("passes the video report to the server action", async () => {
    const a = actions({
      request: vi.fn(async () =>
        shown(item(3, { kind: "video", body: "Goat clip", video: { embedUrl: VIDEO } })),
      ),
    });
    render(<MotivationExperience actions={a} />);
    await press(t.skipMood);
    await press(t.video.play);
    await userEvent.click(screen.getByRole("button", { name: t.video.report }));
    expect(a.report).toHaveBeenCalledWith(id(3));
    expect(await screen.findByText(t.video.reported)).toBeInTheDocument();
  });

  it("SC-010 renders library text as text, never as markup", async () => {
    const hostile = `<img src=x onerror="alert(1)"><script>alert(2)</script>`;
    const a = actions({
      request: vi.fn(async () =>
        shown(item(4, { kind: "quote", body: hostile, attribution: hostile }), hostile),
      ),
    });
    const { container } = render(<MotivationExperience actions={a} />);
    await press(t.skipMood);
    await screen.findAllByText(hostile);
    expect(container.querySelector("img:not(.gw-astro-img), script")).toBeNull();
  });

  it("says so kindly and offers a next step when the library is empty", async () => {
    const a = actions({ request: vi.fn(async () => ({ status: "empty" }) as MotivationResult) });
    render(<MotivationExperience actions={a} />);
    await press(t.skipMood);
    expect(await screen.findByText(t.empty)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: t.logQuick })).toHaveAttribute("href", "/log");
  });

  it("shows a friendly error and lets the member try again", async () => {
    const request = vi
      .fn<MotivationActions["request"]>()
      .mockResolvedValueOnce({ status: "unavailable" })
      .mockResolvedValueOnce(shown(item(1)));
    render(<MotivationExperience actions={actions({ request })} />);
    await press(t.skipMood);
    expect(await screen.findByRole("alert")).toHaveTextContent(t.error);
    await press(t.skipMood);
    expect(await screen.findByText("Pep talk 1")).toBeInTheDocument();
  });
});

describe("AC-05 suggestions", () => {
  async function fill(user: ReturnType<typeof userEvent.setup>) {
    await user.type(screen.getByLabelText(t.suggest.body), "Go on.");
    await user.type(screen.getByLabelText(t.suggest.attribution), "Ada");
  }

  it("sends the four fields to the action and says an Organizer will look first", async () => {
    const action = vi.fn<
      (previous: SuggestionFormState, form: FormData) => Promise<SuggestionFormState>
    >(async () => ({ status: "saved" }));
    const user = userEvent.setup();
    render(<SuggestForm action={action} />);
    await fill(user);
    await user.click(screen.getByRole("button", { name: t.suggest.submit }));
    expect(await screen.findByText(t.suggest.saved)).toBeInTheDocument();
    const form = action.mock.calls[0]![1];
    expect(Object.fromEntries(form.entries())).toEqual({
      kind: "quote",
      body: "Go on.",
      attribution: "Ada",
      videoUrl: "",
    });
  });

  it("marks the fields the server rejected", async () => {
    const action = vi.fn(async (): Promise<SuggestionFormState> => ({
      status: "invalid",
      errors: { videoUrl: "videoUrl", attribution: "attribution" },
    }));
    const user = userEvent.setup();
    render(<SuggestForm action={action} />);
    await user.type(screen.getByLabelText(t.suggest.body), "x");
    await user.click(screen.getByRole("button", { name: t.suggest.submit }));
    expect(await screen.findByText(t.suggest.errors.videoUrl)).toBeInTheDocument();
    expect(screen.getByText(t.suggest.errors.attribution)).toBeInTheDocument();
    expect(screen.getByLabelText(t.suggest.videoUrl)).toHaveAttribute("aria-invalid", "true");
  });

  it("shows a friendly message when saving failed", async () => {
    const action = vi.fn(async (): Promise<SuggestionFormState> => ({ status: "unavailable" }));
    const user = userEvent.setup();
    render(<SuggestForm action={action} />);
    await user.type(screen.getByLabelText(t.suggest.body), "x");
    await user.click(screen.getByRole("button", { name: t.suggest.submit }));
    expect(await screen.findByRole("alert")).toHaveTextContent(t.suggest.unavailable);
  });

  it("offers no way to approve or publish", () => {
    render(<SuggestForm action={async () => ({ status: "idle" })} />);
    expect(screen.queryByText(/approve|publish/i)).toBeNull();
    expect(document.querySelector("[name=status], [name=approved]")).toBeNull();
  });
});

describe("saved items on the profile", () => {
  const saved: FavoriteView[] = [
    { id: id(1), kind: "quote", body: "<b>Onward</b>", attribution: "John Muir" },
    { id: id(2), kind: "video", body: "Goat clip", attribution: null },
  ];

  it("says so when nothing is saved", () => {
    render(<FavoritesList items={[]} removeAction={() => {}} />);
    expect(screen.getByText(t.favorites.empty)).toBeInTheDocument();
  });

  it("lists items as text, shows a video by its description only, and loads nothing external", () => {
    const { container } = render(<FavoritesList items={saved} removeAction={() => {}} />);
    expect(screen.getByText("<b>Onward</b>")).toBeInTheDocument();
    expect(container.querySelector("b, iframe, img:not(.gw-astro-img), a")).toBeNull();
    expect(screen.getByText("Goat clip")).toBeInTheDocument();
    expect(screen.getByText("John Muir")).toBeInTheDocument();
  });

  it("removes one item through the action with its id", async () => {
    const remove = vi.fn();
    render(<FavoritesList items={saved} removeAction={remove} />);
    await userEvent.click(screen.getAllByRole("button", { name: t.favorites.remove })[1]!);
    expect(remove).toHaveBeenCalledWith(id(2), expect.anything());
  });
});
