# AGENTS.md

@_docs/REQUIREMENTS.md
@_docs/ARCHITECTURE.md
@_docs/SECURITY.md
@_docs/DESIGN.md

This file is the repository's agent operating guide. It defines no product behavior, frontend design language, security control, or architecture decision.

## Resolved repository decisions

- **OD-001 — Canonical specification paths:** **RESOLVED.** The authoritative files are `_docs/REQUIREMENTS.md`, `_docs/DESIGN.md`, `_docs/ARCHITECTURE.md`, `_docs/SECURITY.md`, and this root `AGENTS.md`. `_docs/REQUIREMENT_TEMPLATE.md` and `_docs/logo.svg` are protected inputs.

## Authority

- The imported files and `_docs/REQUIREMENT_TEMPLATE.md` are the specification. Nothing else defines product behavior, architecture, security, or design.
- Do not resolve in code anything the specification leaves silent, conflicting, `UNKNOWN`, `TO BE DECIDED`, `DEFERRED`, or listed as an open question (`OQ-*`, `AQ-*`, `DQ-*`, `OD-*`). Raise a decision issue and leave the item unresolved.
- Do not introduce a framework, library category, or external service that `ARCHITECTURE.md` does not name; propose the specification change first.
- A change that alters specified behavior updates the affected specification file in the same change.
- Never renumber, reuse, or silently remove specification IDs.

## Issues

- Issue tracker: GitHub Issues in the project's GitHub repository.
- Every leaf implementation issue MUST follow `_docs/REQUIREMENT_TEMPLATE.md`. Epic, workstream, and decision issues use concise purpose-specific bodies that link to affected specification IDs and issues.

## Workflow

### Agent identity

- The coding agent MUST work through its own GitHub account (a machine user or GitHub App), never the project owner's credentials. It may push branches and open pull requests. It MUST NOT approve, merge, or change branch protection.

### Commands

- Package manager: pnpm. Commands: `pnpm install`, `pnpm dev`, `pnpm build`, `pnpm lint` (ESLint with the Next.js config), `pnpm typecheck` (`tsc --noEmit`), `pnpm test`, `pnpm format` (Prettier).

### Tests

- Vitest for units, React Testing Library for components, Playwright for end-to-end flows.
- Coverage: at least 80% of lines overall. 100% for training load, trend hints, badge rules, goal progress, the import reader and activity-type mapping, and authorization checks.
- Every `Verification` line of an ACTIVE `SC-###` rule has at least one automated test.

### Branches, commits, pull requests

- `main` is protected; changes land only through pull requests and squash merge.
- Branch names: `type/issue-number-short-name`, for example `feat/12-activity-import`.
- Commits follow Conventional Commits with types `feat`, `fix`, `docs`, `test`, `refactor`, `chore`.
- Each pull request links its issue and lists the affected specification IDs.

### CI and merge gates

- GitHub Actions on every pull request. All of these must pass: lint, typecheck, tests with coverage targets, Playwright, build, `pnpm audit --audit-level=high`, and a secret scan. Vercel creates a preview per pull request. The branch must be up to date with `main` before merging.

### Review and approval

- The project owner is the sole `CODEOWNERS` entry and required approver: one approval plus green CI. No second reviewer is required.
- A pull request touching authentication or sessions, access policies or RLS, the import reader, analytics or error reporting, scheduled-job triggers, or `_docs/SECURITY.md` needs the security checklist in its description ticked by the owner before approval.
- A pull request authored by the owner may be merged with admin override only when CI is green and the checklist is ticked, and the description must state it.
- Launch gate, signed by the owner: SC-015 provider verification record complete, privacy note approved (`OD-010`), launch content present (FR-7.17, FR-8.8), and pre-launch fact check done (OQ-3).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
