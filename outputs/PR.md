## feat(organizer): Organizer home, video and quote queue, trek date, and group health (REQ-016)

Closes #30

**Specification IDs:** FR-9.5 to FR-9.8, FR-10.1 to FR-10.7, FR-13.3, FR-13.7. Security: SC-001, SC-003, SC-016, SC-019. Architecture: AQ-5, AQ-9, DR-1, DR-2, DR-5.
**Blocks on (merged):** REQ-005, REQ-006, REQ-012, REQ-015. **Open decisions:** DEC-003 (launch content; nothing is seeded here).

### What this adds

REQ-005, REQ-012, and REQ-015 already built the member list and invite code, the group challenge, and the resource queue. This PR adds what was still missing and ties it together.

- `/organizer`: the Organizer home that the sidebar link already pointed to. It shows how many videos, quotes, and links wait for review and how many reported videos and links there are, and links to every Organizer tool.
- `/organizer/suggestions`: pending video and quote suggestions (edit, approve and publish, or reject) and videos members reported (watch on YouTube, clear the report, or remove with a confirmation).
- `/organizer/trek`: set or clear the trek start date. An empty field removes it.
- Home screen: a trek countdown card (weeks to go, days in the last week) that appears only when a date is set and has not passed.
- `/organizer/health`: the anonymous group overview of FR-13.3. Members active this week, sessions and hours this week and in total, members with no session for 14 days or more, pending and reported content. No names.
- `supabase/migrations/20261217000001_group_health.sql`: `public.group_health(week_start, week_end, inactive_since)`.
- New code: `domain/{health,trek,motivation-admin}.ts`, `server/organizer/*`, `server/trek/*`, `adapters/supabase-{organizer,trek}.ts`, `ui/organizer/*`, `ui/trek/CountdownCard.tsx`, `text.organizerConsole`, `text.suggestionQueue`, `text.trekDate`, `text.countdown`, `text.groupHealth`.
- Coverage: 100% thresholds for `server/organizer/service.ts`, `server/trek/service.ts`, and `domain/health.ts` (authorization checks and small-count suppression).

The members page, challenge page, and resources page are unchanged.

### Acceptance criteria to tests

| AC                                                                         | Where it is tested                                                                                                                                                                                                                                                                                                                                    |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-01 approve, edit, reject change pending and live state; attributable    | `organizer/service.test.ts` "AC-01" (approval sets the reviewer, an edit sets none, invalid edit stores nothing, reject records the reviewer), `Organizer.test.tsx` "AC-01", `organizer-boundary.test.ts` SC-016 (one write, only a pending item). Resources: REQ-015 tests.                                                                          |
| AC-02 a Member calling any Organizer control directly is denied            | `organizer/service.test.ts` "AC-02" (every change, the queue, the home, and health: denied, and no store method reached), `trek/service.test.ts` "AC-02", `tests/db/health.db.test.ts` and `tests/db/trek.db.test.ts` (database refuses a Member and anon), `organizer-boundary.test.ts` SC-001 (role check first, every command verifies the member) |
| AC-03 valid trek date gives a countdown; none hides it; no route targets   | `trek.test.ts`, `trek/service.test.ts` "AC-03", `Organizer.test.tsx` (countdown card, form has no route/distance/ascent field), `organizer-boundary.test.ts` FR-9.8, `tests/db/trek.db.test.ts` (member reads the date through `group_info`, never the invite code)                                                                                   |
| AC-04 health shows anonymous counts and content; no names, no small counts | `health.test.ts`, `organizer/service.test.ts` "AC-04" (0, 1, 2 give "fewer than 3"; 3 and more give the number; no name in the response), `tests/migrations.test.ts` REQ-016, `tests/db/health.db.test.ts`, `organizer-boundary.test.ts` SC-019 and FR-10.6, `Organizer.test.tsx`                                                                     |
| AC-05 ending or replacing a challenge updates active state and history     | Already built and tested in REQ-012 (`challenges/service.test.ts` "AC-04 starting another replaces the active one and keeps it in the history", `tests/db/challenges.db.test.ts`). This PR adds the link from the Organizer home and changes nothing in the challenge code.                                                                           |

### How the rules are met

- **Role check on every call (SC-001, SC-016).** Each Organizer function reads the role first and returns "forbidden" before it reads a form field or touches data. A Member sending invalid fields learns nothing about what would have been valid. A static test checks the order, and that no UI component decides who may act.
- **Group health (SC-019, FR-10.7).** `group_health` is `security definer` with an empty `search_path`, raises `42501` unless `private.is_organizer()`, and returns seven counts: no user id, no name. The exact inactive count goes from the database to the server only. `toGroupHealthView` turns 0, 1, and 2 into `{ kind: "fewer_than_3" }` before a view exists, and the page and cards never receive the raw figures (a static test checks that neither type nor name appears there).
- **Approval is one write (SC-016).** `status`, `reviewed_by`, and `approved_at` are set together, only on a row that is still pending; an edit without approval only touches an approved row. The Organizer is the reviewer; the suggester is not shown to Organizers.
- **Edits follow the member rules.** An edit runs through the REQ-014 `parseSuggestion`, so an Organizer cannot store a video link or a quote a member could not have suggested (SC-009). The watch link is rebuilt from the video id, opens with `rel="noopener noreferrer"`, and nothing is fetched.
- **No service role (SC-004).** The new adapters run entirely under the Organizer's own session, so row policies apply on top of the explicit filters. A static test fails if either imports the admin client.
- **Trek date (SC-003).** Members read the date through the existing `group_info` view, which has no invite code. Only an Organizer can update `group_settings` (existing policy); the DB test checks that a Member's update changes nothing.

### Interpretations the owner should check

These are my readings where the specification is silent; none changes specified behavior.

1. **"Inactive" (FR-13.3).** A member whose last session was at least 14 days ago, or who has none. A member who joined 3 days ago and has not logged yet is counted. The specification does not say whether new members count; the 14-day window starting at joining is the alternative. PROVISIONAL, noted in the migration.
2. **"Today" is the server's UTC date**, like the feed and activity code. Around midnight in Germany the week and the 14-day cut-off are an hour or two off the Berlin calendar. A shared Berlin-date helper would fix this for all features at once; I did not change it here.
3. **Trek date limits.** Any real calendar date is accepted; there is no earliest or latest day. When the date has passed, the countdown is hidden instead of showing a negative number.
4. **Countdown wording.** "N weeks to go" while a week or more is left, "N days to go" in the last week, "Trek day is here!" on the day. FR-9.6 asks for Astro pep talks; the card shows one fixed line from the text catalogue until REQ-017 supplies the `countdown` Astro lines and the no-repeat rule (FR-12.4).
5. **Trek date has its own page** (`/organizer/trek`) instead of sitting on the members page, to leave REQ-005's page alone. Moving it there is a small change if you prefer.
6. **The "combined queue" (FR-10.1).** The Organizer home shows all four counts together; videos and quotes are reviewed on `/organizer/suggestions` and links on `/organizer/resources`, because the two kinds have different fields. Say if you want them on one page.
7. **Edited suggestions keep their mood tags.** Suggested items have none, so an approved video or quote enters the random pool but is not mood-matched (FR-7.5) until content editing for motivation items exists (FR-12.6, not in this requirement's list).
8. **Removing a reported video** deletes the row and, by cascade, its flags and members' favorites of it. Quotes are not removable here. Rejected suggestions stay in the table and are not listed.
9. **System-detected flags (FR-10.3).** The queue lists any open flag, whatever its source. Nothing in the app raises a system-detected flag for videos or links yet (no automatic checker, see REQ-015 notes), so only member reports appear for now.
10. **Group health scope.** This page has the FR-13.3 counts and the content queue. The usage-analytics side of FR-10.7 (page views, events, import errors) is REQ-019. Counts include Organizers as members.
11. **Hours** are minutes divided by 60, rounded to one decimal.

### Not in this PR

- Usage analytics dashboard (REQ-019), launch content (DEC-003, REQ-017), Astro pep-talk selection (REQ-017).
- A Playwright flow for the Organizer console: it needs a signed-in Organizer and seeded data, which are not available yet.

### Deploy note

One new migration. Apply it to the hosted Supabase project the same way as the earlier ones before the health page is opened there; until then the page shows its friendly "could not load" message.

### Verification

- Prettier applied to every changed file.
- 104 tests (domain 39, service 36, static boundary 13, migration checks 16 of which one is new) pass under a local stand-in runner. `Organizer.test.tsx` (React Testing Library) and the two database tests (`health.db.test.ts`, `trek.db.test.ts`) were written but could not be run in my sandbox, and neither could `pnpm lint`, `pnpm typecheck`, `pnpm build`, or the coverage thresholds. CI is the first real run of those. A filtered `tsc` pass showed no errors in the changed files beyond the missing React and Node typings in the sandbox.

### Security checklist (touches access policies, a new database function, and Organizer-only data; owner to tick before approval)

- [ ] `group_health` refuses everyone but an Organizer and returns counts only, no member identity (SC-001, SC-019)
- [ ] The inactive count is bucketed on the server; the browser never receives a number below 3 (SC-019)
- [ ] Every Organizer function checks the role before reading input or data; Members are denied (SC-001, SC-016)
- [ ] Approval is a single write that sets the reviewer, and member suggestions stay pending until then (SC-016)
- [ ] Members read only the trek date, never the invite code (SC-003)
- [ ] No service-role client in the new adapters (SC-004)
- [ ] Suggested text renders as text, and the only link is rebuilt from a YouTube video id (SC-009, SC-010)
