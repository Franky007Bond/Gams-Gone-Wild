# Gams Gone Wild – Product Specification

*Prep-phase training app for our Dolomites trek · Draft v1.0 · 8 December 2026 · Prepared with Claude*

## 1. Vision, goals and non-goals

### 1.1 Vision

Gams Gone Wild is a playful, responsive web app that helps our hiking group get fit for next summer’s multi-day Dolomites trek. Members log their training, see how their fitness is developing, earn badges, and get cheered on by **Astro**, the Salesforce community mascot, who appears throughout the app to motivate, joke and keep things joyful.

*Working name: “Gams Gone Wild”. Alternatives to vote on: Summit Squad, Dolo-Mighty, Astro’s Trail Crew, Gipfel-Crew.*

### 1.2 Goals

- Make it easy (under 30 seconds) to log a training session, by hand or by uploading a file from a Garmin or other device.
- Give each member a clear, friendly picture of their recent training: last 7 days, last 4 weeks, since start.
- Keep motivation high with badges, goals, a shared group feed, cheers and an “I need some motivation” button.
- Provide a curated resource library with additional exercises and preparation tips.
- Feel playful and entertaining, with Astro on most screens.
- Work equally well on a phone and on a desktop.
- Respect privacy: health-related data of a small group in Germany, handled with care.

### 1.3 Non-goals (version 1)

- Tracking the trek itself. The app covers the **preparation phase only**.
- Live Garmin synchronisation (file upload only).
- Individual leaderboards or any ranking of people against each other.
- Push notifications and offline mode.
- AI-generated content at runtime. All Astro messages are written by hand.
- Storing GPS tracks or showing maps.
- Languages other than English (text is structured so German can be added later).
- Medical advice. Trend warnings are friendly hints, not health guidance.

### 1.4 Success criteria

- Most members have logged at least one activity within two weeks of launch.
- At least half of the group is active in a typical week.
- Members describe the app as fun (informal feedback from the group).
- Imports of Garmin files work for the large majority of attempts.

### 1.5 Conventions used in this spec

Units are metric (km, m). Weeks start on Monday. The time zone is Europe/Berlin. “Session” means one logged activity. “Organizer” and “Member” are defined in section 2.

## 2. Roles and sign-up flow

### 2.1 Roles

| Capability | Member | Organizer |
| --- | --- | --- |
| Log, edit and delete **own** activities | ✔ | ✔ |
| See group feed, group totals, resources, motivation | ✔ | ✔ |
| Cheer on other members’ activities | ✔ | ✔ |
| Set personal goals, favorites, settings | ✔ | ✔ |
| Suggest resource links, videos and quotes | ✔ | ✔ |
| Approve or reject submissions | – | ✔ |
| Set the trek date | – | ✔ |
| Create or end the group challenge | – | ✔ |
| Curate or remove resources and motivation items | – | ✔ |
| Remove members, regenerate the invite code | – | ✔ |
| See usage analytics and the “Group health” page | – | ✔ |

The person who creates the group (the project owner) is the first Organizer. There are 1–2 Organizers. Members can only edit their own data. Nobody, including Organizers, can edit another member’s activities.

### 2.2 Sign-up and sign-in flow

1. A member receives the app link and the shared **invite code** from an Organizer.
2. On the welcome screen, Astro greets them. They enter their email address and the invite code.
3. They receive a **passwordless email link** (magic link) and tap it to sign in. There are no passwords.
4. First-time profile setup: display name and avatar (an emoji or one of the Astro poses). A short plain-language privacy note is shown and must be acknowledged.
5. Optional first steps, each skippable: set a first weekly goal, opt in to the weekly email, install the app to the home screen.
6. Returning members sign in with a new email link whenever their session has expired.

Invalid or expired invite codes show a friendly Astro error. Organizers can regenerate the code at any time. Already registered members are unaffected.

### 2.3 Leaving and deleting

Members can export all their data (activities, goals, favorites) and delete their account in **Settings**. Deletion removes their activities and profile completely, and group totals update accordingly.

## 3. Feature specs

### 3.1 Activity logging

**Purpose:** record a training session quickly.

**Activity types:** hiking/walking, running, cycling, stair or vertical training, strength, mobility/yoga, other.

**Fields**

| Field | Required | Notes |
| --- | --- | --- |
| Date | Yes | Defaults to today, can be set to the past |
| Type | Yes | One of the seven types |
| Duration | Yes | Minutes (entered as h:mm) |
| Distance | No | km, one decimal place |
| Elevation gain | No | metres |
| Average heart rate | No | bpm |
| Effort | No | 1–10 slider with friendly labels (1 = “barely noticed”, 10 = “Astro had to carry me”) |
| Notes | No | Short free text |

**Behaviour**

- A large “Log activity” button is always available (floating button on phones, header button on desktop).
- Members can edit and delete their own entries. Deleting asks for confirmation.
- Entries created through import are marked with a small “imported” tag but can be edited.
- Saving shows an Astro celebration and any newly earned badges.
- If effort is missing, the training-load score (section 3.4) uses a neutral default of 5 and marks the value as “estimated”.

**Acceptance criteria:** a session with only date, type and duration can be saved in three taps on a phone. Edits are reflected in analysis, goals and badges immediately.

### 3.2 Device file import

**Purpose:** pre-fill a session from a file exported from Garmin Connect or another device.

**Flow**

1. In “Log activity”, the member chooses **Import file** and selects a file, or drags it onto the page on desktop.
2. The app reads the file in the browser and extracts the summary values: date, activity type (mapped where possible), duration, distance, elevation gain and average heart rate.
3. The member sees a pre-filled form, adds effort and notes, corrects anything, and saves.

**Supported formats:** GPX and TCX in version 1, plus FIT as far as it can be supported reliably. Manual entry is always available as a fallback.

**Rules**

- Only **summary values** are stored. The GPS track and any other raw data are discarded after reading and never leave the device.
- Unknown activity types default to “other” and the member can change them.
- Files with no usable data show a friendly Astro message and offer manual entry.
- A short help card explains how to export a file from Garmin Connect (steps to be verified at build time).
- If a session with the same date, duration and distance already exists, the app warns about a possible duplicate.

### 3.3 Badges

Badges are awarded automatically after logging, editing or deleting activities. The families, thresholds and wording are defined in section 4. There are **no punishing mechanics**: no streak-loss, no “you lost your badge” messages, and rest weeks never remove anything. Each member has a **badge shelf** on their profile showing earned badges and teasers for the next ones. Group badges are shown on the home screen.

### 3.4 Analysis

**Purpose:** let members judge their training level over the last days and weeks.

**Range switcher:** Last 7 days · Last 4 weeks · Since start.

**Content**

- **Totals:** sessions, time, distance, ascent.
- **Weekly bars** for time, distance and ascent (the 7-day view shows daily bars).
- **Activity mix:** share of time per type.
- **Training load:** per session = duration in minutes × effort (1–10). Weekly load is the sum of sessions in the week. Shown with a simple scale (light / steady / strong) relative to the member’s own recent weeks.
- **Trend indicator:** compares this week’s load with the average of the previous four weeks. A rise of more than 30% shows a gentle amber hint from Astro (“Big jump! Your legs may want a rest day.”). More than 50% shows a stronger but still friendly hint. Declines are never shown as a negative.
- **Group comparison (optional toggle):** the member’s weekly totals next to the group average. Off by default and never shows individuals.
- Astro adds one short, funny comment on the week’s numbers.

Empty periods show an Astro empty state instead of empty charts.

**Note:** the trend hints are rules of thumb and are labelled as such. They are not medical advice.

### 3.5 Goals and group challenge

**Personal weekly goals (optional)**

- Each member can set one or more weekly goals: hours, ascent (m), distance (km) or number of sessions. Sensible defaults are suggested (for example 3 hours or 3 sessions).
- Progress bars on the home screen show the current week (Monday to Sunday). Astro reacts at 50%, at 100% and when a goal is exceeded.
- Goals can be changed, paused or removed at any time. Missing a goal triggers no negative message.

**Group challenge (optional, one at a time)**

- An Organizer creates a challenge with a metric (ascent, time, distance or sessions), a target and a period, for example “Together 10,000 m of ascent this month”.
- A shared progress bar shows the group total. Reaching the target awards a group badge and an Astro celebration.
- An Organizer can end or replace a challenge. Past challenges stay visible in a short history list.

### 3.6 Group feed and cheers

- The feed lists recent activities of all members, newest first: avatar, name, type, key numbers, optional note.
- Each entry has a **cheer** button, using Astro-themed reactions (for example a fist-bump, a high-five and a flexed arm). One reaction per member per entry, which can be changed or removed.
- **Group totals and highlights of the week** replace any leaderboard: total hours, total ascent, “most varied week”, “biggest comeback”. Highlights celebrate effort and variety, never rank people.
- Members can hide an individual entry’s details from the feed by marking a session “only totals” (the numbers still count towards group totals).

### 3.7 “I need some motivation”

**Placement:** a big, friendly button on the home screen and a permanent entry in the main navigation (a page of its own).

**Flow**

1. The member taps the button. An optional **mood picker** asks “What’s going on?” with: tired, no time, bad weather, sore muscles, just lazy. It can be skipped with one tap.
2. The app shows one random item, introduced by Astro with a short line. Mood choices tailor the selection (for example rest-and-recover items for sore muscles, “10 minutes count!” items for no time).
3. **Another one!** shows the next item. Recently shown items are not repeated immediately.
4. A **heart** saves the item to the member’s favorites, reachable from the profile.
5. After each item, Astro offers a gentle next step with three equally valid options: **Log a quick session**, **Pick a 10-minute activity** (a small suggestion from the resource library), or **Maybe tomorrow**. The last one ends with Astro being cheerful, never disappointed.

**Content types (shown in a random mix)**

- **Astro pep talks:** short original messages in Astro’s voice.
- **Quotes:** short quotes about mountains, perseverance and effort, always with attribution.
- **Videos:** short funny or motivational clips (under about 3 minutes), in any language.

**Video embedding:** videos are embedded from YouTube in **privacy-enhanced mode** (youtube-nocookie.com) and load **only after the member taps play**. A one-line notice appears before the first play. If a video becomes unavailable, the app skips it and flags it for the Organizers.

**Content management:** the Organizers provide the starting set. Members can suggest videos and quotes. **Nothing goes live until an Organizer approves it.**

**Tracking:** only aggregate usage counts (how often the button is used). No per-person tracking of what was viewed beyond the member’s own favorites.

### 3.8 Resources

- A library of curated links, grouped by category: hiking strength, stairs and vertical training, mobility and injury prevention, endurance, Dolomites route and safety information, gear.
- Each entry has a title, a short description, a category and the link. The Organizers provide additional links, and these are checked and categorized before they are added.
- Members can **suggest** links with a short note. Suggestions wait in the approval queue until an Organizer approves them.
- A search box and category filters make the list easy to browse on a phone.
- Broken links can be reported with one tap and are flagged for the Organizers.

### 3.9 Reminders and weekly email

- **In-app reminders:** when a member opens the app after a pause, Astro nudges them gently (for example after four days without a session). Nudges are light, funny and never guilt-inducing.
- **Weekly email (opt-in):** a Sunday recap with the member’s week in numbers, one Astro message and a friendly nudge for the coming week. Members can opt in or out in Settings and via an unsubscribe link in every email.
- No push notifications in version 1.

### 3.10 Trek countdown

An Organizer can set one optional **trek start date**. When set, the home screen shows a countdown (“12 weeks to go!”) with Astro pep talks. No route, distance or ascent targets are attached to the date. If no date is set, the countdown is hidden.

### 3.11 Organizer tools

- **Approval queue:** a list of pending suggestions (videos, quotes, resource links) with approve, edit and reject actions.
- **Content flags:** broken videos and links reported by members or detected by the app.
- **Group challenge** management (see 3.5).
- **Members:** list of members, invite code regeneration, removal of a member.
- **Group health:** an anonymous overview (see section 9).

### 3.12 Settings and profile

- Display name and avatar.
- **Quiet Astro** toggle for fewer messages. Essential feedback such as errors remains, and celebrations become small and silent.
- Weekly email opt-in, group comparison toggle on the analysis page.
- Data export and account deletion.
- Install-to-home-screen help.

## 4. Badge catalogue

**Rules for all badges**

- Badges are permanent. They are never removed, and rest weeks or missed goals never take anything away.
- Each badge has a name, a criterion and an Astro line (the lines live in the editable content files, see section 5).
- The thresholds below are **starting values** to be tuned after the first weeks of real use.
- Peak heights in the climbing ladder are to be double-checked when the content file is created.
- Badges are checked after every log, edit or delete, and a single save can unlock several at once.

### 4.1 Consistency

| Badge | How to earn it |
| --- | --- |
| First Steps | Log your first session |
| Warm-up Week | 2 sessions in one Monday–Sunday week |
| Trail Regular | 3 sessions in one week |
| Habit Hiker | At least 2 sessions per week in 4 weeks in a row |
| Summit Habit | At least 2 sessions per week in 8 weeks in a row |
| Unstoppable | At least 2 sessions per week in 12 weeks in a row |
| Welcome Back | Log a session after a break of 14 days or more |

Note: a week that falls short only pauses the “in a row” counter for the next streak badge. It never removes a badge already earned.

### 4.2 Climbing ladder (cumulative ascent)

| Badge | Total ascent logged |
| --- | --- |
| Molehill | 500 m |
| First Rifugio | 1,000 m |
| Seceda | 2,519 m |
| Tre Cime | 3,000 m |
| Marmolada | 3,343 m (highest peak of the Dolomites) |
| Mont Blanc | 4,806 m |
| Everest | 8,849 m |

The app shows progress to the next peak as a small mountain illustration with Astro climbing it.

### 4.3 Distance and time milestones

| Badge | Criterion |
| --- | --- |
| 50 km Club | 50 km total distance |
| 100 km Club | 100 km total distance |
| 250 km Club | 250 km total distance |
| 10 Hours In | 10 hours total training time |
| 25 Hours In | 25 hours |
| 50 Hours In | 50 hours |
| 100 Hours In | 100 hours |

### 4.4 Variety

| Badge | Criterion |
| --- | --- |
| Cross-Trainer | Log 3 different activity types |
| Many-Sided Mountaineer | Log 5 different activity types |
| Full Alpine Toolbox | Log all 7 activity types |

### 4.5 Fun one-offs

| Badge | Criterion |
| --- | --- |
| Data Whisperer | First successful file import |
| Weekend Warrior | Sessions on both Saturday and Sunday of one week |
| Smart Rester | A week with at least 3 sessions and at least 2 days with no session (Astro approves your rest days) |
| Cheerleader | Give 10 cheers to other members |
| First Favorite | Save a first item from the motivation page |
| Helpful Hiker | Have a suggested resource, video or quote approved |
| Comeback Kid | After a week of very high load, log a lighter week of at most 50% of it |

### 4.6 Group badges

Group badges belong to the whole crew and show on the home screen.

| Badge | Criterion |
| --- | --- |
| Group Summit I / II / III | Combined group ascent of 10,000 / 25,000 / 50,000 m |
| Team Hours I / II | Combined group time of 100 / 250 hours |
| Everyone Active | Every current member logged at least one session in the same week |
| Challenge Champions | A group challenge target is reached |

## 5. Astro guide

### 5.1 Who Astro is

Astro (Astro Nomical) is Salesforce’s community mascot: welcoming, encouraging, curious and adventurous. Astro uses the pronouns **they/them**, so all lines are written without gendering Astro. In Gams Gone Wild, Astro is the group’s cheerful trail guide.

**Artwork:** the group supplies the official Astro artwork in several poses. Before use, the group should check Salesforce’s current usage guidelines (Brand Central, brand.salesforce.com) for this kind of use. This spec does not include any artwork. The mascot is a single swappable component, so every Astro appearance can be changed in one place.

### 5.2 Tone rules

- Warm, silly and encouraging, with mountain and hiking puns and an occasional light Trailblazer wink.
- Celebrate effort, consistency and variety, never only big numbers.
- **Never shame, never guilt.** No “you missed”, no sad reactions to a pause, no comparison of individuals.
- Keep lines short: one or two sentences, at most about 120 characters on a phone.
- Rest and recovery are part of training. Astro says so often.
- Humour is about the situation, never about a person’s body, fitness level or abilities.
- Health topics (pain, injury) get a calm, short line suggesting rest or a doctor, with no jokes.
- With **Quiet Astro** on, messages are reduced and celebrations become small and silent, but errors and confirmations stay.

### 5.3 Where Astro appears

| Screen or moment | Trigger | Pose | Example line |
| --- | --- | --- | --- |
| Welcome and sign-in | Opening the app signed out | wave | “Hi there! Ready to get mountain-fit?” |
| Home greeting | Opening Home | wave, hike | “Morning, {name}! {weeks} weeks to go.” |
| After logging | Saving a session | cheer | “Session saved! That’s {ascent} m closer to the summit.” |
| Badge unlock | New badge | celebrate | “New badge: {badge}! Astro is doing a happy dance.” |
| Goal reached | Weekly goal at 100% | highfive | “Goal reached! Snack of champions time.” |
| Analysis page | Viewing a range | think | “Steady week. Your legs approve.” |
| Big load jump | Trend above +30% | flex, think | “Whoa, big week! Maybe a rest day soon?” |
| Rest day or pause | Return after a break | sleep, wave | “Welcome back! Even 20 minutes counts.” |
| Empty states | No data yet | point | “Nothing here yet. Let’s fix that!” |
| Motivation page | Every item | cheer, flex | “Mountains don’t climb themselves. Let me help.” |
| Countdown and goals | Home | hike | “{weeks} weeks to go. Your boots are getting nervous.” |
| Loading | Waiting for data | hike | “Packing the rucksack…” |
| Error or not found | Failure | oops | “I tripped over a tree root. Try again?” |

### 5.4 Pose list (artwork to be supplied)

Files are transparent PNG (at least 1,024 px on the longer side) or SVG, named `astro-<pose>.png`. The app creates smaller web versions automatically.

| Pose file | Description |
| --- | --- |
| astro-wave | Waving hello |
| astro-cheer | Arms up, cheering |
| astro-celebrate | Jumping or dancing for joy |
| astro-highfive | Hand raised for a high-five |
| astro-flex | Flexing, strong |
| astro-hike | Walking with a rucksack or poles |
| astro-think | Thinking, hand on chin |
| astro-sleep | Resting or napping |
| astro-point | Pointing at something (empty states, hints) |
| astro-oops | Embarrassed or tripped (errors) |
| astro-summit | Standing on a peak with a flag |
| astro-snack | Enjoying a snack (goal reached, strudel jokes) |

If not all poses exist, the app falls back to the closest pose, such as cheer or wave. Avatars may use a cropped face from any pose.

### 5.5 Message library

- **One editable file** holds all lines (about 150 or more in total), each tagged with a situation, an optional pose and optional variables such as {name}, {count}, {ascent}, {weeks} and {badge}.
- A random line is picked for each moment, and the last five shown lines are not repeated.
- Every situation has at least 5 lines in version 1. Important situations (log, badge, goal) have 10 or more.
- No live AI generation. Changing a line needs no code change.

### 5.6 Sample lines

**Welcome:** “Hi {name}! Ready to turn the couch into a launch pad?” · “Welcome to the crew! Boots on, adventure on.” · “The Dolomites called. They said bring snacks.” · “Nice to see you, {name}! Astro saved you a trail.” · “Let’s make this summer’s trek feel easy.”

**After logging:** “{type} done, {duration} in the bank. Nice work, {name}!” · “That’s {ascent} m closer to the summit!” · “Logged! Your future self at the rifugio says thank you.” · “Another step toward the Dolomites. And another snack earned.” · “Look at you, being consistent!”

**Badge unlocked:** “New badge: {badge}! Astro is doing a happy dance. Yes, right now.” · “Badge unlocked! You’re collecting these like a pro.” · “{badge}! Put that on the mantelpiece.” · “Another one for the shelf. Astro is proud.” · “That badge was earned, not given. Well done.”

**Rest day or return:** “Rest day? Astro approves. Muscles grow while you chill.” · “Welcome back, {name}! Even 20 minutes counts.” · “Recovery is training in a cosy jumper.” · “No pressure. The mountains are patient.” · “Good to see you! Easy does it today.”

**Big jump in load:** “Whoa, big week! Your legs may want a rest day soon.” · “That’s a lot of mountain in one week. Listen to your body.” · “Strong week! Add a recovery day and you’ll be flying.” · “Astro is impressed and slightly worried about your knees.” · “Step up gently, trek-ready legs are built over months.”

**Goal reached:** “Goal reached! Snack of champions time.” · “Weekly goal: crushed, you absolute legend.” · “High-five! The progress bar is full and so is Astro’s heart.” · “Done for the week. Go put your feet up!” · “That goal never stood a chance.”

**Empty states:** “Nothing here yet. Let’s fix that!” · “This page is as empty as an Alpine hut in a snowstorm.” · “Log a session and watch this come to life.” · “No data, no problem. Everyone starts somewhere.” · “Astro is waiting patiently. Okay, not that patiently.”

**Countdown:** “{weeks} weeks to go. Your boots are getting nervous.” · “The Dolomites are {weeks} weeks closer than yesterday.” · “Only {weeks} weeks! Time to practise the summit selfie.” · “Trek countdown: {weeks} weeks. No pressure, lots of fun.” · “{weeks} weeks and counting. Astro has packed the snacks.”

**Loading and errors:** “Packing the rucksack…” · “Tying the bootlaces…” · “I tripped over a tree root. Try again?” · “That trail seems closed. Let’s take another route.” · “Oops! Something went wrong. It’s not you, it’s the mountain.”

### 5.7 Starter content for the motivation page

**Astro pep talks (starter set)**

1. “Mountains don’t climb themselves. Lucky you, you’ve got legs. And me.”
2. “Ten minutes counts. Ten minutes is a whole warm-up for the Dolomites.”
3. “Every step you log is one less step you’ll have to wonder about on the trail.”
4. “Your future self at the rifugio, holding a cold drink, says thank you.”
5. “Tired legs are just legs having a conversation. Let’s give them something to talk about.”
6. “Even Astro takes breaks. Rest is part of the plan.”
7. “Slow is smooth, smooth is steady, steady gets you over the pass.”
8. “You showed up. That’s the hardest part, and you’re already here.”
9. “Fun fact: the Dolomites aren’t going anywhere. But you’re about to get a lot closer.”
10. “Apfelstrudel waits at the end of the trail. Motivation level: unlocked.”

**Suggested quotes (wording and attribution to be verified before launch)**

- “The mountains are calling and I must go.” – John Muir (letter, 1873)
- “A journey of a thousand miles begins with a single step.” – Lao Tzu (Tao Te Ching; wording varies by translation)
- “Because it’s there.” – George Mallory (1923, when asked why he wanted to climb Everest)
- “It is not the mountain we conquer, but ourselves.” – widely attributed to Sir Edmund Hillary (attribution disputed, verify or drop)

**Videos:** to be provided by the group. Requirements: short (under about 3 minutes), available on YouTube with embedding allowed, suitable for all members, any language.

**Mood tags:** every item can be tagged tired, no time, bad weather, sore muscles, just lazy, or none (works for any mood).

## 6. Screen inventory

### 6.1 Navigation map

**Phone (bottom bar):** Home · Progress · **Log (large centre button)** · Motivation · More

**Desktop (left sidebar):** Home · Feed · Progress · Motivation · Resources · Profile · Settings · Organizer (Organizers only), with a prominent “Log activity” button at the top.

- **Home**
  - Greeting, countdown, weekly goal progress, group challenge, group badges, recent feed, “I need some motivation” button
  - Feed (full list)
- **Log activity** (opens over the current screen)
  - Manual form
  - Import file
- **Progress**
  - Analysis (7 days / 4 weeks / since start)
  - Goals
  - Badge shelf
- **Motivation**
  - Mood picker, item view, favorites
  - Suggest content
- **More** (phone only)
  - Feed, Resources, Profile, Settings, Organizer
- **Resources**
  - Category list, search, suggest a link
- **Profile**
  - Avatar and name, badge shelf, favorites, own activity history
- **Settings**
  - Weekly email, Quiet Astro, group comparison, data export, account deletion
- **Organizer**
  - Approval queue, content flags, group challenge, members and invite code, trek date, group health and analytics

### 6.2 Screens in detail

| Screen | Purpose and content | Astro moment | Phone vs desktop |
| --- | --- | --- | --- |
| Welcome and sign-in | App name, short pitch, email and invite code fields, “send me a link” button, confirmation message | Large wave pose, welcome line | Single centred card on both |
| Profile setup | Display name, avatar picker (emoji or Astro pose), privacy note with acknowledgement, optional first goal, email opt-in | Cheer at the end | Step-by-step on phone, one page on desktop |
| Home | Greeting, countdown (if set), weekly goal bars, group challenge bar, group badges, “I need some motivation” button, last feed entries | Greeting and a tip of the day | Stacked cards on phone, two columns on desktop |
| Log activity | Type chips, date, duration, optional fields in an “more details” section, effort slider, notes, import button | Celebration after saving, new badges | Full-screen sheet on phone, dialog on desktop |
| Activity detail | Details of a session, edit and delete (own only), cheers received | Small comment | Same layout, wider on desktop |
| Feed | Chronological list of group activities with cheer buttons, weekly highlights at the top | Empty state, highlights comment | Single column, with sidebar highlights on desktop |
| Analysis | Range switcher, totals, weekly bars, activity mix, training load and trend, optional group comparison | Comment on the week, hints on jumps | Charts stack on phone, grid on desktop |
| Goals | Weekly goals with progress, edit goals, current group challenge and history | Reactions at 50% and 100% | Cards |
| Badge shelf | Earned badges, teasers for the next ones, climbing ladder with mountain illustration | Hover or tap shows the Astro line | Grid, 3 columns on phone, 6 on desktop |
| Motivation | Mood picker, item (pep talk, quote or video), Another one, heart, next-step nudge | Astro intro on every item | Full-width card on both |
| Favorites | The member’s saved items | Empty state | List |
| Resources | Search, category filters, link cards, “suggest a link”, report broken link | Tip in the header | List on phone, grid on desktop |
| Profile | Avatar, name, badges, own history, own totals | Small wave | Single column |
| Settings | Email opt-in, Quiet Astro, group comparison toggle, export, delete account | Confirmation messages | Single column |
| Organizer: approval queue | Pending videos, quotes and links with approve, edit and reject | Empty state when all done | Table on desktop, cards on phone |
| Organizer: members and invite | Member list, invite code, regenerate, remove member, trek date | Small comment | Same |
| Organizer: challenge | Create or end a group challenge | Celebration preview | Form |
| Organizer: group health | Anonymous counts and analytics summary (see section 9) | None | Cards |
| Error, not found, offline notice | Friendly explanation and a way back | Oops pose | Same |

## 7. Data model

The app serves **one group** in version 1. Data lives in a PostgreSQL database (Supabase, EU region). Names are indicative.

| Entity | Key fields |
| --- | --- |
| profiles | id (matches the sign-in account), display name, avatar (emoji or pose key), role (member or organizer), weekly email opt-in, quiet Astro, show group comparison, privacy note acknowledged at, created at |
| group settings (one row) | invite code, trek date (optional) |
| activities | id, user, date, type (hiking, running, cycling, stairs, strength, mobility, other), duration in minutes, distance km, elevation m, average heart rate, effort 1–10, notes, source (manual or import), “only totals” flag, created and updated at |
| cheers | activity, user, reaction type, created at (one per user and activity) |
| user badges | user, badge key, earned at |
| group badges | badge key, earned at |
| goals | id, user, metric (hours, ascent, distance, sessions), weekly target, active flag |
| challenges | id, metric, target, start and end date, status, created by |
| motivation items | id, kind (pep talk, quote, video), text, author or source, YouTube video id, language, mood tags, status (pending, approved, rejected, broken), submitted by, approved by |
| favorites | user, motivation item |
| resources | id, title, description, category, URL, status (pending, approved, rejected, broken), submitted by, approved by |
| flags | id, target type (video or link), target id, reported by, created at |

**Notes**

- The badge catalogue, Astro message library and the starter content for motivation items and resources live in **editable content files** in the project and are loaded into the database where needed.
- Training load, trends, totals and goal progress are **calculated** from activities and are not stored as separate values.
- Imported files are never stored. Only the summary values above are saved.
- The “recently shown” list of the motivation page is kept on the member’s own device only, so the server holds no history of what someone watched.
- **Access rules (row-level security):** every signed-in member can read activities, cheers, badges and approved content. Members can create, change and delete only their own activities, cheers, goals and favorites. Activities marked “only totals” expose only their numbers to others. Organizers can manage content, challenges and the trek date, and can remove members. Nobody can edit another member’s activities.

## 8. Tech stack and non-functional requirements

### 8.1 Tech stack

- **Frontend and app:** Next.js with TypeScript, deployed on Vercel.
- **Database and sign-in:** Supabase in an EU region (Frankfurt), with passwordless email links.
- **Email:** a transactional email service (for example Resend) for sign-in links and the weekly recap, with an EU region where available.
- **Charts:** a lightweight charting library, styled to match the playful look.
- **PWA:** web app manifest and icons so the app can be installed to the home screen. No offline mode and no push notifications in version 1.

### 8.2 Look and feel

Playful, sticker-like style with rounded shapes, bold outlines and large friendly buttons. The palette is inspired by the Dolomites at sunrise: warm pinks and oranges against deep alpine blue-green, with small illustrated mountains and trail markers as decoration. Light and dark modes are both supported. Motion is light and playful but respects the system “reduce motion” setting.

### 8.3 Non-functional requirements

| Area | Requirement |
| --- | --- |
| Responsiveness | Phone-first layout that scales up to desktop. Main actions reachable with one thumb on a phone. |
| Browsers | Current and previous version of Chrome, Safari, Firefox and Edge, including iOS Safari and Android Chrome. |
| Performance | Usable first screen within about 3 seconds on a typical phone over a mobile connection. Logging a session saves in under 1 second on a normal connection. |
| Accessibility | Good colour contrast in both modes, touch targets of at least 44 px, keyboard operation on desktop, text alternatives for Astro images, no information conveyed by colour alone. |
| Privacy | EU data region, invite-only access, no third-party behaviour tracking, minimal data, self-service export and deletion, short plain-language privacy note, YouTube loaded only after a tap. |
| Security | Encrypted connections, row-level access rules, invite code required to join, no secrets in the browser, regular dependency updates. |
| Reliability | Friendly error screens. Check the backup options of the chosen database plan, and rely on the member data export as an extra safety net. |
| Cost | Aim to stay within free tiers for a group of this size. Check current limits before launch, including whether an inactive free database may be paused. |
| Maintainability | Content (badges, Astro lines, resources, motivation items) is edited in plain files without changing code. Single mascot component so artwork can be swapped in one place. |
| Localisation | English only now. All text kept in one place so German can be added later. |

## 9. Analytics and monitoring plan

### 9.1 Principles

The app collects **no third-party behaviour tracking** such as session recordings, advertising trackers or per-person click profiles. Monitoring and analytics are limited to what is needed to keep the app healthy and to understand overall use. No health values are ever sent to monitoring or analytics tools.

### 9.2 App health monitoring

- **Error monitoring:** an EU-hosted error tracking tool (for example Sentry’s EU region) catches crashes and failed imports. Reports contain **no training data** and no personal details beyond an anonymous ID.
- **Performance and uptime:** the basic data that Vercel provides.
- Alerts go to the Organizers’ email address. Errors from file imports are grouped by file type to show which formats cause problems.

### 9.3 Usage analytics

- A **cookieless, aggregate-only** tool (for example Plausible EU or Vercel Web Analytics). It stores no personal profiles and sets no cookies, so no cookie banner is needed. The privacy note mentions it in one sentence.
- **Events counted:** page views, “log activity” started and saved, import versus manual entry, import errors, motivation button used, mood picker used, favorite saved, resource opened, badge shelf opened, weekly email opt-in.
- Events carry no user id and no health values.
- The dashboard is visible to **Organizers only**.

### 9.4 “Group health” page (Organizers only)

Built from the app’s own database counts, anonymous and without names:

- Active members this week.
- Sessions and total hours this week and in total.
- Number of members with no session in 14 days or more (a number only).
- Pending submissions and flagged content.

*Known limitation:* in a small group, a number such as “inactive members” can still hint at who is meant. The page is therefore for Organizers only and is never shown to Members.

### 9.5 Success measures

The measures from section 1.4 are checked with these numbers: weekly active members, sessions per active member per week, share of imports that succeed, and use of the motivation button.

## 10. Roadmap and open questions

### 10.1 Phased roadmap

| Phase | Scope |
| --- | --- |
| **Phase 1: MVP** | Invite sign-in, profile, activity logging, GPX and TCX import, feed with cheers, analysis (7 days and 4 weeks), core badges, Astro message library, “I need some motivation” page, resources with Organizer approval, Organizer tools, privacy note, export and delete, error monitoring and usage analytics, PWA install |
| **Phase 2: Engagement** | Personal weekly goals, group challenge, group badges, favorites, mood picker refinements, analysis “since start” and group comparison, countdown, weekly email, in-app reminders, FIT import |
| **Phase 3: Polish and ideas** | German interface, clickable mockups or visual refinements, more badges and Astro content, better resources search, push notifications, Garmin developer-program integration (needs approval and is optional) |

The order inside Phase 1 can be adjusted: sign-in, logging and Astro come first so the group can start training early.

### 10.2 Open questions

1. **Astro artwork:** who supplies the official poses, and has the group checked Salesforce’s guidelines for this kind of use?
2. **App name:** Gams Gone Wild is a working title. Alternatives: Summit Squad, Dolo-Mighty, Astro’s Trail Crew, Gipfel-Crew.
3. **Trek date and start date:** when is the trek and when should training start in the app?
4. **Content from the group:** starting videos, extra resource links and any favourite quotes.
5. **Organizers:** who are the 1–2 Organizers?
6. **Tuning:** badge thresholds, the training-load scale and the 30% and 50% trend hints should be reviewed after 2–4 weeks of real use.
7. **Facts to verify before build:** quote wording and attribution, peak heights, current Garmin Connect export steps, FIT file support in the browser.
8. **Health data and consent:** training data such as heart rate counts as health-related data under European privacy law. A short legal check of the consent text and privacy note is recommended. This spec is not legal advice.
9. **Hosting limits:** current free-tier limits, backups and inactivity rules for the database, and the email provider’s EU options.
10. **Group health privacy:** whether the “inactive members” number is acceptable in such a small group, or should be removed.
11. **Future growth:** version 1 supports a single group. Multiple groups or later invitations of outsiders are not covered.
