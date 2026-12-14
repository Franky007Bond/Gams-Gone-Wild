## REQ-009: Import review, duplicate detection, and safe failure UX

Closes #31. Builds on REQ-007 (#19, activity commands) and REQ-008 (#20, merged as #56, browser reader).

**Specification IDs:** FR-3.1, FR-3.5–FR-3.10, FR-3.14, FR-2.14, FR-2.16; SC-002, SC-003, SC-005, SC-010 (SC-007 untouched, see below).

### What changed

- `/log` now offers a file picker with drag-and-drop, a Garmin export help card (FR-3.9), and the existing manual form (`src/ui/import/ImportFlow.tsx`).
- A picked file goes through `readImportFile` (REQ-008). On success the extracted date, type, duration, distance, and ascent fill the existing `ActivityForm`, all editable; "More details" is opened so distance and ascent are visible. Values the file lacks are listed in a notice and left empty.
- Unusable, oversized, or unparseable files show a fixed Astro message (text keyed by failure code, never file content) with the manual form directly below.
- Saving uses a new server action `saveImportedActivityAction` → `submitImportedActivity` → `createImportedActivity`. The imported marker is set on the server, never read from the input (FR-2.14). Effort and notes follow the existing manual rules; missing effort counts as 5 and is marked estimated (FR-2.16).
- Duplicate warning (FR-3.10): `isPossibleDuplicate` (`src/domain/duplicates.ts`) compares date, duration, and distance against the signed-in member's own activities only. A match returns `possible_duplicate` without storing; the form shows the warning and a "Save anyway" button that resubmits with `confirmDuplicate=yes`. Manual saves are unchanged.
- `ActivityFormState` is untouched; a new `ImportFormState` adds the warning status. The log and edit actions now accept `ImportFormState` as their ignored previous-state argument.

### Acceptance criteria → tests

| AC    | Tests                                                                                                                                     |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| AC-01 | `ImportFlow.test.tsx` "AC-01 shows the extracted…"; `import-service.test.ts` "AC-01 …"                                                    |
| AC-02 | `ImportFlow.test.tsx` "AC-02 …"; `import-service.test.ts` "AC-02 …"                                                                       |
| AC-03 | `duplicates.test.ts`; `import-service.test.ts` "AC-03 …"; `ImportFlow.test.tsx` "AC-03 …"                                                 |
| AC-04 | `ImportFlow.test.tsx` "AC-04 …" (including no `fetch`/`sendBeacon`, and only supported form keys, with no track name or heart-rate value) |

Security tests: another member's matching activity neither triggers nor reveals a warning; invalid numbers and control characters are rejected with nothing stored; a forged `userId`/`imported` input is ignored.

### Decisions for the owner (not resolved in code)

1. **Missing distance in the duplicate rule.** FR-3.10 is silent on how a missing distance compares. Provisional: two activities that both have no distance count as the same distance (errs toward a warning the member can dismiss). Marked PROVISIONAL in `duplicates.ts`. Needs a decision issue if you want different behavior.
2. **Warning timing.** The check runs on save, using the final edited values, so the warning always reflects what would be stored. It does not appear before the member edits anything.
3. **`import_error` counter and failed-import alerts (FR-13.1, FR-13.4, FR-13.6, SC-006, SC-007).** No server-side event boundary or Sentry adapter exists yet, so nothing is emitted. The reader and UI send nothing on failure, which satisfies "sends no raw file data". Wiring the counter and alert belongs with the analytics/monitoring requirement.
4. **Garmin steps** follow FR-3.9 verbatim. They still need the owner's check against the live site (OQ-3 / DEC-003, blocks launch only).

### Verification

Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, and Playwright in CI. The author's sandbox could not run vitest, tsc, ESLint, or RTL (no registry access), so the pure tests (`duplicates.test.ts`, `import-service.test.ts`, existing `service.test.ts`) were run under a small shim and passed; the React tests were written but not executed. Please read CI results for `ImportFlow.test.tsx` first.

### Security checklist (import reader, owner to tick)

- [ ] Only edited summary values, effort, and notes reach the server (SC-005)
- [ ] No raw file data in requests, analytics, monitoring, or email
- [ ] Imported marker and owner set server-side only (SC-002)
- [ ] Duplicate check scoped to the member's own data (SC-001, SC-003)
- [ ] File-derived strings never rendered; messages come from fixed text (SC-010)
