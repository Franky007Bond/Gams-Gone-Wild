# Architecture

This document defines how the system is built. It assumes no implementation exists and keeps detailed security controls in `_docs/SECURITY.md`.

## Required Architecture Inputs

| Field | Decision / status |
| --- | --- |
| Requirements source | `_docs/REQUIREMENTS.md` (confirmed) |
| Design source | `_docs/DESIGN.md` (confirmed) |
| Target surfaces | Responsive browser web app for phone and desktop; installable PWA home-screen surface. Browser compatibility is defined by NFR-1.3. No native app surface is required. |
| Runtime and deployment environment | Next.js application on Vercel, function region `fra1` (Frankfurt); Node.js 24.x runtime; Supabase `eu-central-1` (Frankfurt); Resend `eu-west-1` (Ireland); Sentry EU data region (`de.sentry.io`); Vercel Cron for scheduled jobs; first-party aggregate event counter in Supabase for analytics (AQ-11). Next.js documents a minimum Node.js version of `>=20.9.0`. Regions, pins, and limits are confirmed in the SC-015 provider verification record before launch. |
| Server framework | Next.js 16.x with TypeScript 5.9.x (accepted baseline; exact patch pins are implementation work) |
| Client framework(s) | React 19.x as provided by Next.js with TypeScript 5.9.x (accepted baseline; exact patch pins are implementation work) |
| API style and integration model | ACCEPTED (OD-003): an internal application API using Next.js Server Actions for authenticated commands and reads, with Route Handlers for the magic-link callback, provider callbacks, and the scheduled-job triggers. Vendor integrations sit behind server-side adapters. |
| Authentication and session model | Supabase Auth passwordless email links, gated by the shared invite code; role and group membership are persisted for the application boundary. The browser session is a Supabase SSR cookie session with `HttpOnly`, `Secure`, and `SameSite=Lax` (ACCEPTED, OD-003); enforcement is defined in `_docs/SECURITY.md`. |
| Data model and scale expectations | The persisted model is derived from the required profiles, group settings, activities, cheers, user and group badges, goals, challenges, motivation items, favorites, resources, flags, editable badge catalogue, Astro message library, starter content, consent/preferences, the aggregate event counter, and the weekly-recap sent record. Scale: typically 10–15 members, at most 30; about 3–5 activities per member per week (about 5,000 activities by the trek); at most about 10 concurrent users. Retention is NFR-5.7. |
| Security expectations | Defined exclusively in `_docs/SECURITY.md`; this document supplies the boundaries and adapters that those controls protect. |

### Version record

The accepted baseline is recorded in AQ-1, AQ-2, AQ-3, and AQ-7. Vercel, Supabase, Resend, and Sentry are managed services rather than application packages with a stable platform-version pin. Exact SDK patch pins are fixed in the pnpm lockfile at bootstrap; provider regions, pins, and verification dates are recorded under SC-015 (AQ-10). `_docs/SECURITY.md` may select version-specific packs for this accepted baseline.

## Architecture and decisions

### Overall shape

Use one Next.js TypeScript application with a phone-first React interface, a server-side application boundary, and Supabase as the authentication and persistence boundary. Keep the system modular inside that application rather than introducing separate services or a client-side database.

The browser owns presentation, local file reading, chart rendering, and transient import parsing. The server owns authenticated commands, business rules, approved-content selection, aggregate calculations, email orchestration, and integration calls. Supabase owns durable application data and database-enforced access policies.

### Application API

The application API is internal to the web app. Server Actions handle commands such as saving an activity, awarding reactions, changing a goal, approving content, exporting data, and deleting an account. Route Handlers handle magic-link callbacks, email-provider callbacks if needed, and the protected scheduled-job triggers.

Every command accepts a small input object and passes through the server-side application boundary before applying a domain rule or persistence change. The UI never owns authoritative totals, badge awards, or trend classification; authorization and input-validation controls are defined by SC-001 and SC-002 in `_docs/SECURITY.md`.

### Persistence and derived data

Supabase Postgres is the source of truth for profiles, group settings, activities, goals, challenges, reactions, badges, favorites, resources, motivation items, flags, content, and consent/preferences. The required access-policy enforcement is defined by SC-001 and SC-013 in `_docs/SECURITY.md`.

Analysis, goal progress, training load, group totals, highlights, and badge eligibility are derived from the durable source data. The simplest first version is to calculate these through server-side queries and domain functions on the affected read or write path; caching or precomputed rollups are not required by the stated scale and are therefore not included.

When an activity is created, edited, or deleted, one server-side application operation must persist the change and recalculate the affected analysis, goals, and badge state before returning the result. Earned badges are durable records and are never removed by later rest weeks or missed goals.

### Authentication and sessions

Supabase Auth issues and verifies passwordless email links. The invite code is checked before a new member is admitted; regenerating it changes future join requests and does not invalidate already registered members. The session is represented to the browser through the Supabase SSR cookie session (`HttpOnly`, `Secure`, `SameSite=Lax`). Security enforcement is defined in SC-001 and SC-004.

Organizer removal of a member (FR-1.14) runs as one server-side operation: it deletes the member's Auth user, which ends their sessions, and their member-owned records. It updates group totals, keeps earned group badges, and keeps approved suggestions without attribution. Enforcement is SC-018.

Profile completion, privacy-note acknowledgement, optional weekly-email choice, Quiet Astro, and group-comparison settings are stored as explicit profile/preferences data. Browser exposure of session material and secrets is governed by SC-003 and SC-004.

### Device import boundary

GPX and TCX files are parsed in the browser by a small first-party reader built on the browser's `DOMParser` (`application/xml`); no parser library is used. The reader refuses files over 20 MB. It parses into a detached document that is never inserted into the page, and it reads only the FR-3.2 summary values plus the activity label mapped by FR-3.13. FIT is **DEFERRED** (AQ-6). The reader emits an editable summary DTO; the local-import security boundary is defined by SC-005.

### Content, charts, PWA, and external services

- Use Recharts 3.x with a matching `react-is` version, styled with the design tokens, labels, and non-colour cues required by `DESIGN.md`. The accepted chart choice uses Recharts' React-native declarative SVG charts, responsive layout support, and v3 accessibility layer. Keep the numeric value and text label outside the chart so the data does not depend on colour or chart interaction alone.
- Use a web app manifest and supplied icons for home-screen installation. The PWA shell has no data-cache or notification subsystem; NFR-4.10 is the product constraint.
- Use a privacy-enhanced YouTube adapter for motivation videos. The server stores approved links and flags; loading behavior is defined by SC-008 and SC-009.
- Use Resend (`eu-west-1`) for magic-link delivery and opted-in Sunday recaps. Supabase Auth remains responsible for generating and validating magic-link tokens; configure its supported custom-email/SMTP path to deliver through Resend, while the server-side `resend` SDK sends recap messages. Vercel Cron calls the protected recap Route Handler every Sunday at 16:00 UTC; on the free plan timing is hour-level. The handler writes a sent record per member per ISO week and passes a matching Resend idempotency key. Failed sends are not retried automatically; they are reported to Sentry, and the next weekly run proceeds normally. A second daily Vercel Cron job calls a protected read-only keep-alive handler so the free Supabase project is not paused for inactivity. The exact `resend` SDK patch is pinned during bootstrap.
- Count analytics events in a first-party Supabase table holding only event name, day, and count, written through one server-side allowlisted event boundary and read by Organizers on the dashboard (AQ-11). There is no third-party analytics service.
- Use Sentry (EU data region) through a server-side adapter. It sends email alerts for crashes, failed imports, and failed recaps to one configurable Organizer alert address (FR-13.6). Payload controls are SC-006 and SC-007.
- Backups: the project owner takes a weekly database dump and stores it encrypted in the EU. Member self-export (FR-11.1) is an additional recovery path.
- Runtime content (AQ-5): Supabase content tables are the source of truth for Astro lines, the badge catalogue, resources, and motivation items. Versioned plain files in the repository are seed content. Seeding is add-only and never overwrites rows that already exist. Only Organizers write content; member suggestions enter the approval queue. Enforcement is SC-016.
- UI strings (labels, navigation, fixed messages) live in one code-level text catalogue to support English in version 1 and later German localization (NFR-5.5). They are not runtime-editable.

## Components and flows

| Component | Responsibilities and data ownership | Business-rule enforcement | Requirement IDs | Status |
| --- | --- | --- | --- | --- |
| Web shell and presentation | Phone-first navigation, desktop layout, forms, cards, charts, badges, Astro moments, accessibility, light/dark mode, reduced motion. Owns no durable business data. | Presentation only; it must not calculate authoritative totals or authorize actions. | NFR-1.1–NFR-1.3, NFR-3.1–NFR-3.7, FR-12.1–FR-12.7 | SUPPORTED |
| Access and profile boundary | Invite request, magic-link callback, session state, profile setup, preferences, role-aware navigation. Owns profiles, group membership, invite settings, acknowledgements, and preferences through Supabase. | Authentication and authorization use the boundaries defined by SC-001–SC-004. | FR-1.1–FR-1.13 | SUPPORTED |
| Activity command and import boundary | Manual activity entry, browser GPX/TCX parsing and activity-type mapping, duplicate warning, edit/delete, imported marker, only-totals visibility. Owns activity command inputs; persisted activity summaries belong to Supabase. | Domain validation and import boundary use SC-002 and SC-005. | FR-2.1–FR-2.18, FR-3.1–FR-3.14 | SUPPORTED (FIT DEFERRED under AQ-6) |
| Training domain | Analysis ranges, training load, trend hints, goals, goal reactions, group totals, challenges, badges, highlights, and Astro selection inputs. Owns no UI state; durable awards and goals belong to Supabase. | Central server-side domain functions; launch values are FR-4.7 and FR-5.13, read from the editable badge catalogue. | FR-4.1–FR-4.24, FR-5.1–FR-5.13, FR-6.1–FR-6.8 | SUPPORTED (tuning DEFERRED under OQ-2) |
| Feed, motivation, and resources | Newest-first feed, cheers, favorites, approved motivation/resources, suggestions, search/filter, broken-link/video flags. Owns no independent copy of activities; content records and member favorites belong to Supabase. | Product visibility and approval behavior is specified by the referenced requirements; security enforcement uses SC-001, SC-008–SC-010. | FR-6.1–FR-8.8, FR-12.1–FR-12.7, NFR-5.4 | SUPPORTED |
| Organizer administration | Content approval/edit/reject, challenge and trek-date management, member management, invite-code regeneration, group health view. | Application and database enforcement follows SC-001, SC-016, SC-018, and SC-019. | FR-1.14–FR-1.15, FR-4.20–FR-4.24, FR-8.4–FR-8.7, FR-10.1–FR-10.7, FR-13.3, FR-13.7 | SUPPORTED |
| Supabase persistence and access policies | Durable relational data, Auth integration, exports, deletion, and aggregate query source. Owns persisted business records. | Access controls use SC-001, SC-013, and SC-018. | FR-1.14, FR-11.1–FR-11.3, NFR-5.7 | SUPPORTED |
| Email and scheduled jobs | Magic-link delivery, opted-in Sunday recap with unsubscribe, recap sent record, daily keep-alive. Does not own training data. | Vercel Cron triggers protected Route Handlers; enforcement is SC-014. | FR-1.2–FR-1.3, FR-9.2–FR-9.4, FR-13.6 | SUPPORTED |
| Analytics and error monitoring | First-party aggregate event counter and Sentry adapter for the events and reports named by the requirements. | Payload and redaction controls are defined by SC-006 and SC-007. | FR-7.16, FR-13.1–FR-13.7 | SUPPORTED |
| PWA shell | Manifest and icons for installation; no offline or push behavior. | No cache or notification subsystem is introduced in version 1. | NFR-4.10 and the developer inputs | SUPPORTED |

### Main data flows and trust boundaries

1. **Join and session:** the browser submits email plus invite code to the application; the application requests a magic link through Supabase Auth/email integration; the callback establishes the session; subsequent reads and commands cross the application boundary.
2. **Manual activity:** the browser submits a validated form to the activity command; the server checks ownership, persists the summary, recalculates affected derived state, and returns the saved activity plus celebration/badge results.
3. **Imported activity:** the browser reads the local file, extracts summary values, discards raw data, and shows an editable form; only the final summary crosses to the server. The server performs duplicate warning logic, persistence, recalculation, and imported tagging.
4. **Group and content reads:** the server assembles the read model from persistence and derived aggregates. Only-totals masking and aggregate visibility follow the product requirements and SC-003.
5. **Weekly recap:** Vercel Cron invokes the protected recap Route Handler with the cron secret; the operation reads opted-in members and their permitted aggregates, renders one Astro message and a nudge, and calls the transactional email provider with an unsubscribe link and an idempotency key. A daily cron call to the read-only keep-alive handler keeps the database active.

```mermaid
flowchart LR
  subgraph B["Browser trust boundary"]
    UI["React / Next.js UI"]
    Import["Local file reader and parser"]
    Charts["Charts, PWA manifest, lazy video"]
    UI --> Charts
    Import --> UI
  end

  subgraph A["Next.js application trust boundary"]
    Access["Access and session boundary"]
    Domain["Domain commands and derived calculations"]
    Content["Content and integration adapters"]
    Events["Allowlisted aggregate events"]
    Access --> Domain
    Domain --> Content
    Domain --> Events
  end

  subgraph S["Supabase region: Frankfurt (eu-central-1)"]
    Auth["Supabase Auth"]
    DB["Postgres data boundary"]
    Auth --> DB
  end

  Email["Resend\neu-west-1"]
  Errors["Sentry\nEU data region"]
  Cron["Vercel Cron\nweekly recap, daily keep-alive"]
  YouTube["YouTube privacy-enhanced embed"]

  UI --> Access
  UI --> Domain
  Import -. "summary DTO" .-> Domain
  Access --> Auth
  Domain --> DB
  Content --> Email
  Content --> YouTube
  Events --> DB
  Cron -- "CRON_SECRET" --> Access
  Domain -. "error adapter" .-> Errors
```

```mermaid
flowchart LR
  File["GPX / TCX file on device, max 20 MB"] --> Parse["Browser DOMParser reader"]
  Parse --> Summary["Editable summary form"]
  Parse -. "device-local discard (SC-005)" .-> Discard["Device-local discard"]
  Summary --> Command["Authenticated activity command"]
  Command --> Store["Supabase activity summary"]
  Store --> Recalc["Analysis, goals, badges, totals"]
  Recalc --> Result["Saved activity and Astro result"]
```

## Dependency rules and open decisions

### Dependency rules

- **DR-1:** Presentation depends on application commands and read models; it must not write Supabase directly or call email, analytics, monitoring, or video providers directly.
- **DR-2:** Application/domain logic owns business rules and invariants. It may depend on persistence and integration interfaces, but it must not depend on React, Next.js rendering details, or vendor SDK types.
- **DR-3:** Persistence owns durable data and access policies. Domain code owns the meaning of derived values; presentation owns formatting, layout, and Astro rendering.
- **DR-4:** Browser import code emits a summary DTO; the protected local-import boundary is defined by SC-005.
- **DR-5:** Vendor-specific code is isolated behind adapters for Supabase, transactional email, error monitoring, YouTube, and chart rendering; the analytics event boundary is a first-party module. Replacing a vendor must not change domain rules or UI contracts.
- **DR-6:** Analytics and error-reporting boundaries are defined by SC-006 and SC-007.
- **DR-7:** Data flow is unidirectional: UI/input → application command → domain rule → persistence/integration → read model/result. No component may synchronously depend on a downstream component that depends back on it; circular dependencies are prohibited.
- **DR-8:** Application and database authorization enforcement is defined by SC-001.
- **DR-9:** Development tooling is pnpm, ESLint, Prettier, Vitest, React Testing Library, Playwright, the Supabase CLI, and GitHub Actions; workflow rules live in `AGENTS.md`. The Supabase CLI owns versioned SQL migrations in `supabase/migrations` and runs a local Supabase stack (Docker) so migrations and row-level policies are tested against real Postgres. It is a development and CI tool only and is not a runtime dependency.

### Open Questions

- **AQ-1 — Server framework baseline:** Next.js 16.x with TypeScript 5.9.x is the accepted baseline; exact patch pins remain implementation work. Status: **ACCEPTED**.
- **AQ-2 — Client framework baseline:** React 19.x as provided by Next.js with TypeScript 5.9.x is the accepted baseline. Status: **ACCEPTED**.
- **AQ-3 — Runtime baseline:** Node.js 24.x is the accepted runtime baseline; Vercel runtime support remains subject to bootstrap verification. Status: **ACCEPTED**.
- **AQ-7 — Supabase package baseline:** `@supabase/supabase-js` 2.117.3 and `@supabase/ssr` 0.12.7 are the accepted baseline; the beta status of `@supabase/ssr` is an accepted upgrade risk. Status: **ACCEPTED**.
- **AQ-4 — Scheduler and alerts:** Vercel Cron, Sundays at 16:00 UTC, calls the protected recap Route Handler; idempotency, no auto-retry, and Sentry email alerts to the Organizer alert address are as described above. Status: **RESOLVED**.
- **AQ-5 — Content source:** Supabase content tables are the runtime source; versioned plain files are add-only seeds; UI strings live in the code-level text catalogue. Status: **RESOLVED**.
- **AQ-6 — Import parser:** first-party `DOMParser` reader for GPX/TCX, 20 MB limit, mapping per FR-3.13. Status: **RESOLVED**. FIT import: **DEFERRED** to a later version; its decoder is chosen when it is taken up. Blocks only FIT import.
- **AQ-8 — Member removal** (Requirements OQ-7, Security OD-008): see FR-1.14–FR-1.15 and SC-018. Status: **RESOLVED**.
- **AQ-9 — Group health privacy** (Requirements OQ-6, Design DQ-5, Security OD-009): see FR-13.7 and SC-019. Status: **RESOLVED**.
- **AQ-10 — Providers** (Requirements OQ-5, Security OD-004): target regions are in Required Architecture Inputs. Pins go in the lockfile; there is a daily keep-alive and a weekly encrypted EU dump. The project owner completes the SC-015 verification record before launch. Status: **RESOLVED**.
- **AQ-11 — Analytics provider:** Plausible is removed (paid, conflicts with NFR-5.3). Analytics uses the first-party aggregate counter in Supabase. Status: **RESOLVED**.

### Cross-domain decisions

- **OD-003 — API/session mechanisms:** Server Actions, Route Handlers, and the Supabase SSR cookie session (`HttpOnly`, `Secure`, `SameSite=Lax`). Status: **RESOLVED**.
- **OD-005:** see AQ-4. Status: **RESOLVED**; SC-014 is ACTIVE.
- **OD-006:** see AQ-5. Status: **RESOLVED**; SC-016 is ACTIVE.
- **OD-007:** see AQ-6. GPX/TCX status: **RESOLVED**; FIT status: **DEFERRED**.
