# Requirements

## Scope and actors

Gams Gone Wild is a playful training companion for a hiking group preparing for a multi-day Dolomites trek. Training starts on 1 December 2026 and the trek starts on 23 July 2027. The actors are Member, Organizer, the project owner as the first Organizer, and Astro as the system mascot and message voice.

This file owns externally observable product behavior and non-functional product requirements. Architecture decisions are in `_docs/ARCHITECTURE.md`, frontend design language and accessibility targets are in `_docs/DESIGN.md`, and security controls are in `_docs/SECURITY.md`. Those files are the owners of their respective rules; this file does not duplicate them.

## Functional Requirements

### Access, accounts, and profiles

- **FR-1.1** The system MUST allow a person to submit an email address and the shared invite code.
- **FR-1.2** The system MUST send a passwordless email sign-in link after a valid join request.
- **FR-1.3** The system MUST allow a person to sign in by using the passwordless email link.
- **FR-1.4** The system MUST reject an invalid or expired invite code and show a friendly Astro error.
- **FR-1.5** The system MUST allow an Organizer to regenerate the invite code.
- **FR-1.6** The system MUST keep already registered members unaffected when an Organizer regenerates the invite code.
- **FR-1.7** The system MUST require a first-time member to provide a display name and an avatar.
- **FR-1.8** The system MUST allow a member to choose an emoji or an Astro pose as the avatar. The Astro poses are the DQ-1 artwork (**RESOLVED**).
- **FR-1.9** The system MUST show a plain-language privacy note during first-time profile setup and require the member to acknowledge it. The note MUST cover: data collected (activities, effort, notes, display name, email); purpose (trek training); EU storage locations; who sees what, including only-totals and Organizer aggregate counts; anonymous cookieless event counting; YouTube loading only after tap; retention until account deletion or removal; self-service export and deletion, with account deletion as consent withdrawal; and a contact. Exact wording is **DEFERRED** under `OD-010` and blocks launch only; until approved, setup shows a clearly marked placeholder.
- **FR-1.10** The system MUST allow a member to skip each optional first step for setting a weekly goal, installing the app to the home screen, and opting in to the weekly email.
- **FR-1.11** The system MUST allow a member whose session has expired to request a new email sign-in link.
- **FR-1.12** The system MUST allow a member to view and change their display name, avatar, weekly email setting, Quiet Astro setting, and group-comparison setting.
- **FR-1.13** The system MUST allow an Organizer to remove a member.
- **FR-1.14** When an Organizer removes a member, the system MUST delete that member's profile, activities, goals, favorites, and cheers completely, MUST update group totals, MUST keep already earned group badges, MUST keep that member's approved suggestions without attribution, MUST end the member's sessions immediately, and MUST NOT send an automatic notification.
- **FR-1.15** A removed person MUST be able to rejoin only through the current invite code, as a new member.

### Activity logging and management

- **FR-2.1** The system MUST make an activity-logging action available from the main app navigation.
- **FR-2.2** A member MUST be able to save an activity with a date, one of the seven activity types, and a duration in minutes.
- **FR-2.3** The system MUST default the activity date to today and MUST allow a member to set a past date.
- **FR-2.4** The system MUST allow a member to select hiking or walking, running, cycling, stair or vertical training, strength, mobility or yoga, or other as the activity type.
- **FR-2.5** The system MUST allow a member to enter distance in kilometres to one decimal place.
- **FR-2.6** The system MUST allow a member to enter elevation gain in metres.
- **FR-2.7** Withdrawn: heart rate is not collected (OQ-9).
- **FR-2.8** The system MUST allow a member to enter effort on a 1–10 scale with the defined friendly labels.
- **FR-2.9** The system MUST allow a member to enter short free-text notes.
- **FR-2.10** The system MUST allow a member to edit their own activity.
- **FR-2.11** The system MUST ask for confirmation before deleting an activity.
- **FR-2.12** The system MUST allow a member to delete their own activity.
- **FR-2.13** The system MUST prevent every member, including Organizers, from editing another member's activity.
- **FR-2.14** The system MUST mark an imported activity with an imported tag.
- **FR-2.15** The system MUST allow a member to edit an imported activity.
- **FR-2.16** The system MUST use an effort value of 5 for training-load calculation when effort is missing and MUST mark that value as estimated.
- **FR-2.17** The system MUST show an Astro celebration after an activity is saved and MUST show any badges newly earned by that save.
- **FR-2.18** The system MUST recalculate analysis, goals, and badges immediately after an activity is edited or deleted.

### Device file import

- **FR-3.1** The system MUST allow a member to select an import file from the activity-logging flow and MUST support file selection by drag-and-drop on desktop.
- **FR-3.2** The system MUST read an import file in the browser and extract date, activity type mapped per FR-3.13, duration, distance, and elevation gain. Heart rate MUST NOT be extracted.
- **FR-3.3** The system MUST support GPX and TCX imports in the first version.
- **FR-3.4** The system SHOULD support FIT imports in a later version. FIT import is **DEFERRED** from version 1 under AQ-6; manual entry and GPX/TCX export remain available.
- **FR-3.5** The system MUST show extracted summary values in a form before saving the activity.
- **FR-3.6** The system MUST allow the member to add effort and notes, correct extracted values, and save the pre-filled activity.
- **FR-3.7** The system MUST map an unknown activity type to other and MUST allow the member to change it.
- **FR-3.8** The system MUST show a friendly Astro message and offer manual entry when a file has no usable data.
- **FR-3.9** The system MUST provide a help card that explains how to export a file from Garmin Connect: on the web, open the activity, select the gear icon, and choose Export to GPX or Export to TCX.
- **FR-3.10** The system MUST warn the member about a possible duplicate when an activity with the same date, duration, and distance already exists.
- **FR-3.11** The system MUST store only summary values from an imported file.
- **FR-3.12** The system MUST discard the GPS track and all other raw imported data after reading and MUST NOT send them away from the device. This includes any heart-rate data in the file.
- **FR-3.13** The system MUST map the file's activity label to an activity type for every Garmin GPX/TCX activity, case-insensitively: TCX `Running` or a GPX type containing `running` → running; TCX `Biking` or a GPX type containing `cycling` or `biking` → cycling; `hiking` or `walking` → hiking or walking; `stair` → stair or vertical training; `strength` → strength; `yoga` or `pilates` → mobility or yoga; TCX `Other`, a missing label, or any other value → other.
- **FR-3.14** The system MUST refuse import files larger than 20 MB and files that cannot be parsed, show a friendly Astro message, and offer manual entry.

### Analysis, goals, and challenges

- **FR-4.1** The system MUST let a member view analysis for the last 7 days, the last 4 weeks, and since the start.
- **FR-4.2** The system MUST show session count, training time, distance, and ascent for the selected range.
- **FR-4.3** The system MUST show weekly bars for time, distance, and ascent and MUST show daily bars for the 7-day range.
- **FR-4.4** The system MUST show the share of training time for each activity type in the selected range.
- **FR-4.5** The system MUST calculate each session's training load as duration in minutes multiplied by effort from 1 to 10.
- **FR-4.6** The system MUST calculate weekly training load as the sum of the sessions in that week.
- **FR-4.7** The system MUST show weekly training load relative to the average of the member's previous four weeks as light (below 75%), steady (75–125%), or strong (above 125%). With fewer than four previous weeks it MUST use the weeks available; with none it MUST show no label and an Astro first-week message.
- **FR-4.8** The system MUST compare the current week's training load with the average of the previous four weeks.
- **FR-4.9** The system MUST show a gentle amber trend hint when the current week's load rises by more than 30% and MUST show a stronger friendly hint when it rises by more than 50%.
- **FR-4.10** The system MUST NOT show a decline in training load as a negative message.
- **FR-4.11** The system MUST label trend hints as rules of thumb and MUST state that they are not medical advice.
- **FR-4.12** The system MUST allow a member to turn on an optional group comparison that shows the member's weekly totals next to the group average and MUST NOT show individuals in that comparison.
- **FR-4.13** The system MUST show an Astro comment on the week's numbers.
- **FR-4.14** The system MUST show an Astro empty state instead of empty charts when the selected period has no data.
- **FR-4.15** The system MUST allow a member to set one or more weekly goals for hours, ascent, distance, or number of sessions.
- **FR-4.16** The system MUST calculate weekly goal progress for Monday through Sunday and show it on the home screen.
- **FR-4.17** The system MUST show Astro reactions when a goal reaches 50%, reaches 100%, or is exceeded.
- **FR-4.18** The system MUST allow a member to change, pause, or remove a weekly goal at any time.
- **FR-4.19** The system MUST NOT show a negative message when a member misses a goal.
- **FR-4.20** The system MUST allow an Organizer to create one active group challenge with ascent, time, distance, or sessions as the metric, a target, and a period.
- **FR-4.21** The system MUST show shared group progress for the active group challenge.
- **FR-4.22** The system MUST award a group badge and show an Astro celebration when the group reaches the challenge target.
- **FR-4.23** The system MUST allow an Organizer to end or replace a group challenge.
- **FR-4.24** The system MUST keep ended group challenges in a short history list.

### Badges

- **FR-5.1** The system MUST check badge criteria after every activity log, edit, and delete.
- **FR-5.2** The system MUST award every badge whose criterion becomes true, including multiple badges after one save.
- **FR-5.3** The system MUST keep earned badges permanently.
- **FR-5.4** The system MUST NOT remove a badge because of a rest week or a missed goal.
- **FR-5.5** The system MUST show earned badges and teasers for the next badges on each member's badge shelf.
- **FR-5.6** The system MUST show group badges on the home screen.
- **FR-5.7** The system MUST calculate consistency badges from the defined session counts, weekly streaks, and 14-day break criterion.
- **FR-5.8** The system MUST calculate climbing badges from cumulative ascent using the defined thresholds.
- **FR-5.9** The system MUST calculate distance and time badges from cumulative distance and training time using the defined thresholds.
- **FR-5.10** The system MUST calculate variety badges from the number of different activity types logged.
- **FR-5.11** The system MUST calculate the defined one-off badges for successful import, weekend sessions, rest days, cheers, favorites, approved suggestions, and a lighter week after very high load.
- **FR-5.12** The system MUST calculate group badges from combined group ascent, combined group time, group-wide weekly activity, and completed challenges.
- **FR-5.13** The system MUST launch with the starting badge catalogue below. Values are editable content (FR-12.6); post-launch tuning is **DEFERRED** under OQ-2. A week means Monday–Sunday; a short week pauses, never resets earned badges.

| Family | Badge: criterion |
| --- | --- |
| Consistency | First Steps: first session · Warm-up Week: 2 sessions in a week · Trail Regular: 3 sessions in a week · Habit Hiker / Summit Habit / Unstoppable: ≥2 sessions per week for 4 / 8 / 12 weeks in a row · Welcome Back: session after a break of ≥14 days |
| Climbing (cumulative ascent) | Molehill 500 m · First Rifugio 1,000 m · Seceda 2,519 m · Tre Cime 2,999 m · Marmolada 3,343 m · Mont Blanc 4,806 m · Everest 8,849 m |
| Distance and time | 50 / 100 / 250 km Club · 10 / 25 / 50 / 100 Hours In |
| Variety | Cross-Trainer: 3 types · Many-Sided Mountaineer: 5 types · Full Alpine Toolbox: all 7 types |
| One-offs | Data Whisperer: first successful import · Weekend Warrior: sessions on Saturday and Sunday of one week · Smart Rester: week with ≥3 sessions and ≥2 rest days · Cheerleader: 10 cheers given · First Favorite: first saved motivation item · Helpful Hiker: a suggestion approved · Comeback Kid: after a very-high-load week (more than 50% above the previous four-week average), a week with at most 50% of that load |
| Group | Group Summit I / II / III: 10,000 / 25,000 / 50,000 m combined ascent · Team Hours I / II: 100 / 250 combined hours · Everyone Active: every current member logged a session in the same week · Challenge Champions: a group challenge target reached |

### Group feed, totals, and cheers

- **FR-6.1** The system MUST show recent activities from all members in newest-first order with avatar, name, activity type, key numbers, and an optional note.
- **FR-6.2** The system MUST let a member give one Astro-themed reaction to another member's activity.
- **FR-6.3** The system MUST let a member change or remove their reaction on an activity.
- **FR-6.4** The system MUST show group totals and weekly highlights instead of an individual leaderboard.
- **FR-6.5** The system MUST show total hours, total ascent, and highlights for most varied week and biggest comeback when the data supports them.
- **FR-6.6** The system MUST ensure that group highlights celebrate effort and variety and MUST NOT rank people against each other.
- **FR-6.7** The system MUST allow a member to mark an activity as only totals.
- **FR-6.8** The system MUST show only the numbers from an only-totals activity to other members while still counting the activity in group totals.

### Motivation content

- **FR-7.1** The system MUST provide a motivation action on the home screen and a motivation page in the main navigation.
- **FR-7.2** The system MUST allow a member to choose tired, no time, bad weather, sore muscles, or just lazy in an optional mood picker.
- **FR-7.3** The system MUST allow a member to skip the mood picker with one action.
- **FR-7.4** The system MUST show one random approved motivation item and an Astro introduction.
- **FR-7.5** The system MUST use mood tags to tailor item selection when a mood is selected.
- **FR-7.6** The system MUST show another item when the member chooses Another one and MUST NOT immediately repeat recently shown items.
- **FR-7.7** The system MUST allow a member to save an item as a favorite and MUST make saved items available from the member's profile.
- **FR-7.8** The system MUST offer Log a quick session, Pick a 10-minute activity, and Maybe tomorrow after each item.
- **FR-7.9** The system MUST end Maybe tomorrow with a cheerful Astro response and MUST NOT show disappointment.
- **FR-7.10** The system MUST support pep talks, attributed quotes, and short motivational or funny videos as motivation item types.
- **FR-7.11** The system MUST embed YouTube videos through privacy-enhanced mode and MUST load a video only after the member taps play.
- **FR-7.12** The system MUST show a one-line notice before the first video play.
- **FR-7.13** The system MUST skip an unavailable video and flag it for Organizers.
- **FR-7.14** The system MUST allow a member to suggest a video or quote.
- **FR-7.15** The system MUST keep a suggested motivation item out of live content until an Organizer approves it.
- **FR-7.16** The system MUST count aggregate motivation-button use and MUST NOT record per-person viewing history beyond that member's own favorites.
- **FR-7.17** At launch the motivation library MUST contain the ten starter Astro pep talks; videos are optional. Starter quotes are limited to John Muir (1873 letter), Lao Tzu (wording varies by translation), and George Mallory (1923); the disputed Edmund Hillary attribution is excluded. Approved videos MUST be under about 3 minutes, embeddable on YouTube, and suitable for all members, in any language.

### Resources

- **FR-8.1** The system MUST provide a resource library grouped into hiking strength, stairs and vertical training, mobility and injury prevention, endurance, Dolomites route and safety information, and gear.
- **FR-8.2** Each resource entry MUST show a title, short description, category, and link.
- **FR-8.3** The system MUST allow a member to search resources and filter them by category.
- **FR-8.4** The system MUST allow a member to suggest a resource link with a short note.
- **FR-8.5** The system MUST keep a suggested resource out of the approved library until an Organizer approves it.
- **FR-8.6** The system MUST allow a member to report a broken resource link with one action and MUST flag it for Organizers.
- **FR-8.7** The system MUST allow Organizers to add, check, categorize, edit, and remove resources.
- **FR-8.8** At launch the resource library MUST contain at least one approved resource in each of the six categories.

### Reminders, email, and trek date

- **FR-9.1** The system MUST show a light, friendly in-app reminder when a member opens the app after a pause, including after four days without a session.
- **FR-9.2** The system MUST allow a member to opt in to or out of the weekly email in Settings.
- **FR-9.3** The system MUST send an opted-in member a Sunday recap with the member's week in numbers, one Astro message, and a friendly nudge for the coming week.
- **FR-9.4** Every weekly email MUST include an unsubscribe link.
- **FR-9.5** The system MUST allow an Organizer to set the trek start date to July 23, 2027.
- **FR-9.6** When a trek start date exists, the system MUST show a countdown and Astro pep talks on the home screen.
- **FR-9.7** The system MUST hide the countdown when no trek start date exists.
- **FR-9.8** The system MUST NOT attach route, distance, or ascent targets to the trek date.

### Organizer controls

- **FR-10.1** The system MUST provide Organizers with a queue of pending video, quote, and resource-link suggestions.
- **FR-10.2** The system MUST allow an Organizer to approve, edit, or reject a pending suggestion.
- **FR-10.3** The system MUST show Organizers broken videos and links reported by members or detected by the system.
- **FR-10.4** The system MUST allow Organizers to manage the group challenge.
- **FR-10.5** The system MUST allow Organizers to view the member list, regenerate the invite code, remove a member, and set the trek date.
- **FR-10.6** The system MUST provide Organizers with a group health view that contains anonymous counts and analytics without names.
- **FR-10.7** The system MUST restrict the group health view and the usage-analytics dashboard to Organizers.

### Data export and deletion

- **FR-11.1** The system MUST allow a member to export all of their activities, goals, and favorites from Settings.
- **FR-11.2** The system MUST allow a member to delete their account from Settings.
- **FR-11.3** The system MUST delete the member's profile and activities completely after account deletion and MUST update group totals.

### Astro messages and content administration

- **FR-12.1** The system MUST use Astro messages for the defined welcome, home, logging, badge, goal, analysis, trend, rest, empty, motivation, countdown, loading, error, and not-found situations.
- **FR-12.2** The system MUST support Astro messages with the pronouns they/them and MUST keep the message tone warm, silly, encouraging, and free of shame or guilt.
- **FR-12.3** The system MUST reduce Astro messages and make celebrations small and silent when Quiet Astro is enabled, while keeping errors and confirmations.
- **FR-12.4** The system MUST select a random eligible Astro line for each moment and MUST NOT repeat any of the last five shown lines.
- **FR-12.5** The system MUST provide at least five lines for every situation in the first version and at least ten lines for logging, badges, and goals.
- **FR-12.6** The system MUST allow authorized content editing of Astro lines, badges, resources, and motivation items without a code change.
- **FR-12.7** The system MUST use a single swappable Astro component for Astro appearances. It MUST render the static DQ-1 poses by pose key and MUST fall back to the closest pose (cheer or wave) if a pose file is unavailable.

### Analytics and monitoring

- **FR-13.1** The system MUST count page views, activity logging started and saved, import versus manual entry, import errors, motivation-button use, mood-picker use, favorite saves, resource opens, badge-shelf opens, and weekly-email opt-in.
- **FR-13.2** Analytics data handling is owned and independently verified by security control SC-006 in `_docs/SECURITY.md`.
- **FR-13.3** The system MUST provide Organizers with active members this week, sessions and total hours this week and in total, the number of members with no session for at least 14 days, and pending or flagged content on the group health page.
- **FR-13.4** The system MUST provide EU-hosted error monitoring for crashes and failed imports.
- **FR-13.5** Error-report redaction is owned and independently verified by security control SC-007 in `_docs/SECURITY.md`.
- **FR-13.6** The system MUST send error alerts for crashes, failed imports, and failed weekly recaps to one configurable Organizer alert email address.
- **FR-13.7** The group health page MUST show the number of members with no session for at least 14 days only when it is 3 or more, and otherwise MUST show "fewer than 3".

## Non-Functional Requirements

### Responsiveness and compatibility

- NFR-1.1–NFR-1.2 are owned by `_docs/DESIGN.md` under the frontend layout targets.
- **NFR-1.3** The system MUST support the current and previous versions of Chrome, Safari, Firefox, and Edge, including iOS Safari and Android Chrome.

### Performance

- **NFR-2.1** The system MUST present a usable first screen within about 3 seconds on a typical phone over a mobile connection.
- **NFR-2.2** The system MUST save a logged session in under 1 second on a normal connection.

### Accessibility and presentation

- NFR-3.1–NFR-3.7 are owned and independently testable in `_docs/DESIGN.md` under the accessibility targets.

### Privacy and security

- NFR-4.1–NFR-4.9 are security-owned requirements defined and verified by the mapped controls in `_docs/SECURITY.md`.
- **NFR-4.10** The system MUST not use push notifications or offline mode in version 1.

### Reliability, cost, maintainability, and localisation

- **NFR-5.1** The system MUST show a friendly error screen with a way back when an error, not-found state, or offline notice occurs.
- **NFR-5.2** The system MUST provide member data export as an additional safety measure for data recovery.
- **NFR-5.3** The system SHOULD aim to stay within free tiers for a group of the stated size.
- **NFR-5.4** Badges, Astro lines, resources, and motivation items MUST be seeded from versioned plain files and MUST be editable at runtime by Organizers without code changes; the runtime source of truth is defined by AQ-5 in `_docs/ARCHITECTURE.md`.
- **NFR-5.5** The system MUST keep all user-facing text in one place so German can be added later.
- **NFR-5.6** The system MUST provide English text in version 1.
- **NFR-5.7** Member data MUST be retained until account deletion (FR-11.2) or removal (FR-1.14). What happens to the app and its data after the trek is **DEFERRED** under OQ-10.

## Open Questions

Only deferred items remain open. Each blocks only the dependent work named.

- **OQ-1 — Group-provided content: DEFERRED.** Organizers collect starting videos, additional resource links, and preferred quotes as runtime content. Blocks only the launch checks in FR-7.17 and FR-8.8.
- **OQ-2 — Post-launch tuning: DEFERRED.** Organizers review badge thresholds, the training-load scale, and the 30% and 50% trend hints 2–4 weeks after launch. Launch values are FR-4.7, FR-4.9, and FR-5.13; tuning needs no code change.
- **OQ-3 — Pre-launch fact check: DEFERRED.** The project owner verifies the FR-3.9 Garmin Connect export steps against the live site and the FR-3.13 activity labels against a real Garmin export before launch. Blocks launch only. FIT support is deferred under AQ-6.
- OQ-4 is owned by security decision `OD-010` in `_docs/SECURITY.md`; wording is **DEFERRED** and blocks launch only.
- **OQ-10 — After the trek: DEFERRED.** Organizers decide after the trek starts on 23 July 2027 whether the app and its data are kept or shut down. Blocks no version-1 work.

## Resolved decisions

- **OQ-2** — Launch values: FR-4.7 and FR-5.13. Tuning remains deferred above.
- **OQ-3** — Quotes: FR-7.17. Peak heights: FR-5.13. Garmin steps: FR-3.9. FIT: AQ-6. Final check remains deferred above.
- **OQ-5** — Resolved under AQ-10 in `_docs/ARCHITECTURE.md`.
- **OQ-6** — Small-count suppression: FR-13.7.
- **OQ-7** — Member removal: FR-1.14 and FR-1.15.
- **OQ-8** — Garmin GPX/TCX activity-type mapping for all activity types: FR-3.13.
- **OQ-9** — Heart rate is not collected: FR-2.7 withdrawn, FR-3.2, and FR-3.12.
