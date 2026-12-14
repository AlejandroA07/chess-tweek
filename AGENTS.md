# Chess Tweek — Agent Guide

Chess Tweek is a local-first chess training app for one owner on macOS: a Spring Boot process serves the built React interface and a local API on `127.0.0.1`, with SQLite, Flyway, and native Stockfish. This file holds only what every session needs; everything else is reached through the pointers below.

## Where to look

| Need | Source |
|---|---|
| What is in review, left to do, or waiting for an owner check | `gh pr list`, `gh issue list` (rules: `docs/agents/issue-tracker.md`) |
| Domain words (Puzzle, Own Puzzle, Training List, …) | `GLOSSARY.md` (rules: `docs/agents/domain.md`) |
| Why the architecture and scope are as they are | `docs/adr/` |
| A feature's owner-decided rules | `docs/specs/<feature>.md`, cited from the code that implements it |
| Any user-facing view | the tokens in `frontend/src/styles/tokens.css` and existing CSS Modules; a new design document comes with the visual rework (`docs/specs/platform-upgrade.md`) |
| How a feature behaves today | the code and its tests; module boundaries are enforced by `ArchitectureTest` |

## Commands

- Start the packaged app: `./scripts/start.sh`
- Full verification gate: `node scripts/verify.mjs` (the only definition of done for any change beyond Markdown documentation)
- Docs check: `node scripts/check-docs.mjs` (part of the gate)
- Frontend dev server with live refresh: `pnpm frontend:dev` alongside `./scripts/start.sh`; open `http://127.0.0.1:5173`
- Frontend: `pnpm frontend:test`, `pnpm frontend:build`, `pnpm frontend:lint` (fails on any warning), `pnpm frontend:e2e` (Playwright on the built interface with every `/api` request answered in the test; build first)
- Backend tests and package: `./mvnw clean verify` (every Java compiler warning fails the build)

Use Java 25, Node 24, and pnpm; `scripts/verify.mjs` enforces the versions. The Puzzle corpus import and its tests need Homebrew `zstd`; analysis needs Homebrew Stockfish.

A change made only to Markdown needs only `node scripts/check-docs.mjs` and `git diff --check`; pull-request CI runs only those on such a change, while pushes to `main` always run the full gate. CI (`.github/workflows/verify.yml`) runs on macOS and, for the frontend steps, Windows; both checks must pass.

## Documentation rules

- Record status in GitHub, never in the repository: the PR description says what changed, how it was verified, and what the owner should check (`.github/pull_request_template.md`); work left to do is an issue.
- Keep this file to commands, laws, and pointers. A product description, feature list, or status here goes stale and costs every session tokens.
- New documents go only in `docs/adr/` (`NNNN-slug.md`, only for a hard-to-reverse, surprising decision with a real trade-off), `docs/specs/` (a feature's owner-decided rules), `docs/design/`, `docs/agents/`, or `docs/research/` (cited research the owner asked for). `scripts/check-docs.mjs` enforces this and every doc link.
- Flyway migrations are never edited, including their comments: some cite doc paths that no longer exist, and git history holds those documents.

## Secrets and security

- There are no project secrets. Never read, print, or commit runtime secrets or OAuth tokens.
- Local harness paths and `var/` runtime data are excluded through `.git/info/exclude`.
- Every endpoint requires explicit authorization, boundary validation, safe errors, and parameterized data access.

## Laws

- Work only on branches named `feature/<topic>`, never directly on `main`.
- After verification, commit coherent work on the current `feature/<topic>` branch. When the task calls for remote publication, push only that explicit branch to `origin`. The owner alone merges.
- Never add application code on a planning, documentation, or wording branch.
- Never introduce a second visual system or copy generated UI code; style views with the tokens in `frontend/src/styles/tokens.css` and CSS Modules.
- Never add a dependency without first proposing it to the owner.
- Never weaken or remove a test to make a gate pass.
- Never silence a lint or compiler warning: no disable comments or `@SuppressWarnings`, and no turning a rule off or down. Fix the code.
