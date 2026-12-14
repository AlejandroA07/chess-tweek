# Chess Tweek — Agent Guide

Chess Tweek is a local-first chess training web app for macOS. Stage status and the next immediate action live only in `docs/planning/03-delivery-plan.md` under "Current stopping point"; read them there.

This file is the source of truth for coding agents. Keep it aligned with the repository's current, verified state.

## Current architecture

| Path | Responsibility |
|---|---|
| `docs/planning/` | Product decisions, architecture, acceptance checks, and ordered slices. |
| `docs/app-material/DESIGN.md` | Canonical visual system and Stage 1 design acceptance contract. |
| `docs/app-material/` | Local prompts, owner-approved references, and supporting design exports. |
| `docs/dev/` | Implementation truth after application work begins. |
| `src/` | Spring Boot application and backend tests. |
| `frontend/` | React interface and frontend tests. |
| `scripts/verify.mjs` | Complete repository verification gate. |
| `.github/workflows/verify.yml` | Runs the gate on every PR and push to `main` on macOS, and its frontend steps (install, build, tests, lint, browser tests) on Windows until Phase 3 of `16-platform-upgrade-plan.md` makes the whole gate run there. A PR that changes only Markdown files runs only the whitespace check on its change. A newer commit cancels the older run of the same branch. Both checks must pass. |

The application foundation is a Spring Boot process that serves the built React interface and a local API on `127.0.0.1`. SQLite persistence, Flyway migrations, and executable module boundaries are implemented under `shared.database` and `ArchitectureTest`. Every user-facing view must use `docs/app-material/DESIGN.md` as its only visual source of truth.

The approved foundation stack is Java 25, Spring Boot 4.1, Maven, SQLite/JDBC/Flyway, and a React 19/TypeScript/Vite 8 interface. Spring Boot serves the built interface as one local macOS application bound to `127.0.0.1`. The responsive shell uses self-hosted project fonts, a header with seven allowlisted destinations and keyboard-operable drop-down sub-menus (a compact menu on narrow windows), including the Training views and the Openings explorer. Dashboard, Training, Games, Puzzles, and Openings open on a dashboard: a page title and the shared `DashboardCards` (centred, equal-size cards with a status line each), with no introduction text at the top of the page. Dashboard shows a tall summary card (one Ratings box with the Lichess and Chess.com Rapid ratings, then stored numbers) beside one card per destination except Admin. Training opens on the Training Dashboard; its sub-menu holds that dashboard, Guided Game, Guided Reasoning, Openings Puzzles, Fork families (fork puzzles grouped by the piece that forks, each in four rating packages that start with the fewest pieces; `training.PatternFamilies`, migration V43), and the Thinking Guide, which replaced the Grandmaster Thinking Method course: four cards played against Stockfish's best moves with the Guided Reasoning questions beside the board, all playable: Opening Readiness (the London System or the Caro-Kann Defense from the starting position until the owner castles, within 10 moves, every move judged and kept as a branch), then Active Middlegame Play (5 moves) and Calculation, Attack and Defense, and Plans (10 moves), and Conversion and Endgame, played out to checkmate, stalemate, or a draw by the rules, each continuing a line the owner kept from the card before (`training.ThinkingGuideLines`, migration V41). Guided Reasoning practises the owner's Hard to Solve Own Puzzles with every question to ask before a move beside the board, Openings Puzzles (which replaced Puzzle Loop; its old address redirects) serves library Puzzles from the owner's London System and Caro-Kann Defense by variation, each with an Opening and a Middlegame package at 1600–1999, percentage progress, and the variation's starting position on a second board beside the puzzle, and Guided Game is one screen: a board ready to play from the starting position or one of the owner's mistakes, with Flip board to change sides, against the most played Lichess replies at 1400–1999 (a chosen rank, a random range of ranks, or Manual, Stockfish where none were played), judging every owner move at once and naming only the errors, with the evaluation bar after the owner's last move and take-backs; the reply settings, the Lichess lists, and Stockfish's two best moves stay folded until asked for. Games opens on the Games Dashboard, with All Games, Lichess Games, Chess.com Games, Analyzed Games, Favorite Games, and Saved Playthroughs as pages of their own; games are fetched only on Admin, which also has the switch for the automatic analysis of the owner's moves in every Chess.com game: off at every start, one game at a time on one low-priority Stockfish thread with a minute's rest, giving way whenever the owner uses the engine. Openings opens on the Openings Dashboard, with Explorer, My Openings (the noted positions), Studies, and Repertoires (a viewer of named White or Black repertoires with Lichess-based coverage, gaps, and PGN export, and the repertoire trainer, which fills each repertoire with Stockfish's best moves against the most played Lichess replies and drills them with spaced repetition; moves are not edited by hand) as pages of their own; it also holds "Study this variation" and the playthrough with Stockfish, whose saved playthroughs are listed under Games and reopen under Openings.

## Commands

- Start the packaged macOS application: `./scripts/start.sh`
- Full verification gate: `node scripts/verify.mjs`
- Frontend development server with live refresh: `pnpm frontend:dev`, alongside `./scripts/start.sh`; open `http://127.0.0.1:5173`
- Frontend tests: `pnpm frontend:test`
- Frontend production build: `pnpm frontend:build`
- Frontend lint: `pnpm frontend:lint` (ESLint; part of the gate; fails on any warning, and disable comments have no effect).
- Frontend browser tests: `pnpm frontend:e2e` (Playwright Test on the built interface with every `/api` request answered in the test; run `pnpm frontend:build` first; part of the gate).
- Backend tests and package: `./mvnw clean verify` (every Java compiler warning fails the build).

Use Java 25, Node 24, and pnpm. The Puzzle corpus import and its tests use the Homebrew `zstd` binary (`brew install zstd`); Stockfish analysis uses Homebrew Stockfish. `scripts/verify.mjs` enforces the required runtime versions and is the only definition of done for any change beyond documentation. A change made only to Markdown documentation that no test or build reads needs only `git diff --check`; pull-request CI then runs only that check on the change too, while pushes to `main` always run the full gate.

## Secrets and security

- There are no project secrets.
- Never read, print, or commit future runtime secrets or OAuth tokens.
- Local harness paths and future `var/` runtime data are excluded through `.git/info/exclude`.
- All future endpoints require explicit authorization, boundary validation, safe errors, and parameterized data access.

## Laws

- Work only on branches named `feature/<topic>`, never directly on `main`.
- After verification, commit coherent work on the current `feature/<topic>` branch. When the task calls for remote publication, push only that explicit branch to `origin`. The owner alone merges.
- Never add application code on a planning, documentation, or wording branch.
- Never introduce a second visual system or copy generated UI code; implement `docs/app-material/DESIGN.md` with project tokens and CSS Modules.
- Never add a dependency without first proposing it to the owner.
- Never weaken or remove a test to make a gate pass.
- Never silence a lint or compiler warning: no disable comments or `@SuppressWarnings`, and no turning a rule off or down. Fix the code.
