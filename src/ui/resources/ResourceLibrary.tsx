"use client";

// The resource library (FR-8.1-FR-8.3, FR-8.6). Presentation only: the server searches, validates
// the filter, and decides what is approved (SC-001, SC-002); the actions come in as props from the
// page, so this component never imports server code.
//
// The search words stay in this component's memory and are sent in the request body. They never go
// into the address bar, because what a member looks for (an injury, for example) is personal.
//
// Every string from the library renders as text and never as markup (SC-010). A link is built from
// an address that passes `parseResourceUrl`, checked again here in the browser (SC-009); an address
// that fails the check shows the title as plain text.
import { useState, useTransition } from "react";
import {
  RESOURCE_CATEGORIES,
  RESOURCE_QUERY_MAX_LENGTH,
  groupResources,
  isResourceCategory,
  parseResourceUrl,
  resourceHost,
  type ResourceCategory,
  type ResourceView,
} from "@/domain/resources";
import { text } from "@/ui/text";

export type ResourceSearchResult =
  { status: "ok"; resources: ResourceView[] } | { status: "invalid" | "unavailable" };

export interface ResourceActions {
  search: (input: {
    query: string;
    category: ResourceCategory | null;
  }) => Promise<ResourceSearchResult>;
  report: (resourceId: string) => Promise<{ status: string }>;
  /** Called when a member opens a link; the server counts one aggregate event. */
  opened: () => void | Promise<unknown>;
}

function ResourceItem({
  resource,
  reported,
  onReport,
  onOpen,
}: {
  resource: ResourceView;
  reported: boolean;
  onReport: () => void;
  onOpen: () => void;
}) {
  const t = text.resources;
  const href = parseResourceUrl(resource.url);
  const host = resourceHost(resource.url);
  return (
    <li className="gw-card gw-stack">
      <h3>
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer" onClick={onOpen}>
            {resource.title}
            <span className="gw-hint"> ({t.opensInNewTab})</span>
          </a>
        ) : (
          resource.title
        )}
      </h3>
      <p>{resource.description}</p>
      <p className="gw-hint">{href && host ? host : t.linkUnavailable}</p>
      {reported ? (
        <p className="gw-message" role="status">
          {t.reported}
        </p>
      ) : (
        <div className="gw-actions">
          <button
            type="button"
            className="gw-button gw-button--tertiary"
            aria-label={`${t.reportLabel} ${resource.title}`}
            onClick={onReport}
          >
            {t.reportLink}
          </button>
        </div>
      )}
    </li>
  );
}

export function ResourceLibrary({
  initial,
  actions,
}: {
  initial: readonly ResourceView[];
  actions: ResourceActions;
}) {
  const t = text.resources;
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [resources, setResources] = useState<readonly ResourceView[]>(initial);
  const [filtered, setFiltered] = useState(false);
  const [problem, setProblem] = useState<"invalid" | "unavailable" | "report" | null>(null);
  const [reported, setReported] = useState<ReadonlySet<string>>(new Set());
  const [pending, startTransition] = useTransition();

  function run(nextQuery: string, nextCategory: string) {
    const chosen = isResourceCategory(nextCategory) ? nextCategory : null;
    startTransition(async () => {
      const result = await actions.search({ query: nextQuery, category: chosen });
      if (result.status === "ok") {
        setResources(result.resources);
        setFiltered(nextQuery.trim() !== "" || chosen !== null);
        setProblem(null);
      } else {
        setProblem(result.status);
      }
    });
  }

  function report(resource: ResourceView) {
    startTransition(async () => {
      const result = await actions.report(resource.id);
      if (result.status === "reported") {
        setReported((set) => new Set(set).add(resource.id));
        setProblem(null);
      } else {
        setProblem("report");
      }
    });
  }

  function open() {
    // Counting is best effort and must never get in the way of opening the link.
    void Promise.resolve(actions.opened()).catch(() => undefined);
  }

  const groups = groupResources(resources).filter((group) => !filtered || group.items.length > 0);

  return (
    <div className="gw-stack">
      <form
        className="gw-card gw-stack"
        role="search"
        aria-label={t.search.label}
        onSubmit={(event) => {
          event.preventDefault();
          run(query, category);
        }}
      >
        <div className="gw-field">
          <label htmlFor="resource-query">{t.search.label}</label>
          <input
            id="resource-query"
            type="search"
            value={query}
            maxLength={RESOURCE_QUERY_MAX_LENGTH}
            autoComplete="off"
            aria-describedby="resource-query-hint"
            onChange={(event) => setQuery(event.target.value)}
          />
          <p id="resource-query-hint" className="gw-hint">
            {t.search.hint}
          </p>
        </div>
        <div className="gw-field">
          <label htmlFor="resource-category">{t.search.category}</label>
          <select
            id="resource-category"
            value={category}
            onChange={(event) => {
              setCategory(event.target.value);
              run(query, event.target.value);
            }}
          >
            <option value="">{t.search.allCategories}</option>
            {RESOURCE_CATEGORIES.map((key) => (
              <option key={key} value={key}>
                {t.categories[key]}
              </option>
            ))}
          </select>
        </div>
        <div className="gw-actions">
          <button type="submit" className="gw-button gw-button--primary" disabled={pending}>
            {t.search.submit}
          </button>
          {filtered ? (
            <button
              type="button"
              className="gw-button gw-button--tertiary"
              disabled={pending}
              onClick={() => {
                setQuery("");
                setCategory("");
                run("", "");
              }}
            >
              {t.search.clear}
            </button>
          ) : null}
        </div>
      </form>

      {pending ? (
        <p className="gw-hint" role="status">
          {t.search.searching}
        </p>
      ) : null}
      {problem ? (
        <p className="gw-message" role="alert">
          {problem === "invalid"
            ? t.search.invalid
            : problem === "report"
              ? t.reportFailed
              : t.search.error}
        </p>
      ) : null}
      {filtered && resources.length === 0 ? <p className="gw-hint">{t.noMatches}</p> : null}

      {groups.map((group) => (
        <section
          key={group.category}
          className="gw-stack"
          aria-labelledby={`cat-${group.category}`}
        >
          <h2 id={`cat-${group.category}`}>{t.categories[group.category]}</h2>
          {group.items.length === 0 ? (
            <p className="gw-hint">{t.emptyCategory}</p>
          ) : (
            <ul className="gw-list">
              {group.items.map((resource) => (
                <ResourceItem
                  key={resource.id}
                  resource={resource}
                  reported={reported.has(resource.id)}
                  onReport={() => report(resource)}
                  onOpen={open}
                />
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
