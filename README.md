# Gams Gone Wild

A playful, responsive web app that helps our hiking group get fit for next summer's multi-day Dolomites trek. Members log their training (by hand or by uploading a Garmin file), see how their fitness develops, earn badges and goals, and get cheered on by **Astro**, the Salesforce community mascot.

The app covers the **preparation phase only**. It does not track the trek itself.

## Features

- Log, edit and delete training sessions; import from Garmin and other device files
- Personal progress views: last 7 days, last 4 weeks, since start
- Badges (member and group), goals, group feed, cheers and an "I need some motivation" button
- Curated resource library with extra exercises and preparation tips
- Weekly recap email, passwordless sign-in with a magic link and a shared invite code
- Organizer tools: approvals, group challenge, trek date, invite code

## Tech stack

Next.js (App Router), React, TypeScript, Supabase (database and auth), Resend (email), Sentry (error reporting), Vercel (hosting and cron). Tests use Vitest, React Testing Library and Playwright.

## Getting started

Requirements: Node.js 24 and pnpm.

```bash
pnpm install
cp .env.example .env.local   # then fill in the values
pnpm dev
```

`.env.example` lists the variable names and what each one is for. Never commit real values.

## Commands

| Command                             | Purpose                                      |
| ----------------------------------- | -------------------------------------------- |
| `pnpm dev`                          | Start the development server                 |
| `pnpm build` / `pnpm start`         | Production build and server                  |
| `pnpm lint`                         | ESLint                                       |
| `pnpm typecheck`                    | TypeScript check                             |
| `pnpm test`                         | Unit and component tests with coverage       |
| `pnpm test:e2e`                     | Playwright end-to-end tests                  |
| `pnpm test:db`                      | Database tests                               |
| `pnpm seed`                         | Load seed content (badge catalogue and more) |
| `pnpm launch:check`                 | Pre-launch checks                            |
| `pnpm format` / `pnpm format:check` | Prettier                                     |

## Documentation

The specification in `_docs/` is the source of truth for product behavior, architecture, security and design:

- `_docs/REQUIREMENTS.md`
- `_docs/ARCHITECTURE.md`
- `_docs/SECURITY.md`
- `_docs/DESIGN.md`

`AGENTS.md` describes the workflow: branches, commits, pull requests, CI gates and review. In short: `main` is protected, changes land through pull requests, and CI must be green.

## Badge images

Badge pictures live in `public/badges/<badge-key>.png`, where the key is the badge's key in `content/seed/badge-catalogue.json`. A missing picture falls back to `public/badges/_default.png`.
