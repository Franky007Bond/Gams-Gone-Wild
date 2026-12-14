## feat(resources): resource library, suggestions, approvals, and broken-link flags (REQ-015)

Closes #29

**Specification IDs:** FR-8.1 to FR-8.7, FR-10.1 to FR-10.3 (resource part), FR-13.1 (`resource_opened`), NFR-5.4. FR-8.8 (launch content) is REQ-017. Security: SC-001, SC-003, SC-009, SC-010, SC-016. Architecture: AQ-5 (runtime content), DR-1, DR-2, DR-5.
**Blocks on (merged):** REQ-002, REQ-006. **Open decisions:** DEC-003 (no launch content is seeded here; an empty category shows a friendly empty state).

### What this adds

- `/resources`: the library grouped into the six categories of FR-8.1, each entry with title, description, category, and link. Search words and a category filter run on the server. A member can report a broken link with one button and suggest a resource. Organizers also get a "Manage resources" button.
- `/organizer/resources`: Organizer-only. Suggestions to review (edit, approve and publish, or reject), links members reported (open the link, clear the report), the live library (edit, remove with a confirmation), and an add form.
- `src/domain/resources.ts`: categories, the address check (`parseResourceUrl`), search and filter, grouping, suggestion and entry validation. Pure, no React or vendor imports.
- `src/server/resources/*` and `adapters/supabase-resources.ts`: commands, rules, and persistence. Member reads and writes run under the member's session, so the existing row policies apply on top of the explicit filters.
- `ui/resources/*`: the library, the member suggestion form, the Organizer item and add form.
- `text.resources` and `text.resourceAdmin`; `.gw-field select` shares the input styling; a 100% coverage threshold for `src/server/resources/service.ts` (authorization checks).

No migration: the `resources` and `content_flags` tables and their policies from REQ-006 are used as they are.

### Acceptance criteria to tests

| AC                                                                                  | Where it is tested                                                                                                                                                                                                                                                                                                             |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| AC-01 six categories, title, description, category, link                            | `Resources.test.tsx` "AC-01", `resources.test.ts` (categories, grouping), `service.test.ts` "AC-01", `resources-boundary.test.ts` (FR-8.1 names)                                                                                                                                                                               |
| AC-02 search and filter return only matching approved resources                     | `resources.test.ts` "AC-02", `service.test.ts` "AC-02", `Resources.test.tsx` "AC-02" (also: search words never reach the address bar)                                                                                                                                                                                          |
| AC-03 suggestion is pending and absent from live content until approval             | `service.test.ts` "AC-03" (including every Organizer control denied to a Member), `supabase-resources.test.ts` (insert is `pending` with the member as author), `resources-boundary.test.ts` SC-016                                                                                                                            |
| AC-04 broken-link report visible to Organizers, resource stays listed               | `service.test.ts` "AC-04", `Resources.test.tsx` "AC-04", `supabase-resources.test.ts` (service-role flag write, one open flag)                                                                                                                                                                                                 |
| AC-05 malformed schemes, unapproved destinations, and unsafe fetch targets rejected | `resources.test.ts` "AC-05" (javascript, data, file, http, IP in every spelling, localhost, private and reserved names, credentials, ports, control characters), `service.test.ts` "AC-05", `Resources.test.tsx` "AC-05", `resources-boundary.test.ts` SC-009 (no fetch, no redirect, every link built from a checked address) |

### How the rules are met

- **Addresses (SC-009).** Stored and submitted links must be `https`, with a public DNS host name (two or more labels, a letters-only last label, no IP address, no `localhost`, no private or reserved names), no credentials, no custom port, and no whitespace. The fragment is dropped and the checked form is what is stored. The member sees the host name next to the link. The same check runs on the server when reading, in the browser before a link is built, and when the Organizer saves. A stored address that fails the check is left out of the member library and shown as plain text (never a link) to Organizers so they can fix it. Links open in a new tab with `rel="noopener noreferrer"`.
- **No server-side fetch, no redirect.** Nothing in this PR requests or follows a member-supplied address, so there is no fetch target to attack. A static test fails if `fetch`, `redirect`, or a Node network module appears in the resource files.
- **Content writes (SC-016).** The suggestion path can only insert a `pending` row with the member as author. Every Organizer function (add, save, approve, reject, remove, clear report) checks the role in the service before it reads the fields, and the database policies refuse the same writes independently. A Member passing `role`, `status`, or `intent` gets nothing.
- **Output (SC-003, SC-010).** The member model has five fields and no status, author, or approver. The Organizer model has no author or reporter. All text renders as text; a test passes unexpected DOM, HTML, URL, and event-handler keys and checks none reaches the page.
- **Service role (SC-004).** Used only for the open-flag check and the member's flag write, inside the adapter, because members may not read `content_flags`. The reporter is the verified session user.

### Interpretations the owner should check

These are my readings where the specification is silent; none changes specified behavior.

1. **"Check" (FR-8.7).** An Organizer opens the link, and if it is fine clears the report ("Link is fine, clear the report"). There is no automated link checker: FR-10.3 also says links can be "detected by the system", but that needs a server-side fetch of an external address, which SC-009 only allows with an approved destination and which REQ-025 hardens. Do you want that, and if so against which destinations?
2. **"Approved destinations" (SC-009, AC-05).** The specification does not list approved resource hosts. I read it as: a public https host that passes the check above, plus Organizer approval of the specific entry. If you want an allowlist of domains, that needs a decision issue.
3. **Search.** Every search word must appear in the title or description, case-insensitive. The category has its own filter. The words are sent in the request body and never put in a URL, because what a member looks up (an injury, for example) is personal.
4. **Suggestion fields.** Category, title, link, and an optional note (FR-8.4). The description stays empty until an Organizer writes it, because FR-8.2 requires one on every live entry. The approve form starts with the member's note in the description box. Suggesters are not shown to Organizers, only the note.
5. **Flags.** One open flag per resource; a second report while one is open does nothing. Clearing a report is the Organizer's action, not an automatic result of editing the link.
6. **Rejecting** sets `status = rejected` and keeps the row; rejected rows are not listed anywhere.
7. **Counting.** `resource_opened` is counted on each link click through a server action that takes no arguments (no member, no resource). Like `motivation_used`, it can be inflated by a member calling the action repeatedly; rate limiting belongs to REQ-019 or REQ-026.
8. **Limits** of 100 (title), 300 (description, note, link), and 100 (search) characters are PROVISIONAL, like the other text limits.
9. **Where the Organizer queue stops.** This PR covers the resource side of FR-10.1 to FR-10.3 at `/organizer/resources`. Video and quote suggestions, the combined queue, flagged videos, and the Organizer home (`/organizer` has no page yet) belong to REQ-016. Until then, Organizers reach this page from the "Manage resources" button on `/resources`.
10. REQ-014's "Pick a 10-minute activity" button now lands on a real page.

### Not in this PR

- Launch content (FR-8.8, DEC-003, REQ-017): the library is empty until the seed lands.
- Database tests: the existing `rls.db.test.ts` already covers the `resources` and `content_flags` policies; no new policy was added.
- A Playwright flow needs a signed-in session and seeded content, which are not available yet.

### Verification

- Prettier applied to every changed file.
- 134 tests (domain 64, service 38, adapter 18, static boundary 14) pass under a local stand-in runner, together with the existing token, foundation, migration, navigation, and motivation-boundary suites. `Resources.test.tsx` (React Testing Library) was written but could not be run in my sandbox, and neither could `pnpm lint`, `pnpm typecheck`, `pnpm build`, or the coverage threshold. CI is the first real run of those. A filtered `tsc` pass showed no errors in the changed files beyond missing React and Node typings in the sandbox.

### Security checklist (touches analytics and content writes; owner to tick before approval)

- [ ] Only the FR-13.1 event name `resource_opened` is counted, with nothing attached (SC-006)
- [ ] Member and Organizer paths are separate: members cannot approve, edit, remove, or clear flags (SC-016)
- [ ] No server-side fetch or redirect of a member-supplied address; every rendered link comes from a checked address (SC-009)
- [ ] Service role is used only for flags, inside the adapter (SC-004)
- [ ] Library, suggestion, and note text renders as text (SC-010)
