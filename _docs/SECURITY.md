# Security

## Secure-Coding Inputs

- Canonical product, architecture, and design inputs are `_docs/REQUIREMENTS.md`, `_docs/ARCHITECTURE.md`, and `_docs/DESIGN.md`; the path decision is recorded as resolved `OD-001` in `AGENTS.md`.
- The security notes `_docs/Nextjs Security Cheat Sheet.md` and `_docs/React Security Cheat Sheet.md` were read. Existing `SC-###` and `OD-###` IDs in this file are preserved.
- The system handles health-related training data for a small group in Germany; the controls below apply to that context.
- Security-owned requirement mappings are listed below. Product behavior remains in Requirements; this file owns the security control, enforcement, and verification.

## Security-owned requirement mappings

- NFR-4.1 — See SC-015.
- NFR-4.2 — See SC-001.
- NFR-4.3 — See SC-006 and SC-007.
- NFR-4.4 — See SC-003, SC-005, SC-006, and SC-007.
- NFR-4.5 — See SC-017.
- NFR-4.6 — See SC-001 and SC-013.
- NFR-4.7 — See SC-004.
- NFR-4.8 — See SC-006.
- NFR-4.9 — See SC-006.
- FR-13.2 — See SC-006.
- FR-13.5 — See SC-007.
- FR-1.14–FR-1.15 — See SC-018.
- FR-9.3, FR-13.6 — See SC-014.
- FR-13.7 — See SC-019.
- NFR-5.4, FR-12.6 — See SC-016.

## Selected Manicode Prompts

- Corpus root: repository-relative `_docs/` (OD-002). The two cheat sheets below are the complete approved version-1 set.
- Direct selection evidence:
  - **Next.js 16.x — SELECTED:** `_docs/ARCHITECTURE.md` Required Architecture Inputs and AQ-1 confirm the technology and accepted version scope. Prompt/source path: `_docs/Nextjs Security Cheat Sheet.md`.
  - **React 19.x — SELECTED:** `_docs/ARCHITECTURE.md` Required Architecture Inputs and AQ-2 confirm the technology and accepted version scope. Prompt/source path: `_docs/React Security Cheat Sheet.md`.
- Preamble: the task-provided secure-coding authority, applicability, provenance, blocking, and verification instructions; no separate corpus preamble file was found.
- Ordered composition:
  1. Task-provided preamble.
  2. Direct Next.js 16.x prompt: `_docs/Nextjs Security Cheat Sheet.md`.
  3. Direct React 19.x prompt: `_docs/React Security Cheat Sheet.md`.
  4. Transitive parent packs: none (OD-002).

## Secure-Coding Rules

**SC-001 - Authorize protected operations at the server boundary**
- **Status:** ACTIVE
- **Rule:** Admission MUST be invite-only, and protected reads and mutations MUST authenticate the current member and re-check role, group membership, and object ownership at the server-side application boundary; client rendering, hidden controls, and client-supplied identity or role claims MUST NOT authorize an operation.
- **Enforcement:** Server-side application command/read boundary and Supabase row-level policies.
- **Evidence:** `_docs/REQUIREMENTS.md:Scope and actors, FR-2.13, FR-10.7, NFR-4.6`; `_docs/ARCHITECTURE.md:Application API, Authentication and sessions, DR-8`; eligible prompts `_docs/Nextjs Security Cheat Sheet.md` ("Secure Server Actions as endpoints", "Protect Route Handlers and Pages API Routes separately") and `_docs/React Security Cheat Sheet.md` ("Authentication and Authorization").
- **Verification:** Direct calls to each protected command/read as unauthenticated, wrong-role, wrong-group, and wrong-owner callers are denied; an authorized caller succeeds.

**SC-002 - Validate every command input**
- **Status:** ACTIVE
- **Rule:** Every server-side command MUST validate its complete input object as untrusted data and MUST derive authentication, role, group, and ownership context on the server instead of accepting those values as authorization proof.
- **Enforcement:** Application command boundary before domain logic and persistence.
- **Evidence:** `_docs/ARCHITECTURE.md:Application API`; eligible prompt `_docs/Nextjs Security Cheat Sheet.md` ("Secure Server Actions as endpoints").
- **Verification:** Malformed, out-of-domain, missing, and client-forged identity/role inputs are rejected or ignored, while valid inputs use the authenticated server context.

**SC-003 - Return only authorized browser data**
- **Status:** ACTIVE
- **Rule:** Server-side reads and command results MUST return only fields the requesting browser is authorized to receive and the view needs; complete persistence records, session objects, provider secrets, and unrelated private fields MUST NOT cross the browser boundary.
- **Enforcement:** Server read models, command return values, and the server/browser serialization boundary.
- **Evidence:** `_docs/REQUIREMENTS.md:NFR-4.7, FR-13.2, FR-13.5`; `_docs/ARCHITECTURE.md:Application API, Main data flows`; eligible prompts `_docs/Nextjs Security Cheat Sheet.md` ("Return only data that the browser is authorized to receive") and `_docs/React Security Cheat Sheet.md` ("Shape Data Explicitly at the Server/Client Boundary").
- **Verification:** Inspect rendered HTML, browser payloads, and command/read responses for secrets, raw imports, training data outside the authorized view, and fields not required by the receiving view; none are present.

**SC-004 - Keep secrets and session material server-only**
- **Status:** ACTIVE
- **Rule:** Auth tokens, provider secrets, service-role credentials, and other non-public configuration MUST NOT be serialized into browser-delivered code, markup, component props, URLs, or client storage.
- **Enforcement:** Authentication/session integration, server configuration boundary, build output, and browser data boundary.
- **Evidence:** `_docs/REQUIREMENTS.md:NFR-4.7`; `_docs/ARCHITECTURE.md:Authentication and sessions`; eligible prompts `_docs/Nextjs Security Cheat Sheet.md` ("Do not send secrets to Client Components", "Prefix an environment variable with `NEXT_PUBLIC_` only when its value is intentionally public") and `_docs/React Security Cheat Sheet.md` ("Do Not Expose Secrets Through Environment Variables", "Keep Sensitive Data Out of URLs").
- **Verification:** Browser bundles, rendered payloads, network responses, URLs, and client storage contain no secret, service-role credential, or session token.

**SC-005 - Preserve the local import boundary**
- **Status:** ACTIVE
- **Rule:** Browser import code MUST send only the edited supported summary values plus member-entered effort and notes to the server. It MUST NOT send GPS tracks, heart-rate data, or other raw imported data to server commands, analytics, monitoring, or email. The reader MUST refuse files over 20 MB, MUST parse with `DOMParser` as `application/xml` into a detached document that is never inserted into the page, and MUST read only the FR-3.2 values and the FR-3.13 activity label.
- **Enforcement:** Browser file reader/parser, editable summary DTO, activity command, analytics boundary, monitoring adapter, and email adapter.
- **Evidence:** `_docs/REQUIREMENTS.md:FR-2.7, FR-3.2-FR-3.14`; `_docs/ARCHITECTURE.md` Device import boundary, AQ-6; eligible prompt `_docs/Nextjs Security Cheat Sheet.md` ("Validate all arguments as untrusted input") and `_docs/React Security Cheat Sheet.md` ("Minimize Sensitive Data in Component State and Props").
- **Verification:** Import a fixture containing a GPS track, heart-rate samples, and extra raw fields, then inspect every outbound request and emitted telemetry; only the edited summary, effort, and notes cross the device boundary. A file over 20 MB and a fixture containing script or entity markup are refused or yield only numeric values, and nothing from them is inserted into the page.

**SC-006 - Enforce the analytics allowlist**
- **Status:** ACTIVE
- **Rule:** Analytics MUST count only the FR-13.1 allowlisted events. The first-party counter table MUST hold only event name, day, and count, and MUST NOT store a user ID, cookie, health value, raw imported data, or per-person viewing history. Only the server-side event boundary may write it; members MUST NOT read it, and Organizers read only aggregates. The privacy note MUST disclose this behavior.
- **Enforcement:** Single server-side analytics event boundary, Supabase counter table, and row-level policies.
- **Evidence:** `_docs/REQUIREMENTS.md:FR-7.16, FR-13.1-FR-13.2, NFR-4.3, NFR-4.8-NFR-4.9`; `_docs/ARCHITECTURE.md` AQ-11, DR-6; eligible prompt `_docs/Nextjs Security Cheat Sheet.md` ("Return only data that the browser is authorized to receive").
- **Verification:** Each event is counted only when its name is on the allowlist; extra fields are rejected; the table schema has no identity or health column; direct member writes and reads of the table are denied; no analytics cookie is set.

**SC-007 - Redact error and import-error reports**
- **Status:** ACTIVE
- **Rule:** Crash and import-error reports MUST contain no training data or personal details beyond the permitted anonymous identifier.
- **Enforcement:** Error boundary, import-error handling, and Sentry adapter.
- **Evidence:** `_docs/REQUIREMENTS.md:FR-13.4-FR-13.6, NFR-4.3, NFR-4.9`; `_docs/ARCHITECTURE.md:Content, charts, PWA, and external services; DR-6`; eligible prompt `_docs/Nextjs Security Cheat Sheet.md` ("Return only data that the browser is authorized to receive").
- **Verification:** Trigger representative crashes and import failures and inspect submitted reports; no activity values, raw files, health values, names, email addresses, or other personal details beyond the anonymous identifier are present.

**SC-008 - Gate external video loading**
- **Status:** ACTIVE
- **Rule:** Motivation video embeds MUST use the approved privacy-enhanced mode and MUST NOT load until the member explicitly taps play.
- **Enforcement:** Motivation video component and browser network boundary.
- **Evidence:** `_docs/REQUIREMENTS.md:FR-7.11-FR-7.13`; `_docs/ARCHITECTURE.md:Content, charts, PWA, and external services`; eligible prompt `_docs/React Security Cheat Sheet.md` ("Validate URLs Before Rendering").
- **Verification:** Before a play action, no video request or embed resource is loaded; after the play action, the request uses the approved privacy-enhanced destination and only an approved video link.

**SC-009 - Validate external URLs before use**
- **Status:** ACTIVE
- **Rule:** Member-supplied and stored resource or video URLs MUST be validated for the intended URL context and approved destination before rendering, embedding, redirecting, or server-side fetching; arbitrary schemes, destinations, and server fetch targets MUST NOT be accepted.
- **Enforcement:** Resource suggestion/approval flow, link renderer, video loader, redirect boundary, and any server-side fetch boundary.
- **Evidence:** `_docs/REQUIREMENTS.md:FR-7.11-FR-7.15, FR-8.2-FR-8.7`; eligible prompts `_docs/Nextjs Security Cheat Sheet.md` ("Resolve external rewrite hosts from a fixed allowlist", "Do not let untrusted captures select the scheme or authority") and `_docs/React Security Cheat Sheet.md` ("Validate URLs Before Rendering", "Validate User Input Before Server-Side Fetch Calls").
- **Verification:** Invalid schemes, unapproved destinations, malformed URLs, and attacker-controlled redirect or fetch inputs are rejected before use; approved links render only in their intended context.

**SC-010 - Render untrusted content safely**
- **Status:** ACTIVE
- **Rule:** User-entered notes, suggestions, approved content, and other untrusted strings MUST render as text by default; any raw-HTML path MUST sanitize before rendering, and direct HTML insertion or DOM markup parsing MUST NOT receive unsanitized input. The only permitted exception is the SC-005 import reader. It parses XML into a detached document only to extract numeric summary values and the activity label, and never inserts that document or its strings as markup.
- **Enforcement:** React components for activities, feed, motivation, resources, Astro content, and any raw-HTML escape hatch.
- **Evidence:** `_docs/REQUIREMENTS.md:FR-2.9, FR-7.14-FR-7.15, FR-8.4-FR-8.5, FR-12.6`; eligible prompt `_docs/React Security Cheat Sheet.md` ("Avoid Unsafe HTML Injection with dangerouslySetInnerHTML", "Avoid Direct DOM Manipulation").
- **Verification:** Render strings containing markup and event-handler text through every affected view; they remain text, and any approved raw-HTML path rejects or sanitizes unsafe markup before the browser parses it.

**SC-011 - Do not spread untrusted props**
- **Status:** ACTIVE
- **Rule:** Untrusted objects MUST NOT be spread into React elements or forwarded as unfiltered component props; components MUST pass explicit props or a component-specific allowlist.
- **Enforcement:** React components receiving query, API, persisted-content, or member-entered objects.
- **Evidence:** `_docs/ARCHITECTURE.md:Overall shape, Components and flows`; eligible prompt `_docs/React Security Cheat Sheet.md` ("Avoid Prop Injection via Spread Syntax").
- **Verification:** A test object containing unexpected DOM, URL, HTML, and event-handler keys cannot cause those keys to reach rendered elements or downstream components.

**SC-012 - Keep sensitive values out of URLs**
- **Status:** ACTIVE
- **Rule:** Authentication material, sensitive training or health values, and other private member data MUST NOT be placed in routes, query strings, fragments, redirects, or browser history.
- **Enforcement:** Navigation, export/delete flows, authentication callback handling, and server/client data boundary.
- **Evidence:** `_docs/REQUIREMENTS.md:NFR-4.4, NFR-4.7, FR-13.2, FR-13.5`; eligible prompt `_docs/React Security Cheat Sheet.md` ("Keep Sensitive Data Out of URLs") and `_docs/Nextjs Security Cheat Sheet.md` ("Return only data that the browser is authorized to receive").
- **Verification:** Exercise authentication, export, activity, and error flows and inspect the address bar, browser history, referrers, and request URLs; no private value appears.

**SC-013 - Scope export and deletion to the current member**
- **Status:** ACTIVE
- **Rule:** Member export and self-service deletion MUST authorize the current member on the server and MUST operate only on that member's permitted data; client-provided member identifiers MUST NOT widen the scope.
- **Enforcement:** Export and account-deletion commands plus persistence access policies.
- **Evidence:** `_docs/REQUIREMENTS.md:FR-11.1-FR-11.3, NFR-4.6`; `_docs/ARCHITECTURE.md:Persistence and derived data, Components and flows`; eligible prompts `_docs/Nextjs Security Cheat Sheet.md` ("Secure Server Actions as endpoints") and `_docs/React Security Cheat Sheet.md` ("Authentication and Authorization").
- **Verification:** Direct export and deletion requests for another member's identifier are denied or remain scoped to the current member; an authorized self-request returns/deletes only the documented member-owned records.

**SC-017 - Use encrypted connections**
- **Status:** ACTIVE
- **Rule:** Connections carrying application data MUST use encrypted transport; insecure transport MUST NOT be accepted for production application, authentication, persistence, email, analytics, monitoring, or provider traffic.
- **Enforcement:** Deployment transport configuration, provider adapters, and browser security policy.
- **Evidence:** Requirements NFR-4.5; architecture provider boundaries and deployment configuration.
- **Verification:** Inspect production transport and provider configurations and exercise each external integration; no in-scope application or provider request uses insecure transport.

**SC-014 - Protect scheduled-job triggers**
- **Status:** ACTIVE
- **Rule:** The weekly-recap and keep-alive Route Handlers MUST reject any request without a valid `Authorization: Bearer` `CRON_SECRET`, compared in constant time; `CRON_SECRET` is server-only (SC-004). The recap MUST be idempotent per member per ISO week through a persisted sent record and a matching Resend idempotency key. It MUST email each opted-in member only that member's own aggregates, and MUST NOT retry automatically. Failures MUST be reported through the SC-007 Sentry adapter, which alerts the configured Organizer alert address. The keep-alive handler MUST be read-only.
- **Enforcement:** Scheduled-job Route Handlers, recap sent record, Resend adapter, Sentry adapter, and Vercel Cron configuration.
- **Evidence:** `_docs/REQUIREMENTS.md:FR-9.2-FR-9.4, FR-13.6`; `_docs/ARCHITECTURE.md` AQ-4, OD-005; eligible prompt `_docs/Nextjs Security Cheat Sheet.md` ("Protect Route Handlers and Pages API Routes separately").
- **Verification:** Requests without the secret, or with a wrong one, are rejected without side effects. Invoking the recap twice for the same week sends each member at most one email. A forced send failure produces a redacted Sentry event and an alert to the configured address. A recap contains no other member's data. The keep-alive call changes no data.

**SC-015 - Gate launch on verified providers**
- **Status:** ACTIVE
- **Rule:** Production MUST NOT launch until the project owner has completed the provider verification record below with dated evidence. The record must show: Supabase `eu-central-1`, Vercel functions `fra1`, Resend `eu-west-1`, and Sentry EU data region; exact SDK versions pinned in the pnpm lockfile; the daily keep-alive job active; a weekly encrypted EU database dump in place; and current free-tier and email limits recorded. A provider outside the EU MUST NOT receive application data.
- **Enforcement:** Launch gate signed by the project owner (`AGENTS.md`), provider configuration, and lockfile.
- **Evidence:** `_docs/REQUIREMENTS.md:NFR-4.1, NFR-4.5, NFR-5.3`; `_docs/ARCHITECTURE.md` Required Architecture Inputs, AQ-10.
- **Verification:** Every row of the provider verification record has a verified value and date that match the targets; any mismatch blocks launch.

**SC-016 - Restrict runtime content writes**
- **Status:** ACTIVE
- **Rule:** Only Organizers MAY create, edit, approve, or remove Astro lines, badge catalogue entries, resources, and motivation items, enforced at the server boundary and by row-level policies. Member suggestions MUST be stored as pending and MUST NOT appear in live content until approved. Badge catalogue values MUST be validated as in-range numbers on write. Seeding from versioned plain files MUST run server-side only at setup or deploy, MUST be add-only, and MUST NOT overwrite existing rows. Content renders per SC-010.
- **Enforcement:** Content Server Actions, Supabase content tables and row-level policies, and the seed script.
- **Evidence:** `_docs/REQUIREMENTS.md:NFR-5.4, FR-7.15, FR-8.5, FR-10.1-FR-10.2, FR-12.6`; `_docs/ARCHITECTURE.md` AQ-5, OD-006; eligible prompt `_docs/Nextjs Security Cheat Sheet.md` ("Secure Server Actions as endpoints").
- **Verification:** Member and unauthenticated content writes are denied; pending suggestions are absent from live reads; out-of-range badge values are rejected; re-running the seed after an Organizer edit leaves the edit unchanged and only adds new items.

**SC-018 - Authorize and complete member removal**
- **Status:** ACTIVE
- **Rule:** Only an Organizer MAY remove a member, authorized on the server per SC-001. Removal MUST delete the member's Auth user, so existing sessions stop working immediately, and MUST delete their profile, activities, goals, favorites, and cheers. It MUST keep earned group badges and MUST strip attribution from that member's approved suggestions.
- **Enforcement:** Organizer removal Server Action using the server-only Supabase admin client, and row-level policies.
- **Evidence:** `_docs/REQUIREMENTS.md:FR-1.13-FR-1.15`; `_docs/ARCHITECTURE.md` Authentication and sessions, AQ-8.
- **Verification:** A member cannot call removal. After an Organizer removal, the removed member's existing session is rejected and none of their member-owned records remain. Group totals reflect the deletion. Group badges are unchanged. Approved suggestions show no attribution.

**SC-019 - Suppress small inactive counts on the server**
- **Status:** ACTIVE
- **Rule:** The inactive-member count MUST be computed and bucketed on the server, returning the exact number only when it is 3 or more and otherwise "fewer than 3". The raw count and any member identity MUST NOT reach the browser, and the group health view MUST remain Organizer-only.
- **Enforcement:** Group health read model and SC-003 serialization boundary.
- **Evidence:** `_docs/REQUIREMENTS.md:FR-10.6-FR-10.7, FR-13.3, FR-13.7`; `_docs/ARCHITECTURE.md` AQ-9.
- **Verification:** With 0, 1, and 2 inactive members the response contains only "fewer than 3"; with 3 or more it contains the number; members are denied the view.

**SC-020 - Protect the repository and supply chain**
- **Status:** ACTIVE
- **Rule:** `main` MUST be protected. Merges MUST go through a pull request with green CI, which includes `pnpm audit --audit-level=high` and a secret scan, and with the project owner's approval. Dependencies MUST be pinned by the pnpm lockfile. The coding agent MUST use its own GitHub account, which MUST NOT be able to approve, merge, or change branch protection.
- **Enforcement:** GitHub branch protection, `CODEOWNERS`, GitHub Actions, and agent account permissions (`AGENTS.md`).
- **Evidence:** `AGENTS.md` Workflow; SC-004.
- **Verification:** A push to `main`, a merge with failing CI, a merge without owner approval, and an approval or merge attempted by the agent account are all rejected; a committed test secret fails the secret scan.

## Provider verification record

Completed by the project owner before launch (SC-015). Rows stay pending until verified. A verified value starts with its date (`YYYY-MM-DD`) and names what was checked: a region row names the region, the Sentry row `de.sentry.io`, the keep-alive row the job, the Backups row that the dump is encrypted and where in the EU it is stored, and the free-tier row Vercel, Supabase, Resend, and Sentry. `pnpm launch:check` reads this table and the launch gate below and fails while anything blocks launch.

| Item | Target | Verified value and date |
| --- | --- | --- |
| Supabase region | `eu-central-1` | 2026-12-19 eu-central-1 (Frankfurt), confirmed by owner |
| Vercel function region | `fra1` | 2026-12-19 fra1 (Frankfurt), confirmed by owner |
| Resend region | `eu-west-1` | 2026-12-19 eu-west-1 (Ireland), confirmed by owner |
| Sentry data region | EU (`de.sentry.io`) | 2026-12-19 de.sentry.io, SENTRY_DSN host is *.de.sentry.io, confirmed by owner |
| SDK pins | Exact versions in pnpm lockfile | 2026-12-19 pnpm-lock.yaml pins resend 6.44.0, @supabase/supabase-js 2.117.3, @supabase/ssr 0.12.7 with integrity hashes; CI installs with --frozen-lockfile |
| Supabase inactivity pause | Daily keep-alive cron active | 2026-12-19 keep-alive job `/api/cron/keep-alive` active in Vercel Cron Jobs, confirmed by owner |
| Backups | Weekly encrypted dump stored in EU | 2026-12-19 weekly dump is encrypted with age on the owner's machine (`scripts/backup/backup.sh`) and stored in the owner's OneDrive, data location EU; newest 4 kept; restore test passed (`scripts/backup/restore-test.sh`); confirmed by owner |
| Free-tier limits | Recorded for Vercel, Supabase, Resend, Sentry | 2026-12-19 Vercel: 100 GB data transfer, 1,000,000 function invocations, 1,000,000 CDN requests, 100 deployments/day. Supabase: 0.5 GB database, 5 GB egress, 50,000 MAU, 1 GB storage, 200 realtime connections. Resend: 100 emails/day, 3,000/month, 3 verified domains. Sentry: 5,000 errors/month, 1 GB attachments, 1 uptime monitor, 1 cron monitor. Read from the provider dashboards by owner |
| Email limits | Resend about 3,000/month and 100/day sufficient for 30 members | 2026-12-19 Resend limits checked, sufficient for 30 members, confirmed by owner |

## Launch gate

Signed by the project owner (`AGENTS.md`). Production launch stays blocked while any row is Pending. A row is Done only with the owner's sign-off date (`YYYY-MM-DD`).

| Item | Status | Signed (owner, date) |
| --- | --- | --- |
| Provider verification record complete (SC-015) | Done | Frank Merwerth, 2026-12-20 |
| Privacy note approved (OD-010) | Done | Frank Merwerth, 2026-12-16 |
| Launch content present (FR-7.17, FR-8.8) | Done | Frank Merwerth, 2026-12-19 |
| Pre-launch fact check done (OQ-3) | Done | Frank Merwerth, 2026-12-20 |
| Owner sign-off | Done | Frank Merwerth, 2026-12-20 |

## Open Security Decisions

None.

## Resolved security decisions

- **OD-010** — Privacy-note legal content: approved by the project owner on 2026-12-16 (DEC-002, #12). The approved text is `_docs/PRIVACY_NOTICE.md`; `src/ui/text.ts` repeats it and a test keeps both identical, so change the document first, then the copy, and re-approve. Training data is health-related, so the note asks for explicit consent; account deletion withdraws it. Its export and deletion line was reworded from "Once available" to "In Settings you can:" when REQ-018 shipped (re-approval pending).
- **DEC-005 (OQ-10, NFR-5.7)** — Post-trek: the application stays available after the trek on 23 July 2027, with no shutdown or read-only mode. Data is kept until the member deletes the account or an Organizer removes the member (as the privacy notice says). Owner decision, 2026-12-16.

- **OD-001** — Canonical paths: see `AGENTS.md`.
- **OD-002** — Corpus: the two `_docs/` cheat sheets are complete for version 1, with no parent packs. Owner: project owner, who re-evaluates the rules if further packs are adopted.
- **OD-003** — API/session: see Architecture OD-003.
- **OD-004** — Providers: see Architecture AQ-10. Owner: project owner. Enforced by SC-015.
- **OD-005** — Scheduler and alerts: see Architecture AQ-4. Enforced by SC-014.
- **OD-006** — Content source: see Architecture AQ-5. Enforced by SC-016.
- **OD-007** — Import parser: see Architecture AQ-6 and SC-005. FIT remains **DEFERRED** under AQ-6.
- **OD-008** — Member removal (Requirements OQ-7): see FR-1.14 and SC-018.
- **OD-009** — Group health privacy (Requirements OQ-6, Design DQ-5): see FR-13.7 and SC-019.

