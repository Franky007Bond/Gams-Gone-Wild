"use client";

// The motivation page's main flow (FR-7.1-FR-7.9, FR-7.16). Presentation only: the server picks the
// item, validates the mood and ids, counts the aggregate event, and decides what is approved
// (SC-001, SC-002). The actions come in as props from the page, so this component never imports
// server code.
//
// The "recently shown" list lives only in this component's memory. It is sent with each request so
// the server can avoid repeats, and it is gone when the page closes: the server keeps no viewing
// history (FR-7.16). The mood is held the same way and never goes into a URL.
//
// Every string from the library renders as text and never as markup (SC-010).
import Link from "next/link";
import { useState, useTransition } from "react";
import {
  MOOD_KEYS,
  RECENT_ITEMS_LIMIT,
  type MoodKey,
  type MotivationItemView,
  type MotivationResult,
} from "@/domain/motivation";
import { AstroMoment } from "@/ui/astro/AstroMoment";
import { text } from "@/ui/text";
import { VideoPlayer } from "./VideoPlayer";

export interface MotivationActions {
  request: (input: { mood: MoodKey | null; recent: string[] }) => Promise<MotivationResult>;
  favorite: (itemId: string, saved: boolean) => Promise<{ status: string }>;
  report: (itemId: string) => Promise<{ status: string }>;
}

type Phase =
  | { name: "pick" }
  | { name: "item"; item: MotivationItemView; astroLine: string | null }
  | { name: "tomorrow" }
  | { name: "empty" }
  | { name: "error" };

function ItemBody({ item }: { item: MotivationItemView }) {
  if (item.kind === "quote") {
    return (
      <figure className="gw-stack gw-pep">
        <blockquote>{item.body}</blockquote>
        {item.attribution ? <figcaption>{item.attribution}</figcaption> : null}
      </figure>
    );
  }
  return (
    <div className="gw-stack gw-pep">
      <p>{item.body}</p>
      {item.attribution ? <p className="gw-hint">{item.attribution}</p> : null}
    </div>
  );
}

export function MotivationExperience({ actions }: { actions: MotivationActions }) {
  const t = text.motivation;
  const [phase, setPhase] = useState<Phase>({ name: "pick" });
  const [mood, setMood] = useState<MoodKey | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const [videoPlayed, setVideoPlayed] = useState(false);
  const [pending, startTransition] = useTransition();

  function ask(chosen: MoodKey | null) {
    setMood(chosen);
    startTransition(async () => {
      const result = await actions.request({ mood: chosen, recent });
      if (result.status === "shown") {
        setRecent((list) => [result.item.id, ...list].slice(0, RECENT_ITEMS_LIMIT));
        setPhase({ name: "item", item: result.item, astroLine: result.astroLine });
      } else if (result.status === "empty") {
        setPhase({ name: "empty" });
      } else {
        setPhase({ name: "error" });
      }
    });
  }

  function toggleFavorite(item: MotivationItemView) {
    startTransition(async () => {
      const result = await actions.favorite(item.id, !item.favorite);
      if (result.status !== "saved" && result.status !== "removed") return;
      const favorite = result.status === "saved";
      setPhase((current) =>
        current.name === "item" && current.item.id === item.id
          ? { ...current, item: { ...current.item, favorite } }
          : current,
      );
    });
  }

  if (phase.name === "pick" || phase.name === "error") {
    return (
      <section className="gw-card gw-stack" aria-labelledby="mood-title">
        <h2 id="mood-title">{t.moodTitle}</h2>
        <p className="gw-hint">{t.moodHint}</p>
        {phase.name === "error" ? (
          <p className="gw-message" role="alert">
            {t.error}
          </p>
        ) : null}
        <div className="gw-actions" role="group" aria-labelledby="mood-title">
          {MOOD_KEYS.map((key) => (
            <button
              key={key}
              type="button"
              className="gw-button gw-button--secondary"
              disabled={pending}
              onClick={() => ask(key)}
            >
              {t.moods[key]}
            </button>
          ))}
        </div>
        <div className="gw-actions">
          <button
            type="button"
            className="gw-button gw-button--primary"
            disabled={pending}
            onClick={() => ask(null)}
          >
            {t.skipMood}
          </button>
        </div>
        {pending ? (
          <p className="gw-hint" role="status">
            {t.loading}
          </p>
        ) : null}
      </section>
    );
  }

  if (phase.name === "empty") {
    return (
      <div className="gw-stack">
        <AstroMoment message={t.empty} situation="empty" keepMessage />
        <div className="gw-actions">
          <Link href="/log" className="gw-button gw-button--primary">
            {t.logQuick}
          </Link>
        </div>
      </div>
    );
  }

  if (phase.name === "tomorrow") {
    return (
      <div className="gw-stack">
        <AstroMoment message={t.tomorrow} />
        <div className="gw-actions">
          <Link href="/" className="gw-button gw-button--secondary">
            {t.backHome}
          </Link>
        </div>
      </div>
    );
  }

  const { item, astroLine } = phase;
  return (
    <div className="gw-stack">
      <AstroMoment message={astroLine ?? t.astroIntro} situation="motivation" />
      <article className="gw-card gw-stack" aria-label={t.itemLabel} data-kind={item.kind}>
        <ul className="gw-tags">
          <li className="gw-tag">{t.kinds[item.kind]}</li>
        </ul>
        <ItemBody item={item} />
        {item.video ? (
          <VideoPlayer
            key={item.id}
            embedUrl={item.video.embedUrl}
            showNotice={!videoPlayed}
            onPlay={() => setVideoPlayed(true)}
            onReport={async () => (await actions.report(item.id)).status === "reported"}
          />
        ) : null}
        <div className="gw-actions">
          <button
            type="button"
            className="gw-button gw-button--secondary"
            aria-pressed={item.favorite}
            disabled={pending}
            onClick={() => toggleFavorite(item)}
          >
            {item.favorite ? t.favoriteSaved : t.favoriteSave}
          </button>
          <button
            type="button"
            className="gw-button gw-button--primary"
            disabled={pending}
            onClick={() => ask(mood)}
          >
            {t.anotherOne}
          </button>
          <button
            type="button"
            className="gw-button gw-button--tertiary"
            disabled={pending}
            onClick={() => setPhase({ name: "pick" })}
          >
            {t.changeMood}
          </button>
        </div>
      </article>
      <section className="gw-card gw-stack" aria-labelledby="next-title">
        <h2 id="next-title">{t.nextTitle}</h2>
        <div className="gw-actions">
          <Link href="/log" className="gw-button gw-button--primary">
            {t.logQuick}
          </Link>
          <Link href="/resources" className="gw-button gw-button--secondary">
            {t.tenMinutes}
          </Link>
          <button
            type="button"
            className="gw-button gw-button--secondary"
            onClick={() => setPhase({ name: "tomorrow" })}
          >
            {t.maybeTomorrow}
          </button>
        </div>
      </section>
      {pending ? (
        <p className="gw-hint" role="status">
          {t.loading}
        </p>
      ) : null}
    </div>
  );
}
