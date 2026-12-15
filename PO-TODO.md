# Product owner to-do

Derived from the 2026-12-11 decision session. Spec IDs point to the governing rule.

## 1. Before coding starts

- [x] Create the GitHub repository and enable GitHub Issues.
- [ ] Create the coding agent's own GitHub account (machine user or GitHub App). It may push branches and open PRs only: no approve, no merge, no admin (AGENTS.md, SC-020).
- [ ] Protect `main`: PR required, 1 CODEOWNERS approval, required CI checks, branch up to date before merge, squash merge only. Add `CODEOWNERS` naming yourself.
- [ ] Turn on GitHub secret scanning and push protection.
- [ ] Create the Vercel project with function region `fra1` and connect the repo for PR previews.
- [ ] Create the Supabase project in `eu-central-1`.
- [ ] Create a Resend account in `eu-west-1`. Verify a sending domain; Resend needs a domain you own to email members. Point Supabase Auth custom SMTP at Resend.
- [ ] Create a Sentry organization in the EU data region (`de.sentry.io`).
- [ ] Choose the Organizer alert email address and set it as the Sentry alert recipient (FR-13.6).
- [ ] Generate `CRON_SECRET` and store it only in Vercel environment variables (SC-014, SC-004).

## 2. While the agent builds

- [ ] Review and approve every agent PR. Merge only with green CI.
- [ ] Tick the security checklist before approving PRs that touch auth/sessions, RLS, the import reader, analytics/error reporting, scheduled jobs, or `docs/SECURITY.md`.
- [ ] Choose an EU storage location for backups and start the weekly encrypted database dump (SC-015).

## 3. Launch gate (all required before going live)

- [ ] Fill in the SECURITY.md provider verification record: regions, lockfile pins, keep-alive cron, backups, free-tier and email limits, each with a date (SC-015).
- [ ] Write the privacy note covering every FR-1.9 point. Have someone with privacy know-how review it, then approve it (OD-010).
- [ ] With the Organizers, add at least one resource per category (6 total). Confirm the 10 pep talks are in. Videos are optional (FR-7.17, FR-8.8, OQ-1).
- [ ] Fact check (OQ-3):
  - Confirm the Garmin Connect export steps on the live site (FR-3.9).
  - Export a real run, ride, and hike as GPX and TCX, and check the activity labels map correctly (FR-3.13).
- [ ] Sign off the launch gate (AGENTS.md).

## 4. Not launch-blocking

- [x] Check Salesforce brand guidelines for Astro (DQ-1).
- [ ] Supply the 12 Astro poses as `astro-<pose>.png` or SVG (square 1024 × 1024 recommended): wave, cheer, celebrate, highfive, flex, hike, think, sleep, point, oops, summit, snack. Until then the app shows a placeholder and emoji avatars.
- [ ] Fix the typo "Games Gone Wild" in `_docs/REQUIREMENTS.md` line 5.

## 5. After launch

- [ ] 2–4 weeks after launch: review badge thresholds, the light/steady/strong scale, and the 30%/50% trend hints with the Organizers (OQ-2).
- [ ] Watch Sentry alerts, especially failed imports and failed recaps.
- [ ] Decide whether and when to add FIT import (AQ-6).

## 6. After the trek (from 23 July 2027)

- [ ] Decide with the Organizers whether to keep the app and its data or shut it down (OQ-10).
