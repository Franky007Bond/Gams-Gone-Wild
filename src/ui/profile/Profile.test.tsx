// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AVATAR_EMOJIS, type OwnSettingsView, type ProfileFormState } from "@/domain/profile";
import { text } from "@/ui/text";
import { SettingsForm } from "./SettingsForm";
import { PrivacyNote, SetupForm } from "./SetupForm";

afterEach(cleanup);

const current: OwnSettingsView = {
  profile: { id: "u1", displayName: "Ada", avatar: { kind: "emoji", value: AVATAR_EMOJIS[2] } },
  settings: {
    privacyAcknowledged: true,
    weeklyEmailOptIn: true,
    quietAstro: false,
    groupComparison: true,
  },
};

describe("AC-04 the privacy note is the approved wording (DEC-002)", () => {
  it("shows no placeholder marker, badge, or notice", () => {
    render(<PrivacyNote />);
    expect(screen.queryByText(/placeholder/i)).toBeNull();
    expect(screen.queryByRole("note")).toBeNull();
    expect(document.querySelector("[data-privacy-note='approved']")).not.toBeNull();
    expect(screen.getByText(text.setup.privacy.updated)).toBeInTheDocument();
  });

  it("renders every section heading, paragraph, and bullet", () => {
    render(<PrivacyNote />);
    const sections = text.setup.privacy.sections;
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(sections.length);
    for (const section of sections) {
      expect(screen.getByRole("heading", { name: section.heading })).toBeInTheDocument();
      for (const block of section.blocks) {
        for (const line of typeof block === "string" ? [block] : block) {
          expect(screen.getByText(line)).toBeInTheDocument();
        }
      }
    }
  });

  it("covers every topic the specification requires (FR-1.9)", () => {
    const all = JSON.stringify(text.setup.privacy.sections).toLowerCase();
    for (const topic of [
      "collect",
      "european union",
      "who can see",
      "only totals",
      "event name, day, and count",
      "youtube",
      "how long",
      "export",
      "withdraws",
      "frank.merwerth@gmail.com",
    ]) {
      expect(all).toContain(topic);
    }
  });
});

describe("AC-01 the setup form", () => {
  it("offers emoji avatars only", () => {
    render(<SetupForm action={vi.fn()} />);
    const group = screen.getByRole("group", { name: text.setup.avatarLegend });
    const radios = within(group).getAllByRole("radio") as HTMLInputElement[];
    expect(radios.map((r) => r.value)).toEqual([...AVATAR_EMOJIS]);
    expect(radios.some((r) => /astro/i.test(r.value))).toBe(false);
  });

  it("requires a name, an avatar, and the acknowledgement in the browser too", () => {
    render(<SetupForm action={vi.fn()} />);
    expect(screen.getByLabelText(text.setup.nameLabel)).toBeRequired();
    expect(screen.getByLabelText(text.setup.privacy.acknowledge)).toBeRequired();
    expect(screen.getAllByRole("radio")[0]).toBeRequired();
  });

  it("submits the four named fields", async () => {
    let submitted: FormData | undefined;
    const action = vi.fn(
      async (...args: [ProfileFormState, FormData]): Promise<ProfileFormState> => {
        submitted = args[1];
        return { status: "saved" };
      },
    );
    render(<SetupForm action={action} />);
    await userEvent.type(screen.getByLabelText(text.setup.nameLabel), "Ada");
    await userEvent.click(screen.getByLabelText(`${text.setup.avatarOption} ${AVATAR_EMOJIS[3]}`));
    await userEvent.click(screen.getByLabelText(text.setup.privacy.acknowledge));
    await userEvent.click(screen.getByRole("button", { name: text.setup.submit }));
    await waitFor(() => expect(action).toHaveBeenCalled());
    expect(submitted?.get("displayName")).toBe("Ada");
    expect(submitted?.get("avatar")).toBe(AVATAR_EMOJIS[3]);
    expect(submitted?.get("privacyAcknowledged")).toBe("on");
    expect(submitted?.get("weeklyEmail")).toBeNull();
  });

  it("shows errors in words and keeps what was typed", async () => {
    const action = vi.fn(async (): Promise<ProfileFormState> => ({
      status: "invalid",
      errors: { displayName: "too_long", privacy: "required" },
      values: { displayName: "Ada", avatar: AVATAR_EMOJIS[0] },
    }));
    render(<SetupForm action={action} />);
    await userEvent.type(screen.getByLabelText(text.setup.nameLabel), "x");
    await userEvent.click(screen.getByLabelText(`${text.setup.avatarOption} ${AVATAR_EMOJIS[0]}`));
    await userEvent.click(screen.getByLabelText(text.setup.privacy.acknowledge));
    await userEvent.click(screen.getByRole("button", { name: text.setup.submit }));
    await waitFor(() => expect(screen.getByText(text.setup.errors.tooLong)).toBeInTheDocument());
    expect(screen.getByText(text.setup.errors.privacy)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(text.setup.errors.form);
    expect(screen.getByLabelText(text.setup.nameLabel)).toHaveValue("Ada");
    expect(screen.getByLabelText(text.setup.nameLabel)).toHaveAttribute("aria-invalid", "true");
  });

  it("shows a friendly message when saving fails", async () => {
    const action = vi.fn(async (): Promise<ProfileFormState> => ({
      status: "unavailable",
      values: { displayName: "Ada" },
    }));
    render(<SetupForm action={action} />);
    await userEvent.type(screen.getByLabelText(text.setup.nameLabel), "Ada");
    await userEvent.click(screen.getByLabelText(text.setup.privacy.acknowledge));
    await userEvent.click(screen.getAllByRole("radio")[0]);
    await userEvent.click(screen.getByRole("button", { name: text.setup.submit }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(text.setup.errors.unavailable),
    );
  });
});

describe("AC-02 the optional email step", () => {
  it("is unticked by default, so skipping it means not opted in", () => {
    render(<SetupForm action={vi.fn()} />);
    expect(screen.getByLabelText(text.setup.emailLabel)).not.toBeChecked();
    expect(screen.getByLabelText(text.setup.emailLabel)).not.toBeRequired();
  });
});

describe("AC-03 the settings form", () => {
  it("shows the member's current values", () => {
    render(<SettingsForm action={vi.fn()} current={current} />);
    expect(screen.getByLabelText(text.setup.nameLabel)).toHaveValue("Ada");
    expect(screen.getByLabelText(`${text.setup.avatarOption} ${AVATAR_EMOJIS[2]}`)).toBeChecked();
    expect(screen.getByLabelText(text.settings.weeklyEmail)).toBeChecked();
    expect(screen.getByLabelText(text.settings.quietAstro)).not.toBeChecked();
    expect(screen.getByLabelText(text.settings.groupComparison)).toBeChecked();
  });

  it("submits the five editable fields and confirms", async () => {
    let submitted: FormData | undefined;
    const action = vi.fn(
      async (...args: [ProfileFormState, FormData]): Promise<ProfileFormState> => {
        submitted = args[1];
        return { status: "saved" };
      },
    );
    render(<SettingsForm action={action} current={current} />);
    await userEvent.click(screen.getByLabelText(text.settings.quietAstro));
    await userEvent.click(screen.getByLabelText(text.settings.groupComparison));
    await userEvent.click(screen.getByRole("button", { name: text.settings.save }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(text.settings.saved));
    expect(submitted?.get("displayName")).toBe("Ada");
    expect(submitted?.get("avatar")).toBe(AVATAR_EMOJIS[2]);
    expect(submitted?.get("weeklyEmail")).toBe("on");
    expect(submitted?.get("quietAstro")).toBe("on");
    expect(submitted?.get("groupComparison")).toBeNull();
    expect([...submitted!.keys()].sort()).toEqual(
      ["avatar", "displayName", "quietAstro", "weeklyEmail"].sort(),
    );
  });

  it("explains that group comparison never shows individuals", () => {
    render(<SettingsForm action={vi.fn()} current={current} />);
    expect(screen.getByText(text.settings.groupComparisonHint)).toBeInTheDocument();
  });

  it("shows errors and keeps the typed name", async () => {
    const action = vi.fn(async (): Promise<ProfileFormState> => ({
      status: "invalid",
      errors: { displayName: "required" },
      values: { displayName: "", avatar: AVATAR_EMOJIS[2] },
    }));
    render(<SettingsForm action={action} current={current} />);
    await userEvent.click(screen.getByRole("button", { name: text.settings.save }));
    await waitFor(() => expect(screen.getByText(text.setup.errors.required)).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent(text.setup.errors.form);
    expect(screen.getByLabelText(text.setup.nameLabel)).toHaveValue("");
  });

  it("shows a friendly message when saving fails", async () => {
    const action = vi.fn(async (): Promise<ProfileFormState> => ({
      status: "unavailable",
      values: {},
    }));
    render(<SettingsForm action={action} current={current} />);
    await userEvent.click(screen.getByRole("button", { name: text.settings.save }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(text.setup.errors.unavailable),
    );
  });
});
