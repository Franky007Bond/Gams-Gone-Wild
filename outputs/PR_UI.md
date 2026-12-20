## UI polish: Progress page, Home layout, badge celebration

Progress page fixes, a two-column Home on wide screens, and a celebration (confetti and a large badge) when a member earns a badge.

### What changed

**Progress page**

- Range filter (7 days / 4 weeks / since the start): removed the list bullets and indent, and centred the buttons so the boxes and their text line up (`.gw-chips` in `globals.css`).
- Bar charts: each value is printed above its bar (`BarSeriesChart.tsx`, Recharts `LabelList`). The separate value line under each chart and its `.gw-chart-values` style are gone. The chart's `aria-label` still lists every value.
- Weekly bar labels: "4 weeks" shows the full week, for example `14–20 Dec` (`28 Dec – 3 Jan` across months). "Since the start" cuts the label to first activity until today. `AnalysisView` now carries `today` (`training.ts`) so the last bar ends today. New helpers `formatDateRange` and `addDaysIso` in `ui/format.ts`. The 7-day view is unchanged (`Mon 14`).

**Home**

- "Your week" (goals) and "Group challenge" sit side by side from 1100 px wide (`.gw-pair`), stacked below that. Each keeps its own loading-error message.

**Badge celebration**

- New `BadgeCelebration`: a large badge card (icon, name, "The whole group earned" for group badges) plus a confetti burst of about 3.5 s in brand colours. The motion is CSS only (NFR-3.7): 64 absolutely placed pieces with per-piece values set inline, no timers or scripts. Decorative only: `aria-hidden`, no pointer events. The global reduced-motion rule ends every piece at once, invisible, so the card carries the message.
- The icon is read from `public/badges/<key>.png`, then `_default.png`, then nothing, so it works before every icon exists.
- The activity save screen uses it in place of the plain "New badges" list.
- Badges earned outside an activity save (cheer, saved favorite, approved suggestion) are celebrated on the member's next page load. This needs a **new "not yet shown" marker**:
  - Migration `20261220000001_badge_seen.sql` adds `user_badges.seen_at` and marks all existing badges as seen, so nobody gets confetti for old badges. Members get no write access to the column. The server writes it with the service role, like awards (SC-004).
  - `listUnseen` (read store) and `markSeen` (award store), then `readOwnUnseenBadges` and `markOwnBadgesSeen` in `badges/commands.ts`. Both are scoped to the verified member, never throw into the page, and `markOwnBadgesSeen` accepts only a list of text keys (max 100).
  - The `(app)` layout reads unseen badges and renders `UnseenBadges`, an overlay with a "Great!" button. It marks the badges seen when shown, so they play once. `markBadgesSeenAction` is the Server Action.
  - A save that awards badges marks its member badges seen immediately (`createBadgeEffects`), so the save screen and the overlay never both celebrate. A failed mark is swallowed: the award stands, the worst case is one extra celebration.

### Not in this PR

- Group badges only celebrate on the activity save screen. A per-member "seen" state for them needs its own table.
- The badge icon files in `public/badges/` (in progress). Without them the celebration shows the badge name only.

### Needs the owner

1. **Apply the migration** `supabase/migrations/20261220000001_badge_seen.sql` to the Supabase project. Until then the unseen-badge read fails and is ignored (no celebration, no error); activity saves are unaffected.
2. **1100 px** is the breakpoint for the two-column Home. Easy to change in `.gw-pair`.
3. **Unconfirmed in a browser:** whether a cheer or favorite refreshes the layout immediately. If not, the celebration appears on the next page load.

### Tests

- Updated: `Analysis.test.tsx` (new 4-week label), `ActivityForm.test.tsx` (new heading), `layout.test.tsx` and `setup.test.tsx` (mock the new layout read), `accessibility-boundary.test.ts` (values now printed above bars via `LabelList`, not in a `gw-chart-values` list), and the security matrix (`tests/security/operations.ts`, `security-matrix.test.ts`: the two new badge commands, both member-optional).
- Added: since-the-start label; unseen list, mark-as-seen, member scoping, inactive badge skipped, save-screen badges marked seen, failed mark does not lose the award (`service.test.ts`); verified-member and key-validation checks (`commands.test.ts`); adapter queries (`supabase-badges.test.ts`); migration static check (`migrations.test.ts`).

### Verification

The author's sandbox could not run vitest, tsc, ESLint or the app (Windows `node_modules`). **Nothing here has been executed or looked at in a browser.** Please read CI first (`pnpm lint`, `pnpm typecheck`, `pnpm test`), then check by eye:

- [ ] Progress: range buttons aligned, no bullets; values above bars on all three charts; labels on 4 weeks and since the start
- [ ] Home at ≥1100 px: the two sections side by side; stacked on a phone
- [ ] Save an activity that earns a badge: confetti plus large badge card, once
- [ ] Give a cheer that earns a badge (migration applied): overlay on the next page, not again after "Great!"
- [ ] Dark mode and reduced motion

### Security checklist (owner to tick)

- [ ] Awards and the seen mark are written only by the server, for the verified member id (SC-001, SC-004)
- [ ] Members cannot write `seen_at` (no grant, no policy)
- [ ] Badge names render as text, never markup (SC-010)
- [ ] The Server Action ignores anything that is not a list of text keys
