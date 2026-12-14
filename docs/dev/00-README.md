# Development documentation

Delivery status and the next step live in [`../planning/03-delivery-plan.md`](../planning/03-delivery-plan.md) under "Current stopping point".

The database is a local `var/chess-tweek.db` file with Flyway migrations, WAL journaling, foreign keys, normal synchronization, a five-second busy timeout, and at most two pooled connections. Run `node scripts/verify.mjs` for the complete gate.

The interface now uses the canonical design tokens and shared shell at desktop and compact widths. Training is the sixth first-class destination and the Dashboard links to its guided course; remaining unimplemented destinations keep their empty first-use explanations without exposing future actions.

| File | What it contains | Kind |
|---|---|---|
| `00-README.md` | Current implementation-documentation state and index. | living topic doc |
| `2026-07-22-macos-target.md` | Records the macOS-only product target and Stockfish integration decision. | dated report |
| `2026-07-22-canonical-design.md` | Records the canonical visual direction and design-system gate. | dated report |
| `2026-11-09-database-foundation.md` | Records the SQLite, migration, architecture-test, and resource decisions. | dated report |
| `2026-11-10-stage1-interface-foundation.md` | Records the completed responsive interface and verification evidence. | dated report |
| `2026-11-10-lichess-oauth-start.md` | Records the first Stage 2 OAuth boundary and its deferred work. | dated report |
| `2026-11-10-lichess-oauth-callback.md` | Records callback validation, token exchange, and sealed cookie storage. | dated report |
| `2026-11-10-lichess-session.md` | Records sealed-session validation, account status, and logout. | dated report |
| `2026-11-10-lichess-connection-ui.md` | Records account UI, safe callback messages, and manual OAuth-start evidence. | dated report |
| `2026-11-11-lichess-game-retrieval.md` | Records the protected, bounded Stage 3 Part 1 retrieval boundary. | dated report |
| `2026-11-11-game-catalog-storage.md` | Records the durable, validated Stage 3 Part 2 game catalog. | dated report |
| `2026-11-11-game-catalog-interface.md` | Records the authorized Stage 3 Part 3 catalog API and card interface. | dated report |
| `2026-11-11-game-retrieval-controls.md` | Records the manual Stage 3 Part 4 retrieval panel and catalog refresh. | dated report |
| `2026-11-11-game-catalog-filter-foundation.md` | Records the server-backed result, color, and sort filter foundation. | dated report |
| `2026-11-13-game-catalog-remaining-filters.md` | Records the remaining server-backed catalog filters and validation. | dated report |
| `2026-11-13-game-catalog-selection.md` | Records eligible single-game and exact filtered-group selection. | dated report |
| `2026-11-13-game-retrieval-write-counts.md` | Records exact new, updated, and unchanged retrieval accounting. | dated report |
| `2026-11-13-game-rating-change.md` | Records the owner's validated per-game Lichess rating change. | dated report |
| `2026-11-13-dashboard-rating-context.md` | Records the Dashboard rating history and bot record built from stored games. | dated report |
| `2026-11-13-no-stale-app-page.md` | Records why the browser kept an old page and the caching fix. | dated report |
| `2026-11-13-stockfish-health.md` | Records Stockfish detection, the bounded UCI health check, and Admin engine status. | dated report |
| `2026-11-14-engine-benchmark-profile.md` | Records the benchmark, node budgets, and stored analysis profile. | dated report |
| `2026-11-14-analysis-rules.md` | Records expected score, move labels, forced-mate rules, the second pass, and game phases. | dated report |
| `2026-11-14-single-game-analysis.md` | Records background single-game analysis, Stockfish output parsing, immutable versions, and the analysis API. | dated report |
| `2026-11-14-games-analysis-controls.md` | Records Games card analysis controls, the progress panel, and per-side status badges. | dated report |
| `2026-11-14-game-review-data.md` | Records the game review endpoint, statistics, evaluations, and readable engine lines. | dated report |
| `2026-11-15-tactic-labels-coach-cards.md` | Records the proven tactic labels and the Why?, threat, and training coach cards. | dated report |
| `2026-11-14-game-review-page.md` | Records the game review page: board, moves, evaluation graph, side tabs, statistics, and findings. | dated report |
| `2026-11-16-catalog-two-sites.md` | Records the source-scoped catalog and analysis foundation shared by Lichess and chess.com. | dated report |
| `2026-11-16-chesscom-retrieval.md` | Records bounded chess.com retrieval, username persistence, parsing, and catalog storage. | dated report |
| `2026-11-16-chesscom-interface.md` | Records chess.com controls on Admin, Games, and Dashboard. | dated report |
| `2026-11-16-guided-training-method.md` | Records the standalone Grandmaster Thinking Method course, protected progress boundary, original content, and interface. | dated report |
| `2026-11-18-puzzle-library-foundation.md` | Records the shared Puzzle Library schema, bounded local importer, stable course references, and security limits. | dated report |
| `2026-11-19-full-puzzle-corpus.md` | Records the manual full Lichess Puzzle corpus lifecycle, corrected record rules, indexed selection, and target-Mac measurements. | dated report |
| `2026-11-20-puzzle-performance-core.md` | Records account Puzzle attempts, server-checked solving, the performance list rules, exclusion-aware selection, and retention. | dated report |
| `2026-11-20-puzzle-dashboard.md` | Records the Puzzles dashboard, the Random and By Category player, the category endpoint, and board line support. | dated report |
| `2026-11-21-puzzle-repetition.md` | Records the normal-Puzzle Repetition dashboard, Practice Sessions, the Mastered view and practice, and migration V13. | dated report |
| `2026-11-22-method-puzzle-performance.md` | Records guided-method Exercises as full Puzzle attempts that update the shared Training List state, and the new course exercise endpoints. | dated report |
| `2026-11-23-own-puzzle-creation.md` | Records Own Puzzle creation from completed My Moves analyses, migration V14, and the rule that a completed side is never analyzed again. | dated report |
| `2026-11-23-own-puzzle-training.md` | Records Own Puzzle attempts, Training Lists, New, Discard, and Restore, repetition and Mastered practice by group, the shared attempt engine, migration V15, and the Own Puzzle endpoints. | dated report |
| `2026-11-26-my-openings.md` | Records the expandable opening list and personal browser-stored preferences. | dated report |
| `2026-11-25-focused-training-layout.md` | Records focused board layouts and the Training dashboard refresh. | dated report |
| `2026-11-24-dashboard-layout.md` | Records the Dashboard and shell layout refresh. | dated report |
| `2026-11-23-own-puzzles-interface.md` | Records the Own Puzzles screens, the site filter and random order for New Own Puzzles, the shared puzzle player, and Game Review links to one move. | dated report |
| `2026-11-23-more-named-tactics.md` | Records the Stage 8B named motifs, their proof rules, `lineIndex`, the coach wording, and the startup refresh of Own Puzzle tactic labels. | dated report |
| `2026-11-24-refresh-on-rules-change.md` | Records the tactic rules version, migration V16, and the Own Puzzle label refresh that runs once after each rules change. | dated report |
| `2026-11-24-positional-observations.md` | Records the Stage 8B measured positional observations, their matched-position rules and thresholds, the only-move signal, and the coach wording. | dated report |
| `2026-11-26-pattern-ladders.md` | Records Stage 9 Part 1 pattern ladders by rating package. | dated report |
| `2026-11-26-fast-ladder-and-jump.md` | Records Stage 9 Part 2: jumping inside a ladder package and the fast ladder. | dated report |
| `2026-11-26-opening-explorer-backend.md` | Records Stage 10 Part 1: explorer positions, the My games position index (V19), the cached Lichess explorer proxy (V20), and the explorer endpoints. | dated report |
| `2026-11-27-openings-explorer-page.md` | Records Stage 10 Part 2: the Openings destination, the line endpoint, starter and owner opening notes (V21), and the explorer page. | dated report |
| `2026-11-27-game-review-opening-context.md` | Records Stage 10 Part 3: the opening name at each move from the bundled table, and "Find where theory ended" with Masters and the stored Stockfish analysis. | dated report |
| `2026-11-30-study-this-variation.md` | Records Stage 10 Part 4a: the study page with the Masters main line, Stockfish after theory, Masters games, and notes. | dated report |
| `2026-11-30-opening-studies-and-wikibooks.md` | Records Stage 10 Part 4b: Lichess studies attached to positions, the starter studies, and the Wikibooks page. | dated report |
| `2026-11-30-variation-puzzle-packages.md` | Records Stage 10 Part 4c: the Opening and Middlegame puzzle packages of a variation, with no family fallback. | dated report |
| `2026-12-01-playthrough-move-judge.md` | Records Stage 10 Part 5a: judging a playthrough move with the Game Review rules at Quick or Deep depth, and the other side's reply. | dated report |
| `2026-12-01-saved-playthroughs.md` | Records Stage 10 Part 5d: saving a playthrough to Games (V26), its server-side checks, the Games panel, and reopening. | dated report |
| `2026-12-01-playthrough-why.md` | Records Stage 10 Part 5c: the Game Review's finding and coach card for each playthrough move. | dated report |
| `2026-12-01-playthrough-board.md` | Records Stage 10 Part 5b: the playthrough board, the shared evaluation bar, branches, and the study entry point. | dated report |
| `2026-12-04-guided-game-rework.md` | Records Stage 10B Part 3c: Guided Game from the owner's last 10 analyzed or favorite games (V31), favorite games (V32), only errors reviewed with the coach card, the checklist in place of written answers, and the review board opening on Stockfish's reply. | dated report |
| `2026-12-05-games-cards-and-filters.md` | Records the owner's Games requests: cards led by the opening with the move count, the Filter disclosure with Analyzed only, analyzed and not-analyzed filter states, and the selection tools inside the filter panel. | dated report |
| `2026-12-05-chesscom-new-games.md` | Records the owner's request to get every chess.com game since the newest stored one: the `new` mode, oldest-first runs of at most 200 games with no gap, and the panel choice. | dated report |
| `2026-12-05-header-navigation-and-filter-style.md` | Records the owner's layout requests: the header menu with hover and keyboard sub-menus in place of the side bar, the Games filter in the reference style, and older games loading by scrolling. | dated report |
| `2026-12-05-dashboards.md` | Records the owner's dashboard requests: shared dashboard cards, the Training and Games dashboards, the Games lists (with Favorite Games and the `favorite` catalog filter) and Saved Playthroughs page, the sub-menu, getting games on Admin, and the earlier Games filter restored. | dated report |
| `2026-12-05-puzzles-dashboard.md` | Records the owner's Puzzles dashboard request: the six shared dashboard cards with a status line each, the centred "Puzzles Dashboard" title and sub-menu name, and the dropped New Own Puzzles shortcut. | dated report |
| `2026-12-05-openings-dashboard.md` | Records the owner's Openings dashboard request: the Explorer, My Openings (the positions with notes), and Studies cards and pages, the Openings sub-menu, and three cards sitting three across. | dated report |
| `2026-12-05-main-dashboard.md` | Records the owner's Dashboard requests: a tall summary card with one Ratings box (both Rapid ratings) and stored numbers, one card per destination except Admin beside it, and a centred short last row on every dashboard. | dated report |
| `2026-12-07-dev-server-writes.md` | Records why writes failed through the development server and the forwarded-origin fix, with the live-refresh workflow. | dated report |
| `2026-12-09-guided-game-common-replies.md` | Records the owner's Guided Game requests: the most played Lichess replies at 1400–1999 by rank or random range with the Stockfish fallback, every move judged at once, take-backs, and the most played moves for moves already played (migration V35). | dated report |
| `2026-12-09-guided-game-quiet-panel.md` | Records the owner's follow-up Guided Game requests: only errors and OK-but-not-best moves named, the reply settings and Lichess lists folded until asked for, Stockfish's two best moves beside the most played moves (migration V37), the evaluation bar after the owner's last move (migration V38), the board in the middle with compact panels around it, and the review of PR #124. | dated report |
| `2026-12-09-guided-reasoning-hard-puzzles.md` | Records the owner's Guided Reasoning replacement: the Hard to Solve Own Puzzles session, the questions beside the board, playing on after the solution, and what was removed. | dated report |
| `2026-12-10-openings-puzzles-index.md` | Records Openings Puzzles Part 1: the London System and Caro-Kann variation index at 1600–1999 with the owner's side to move, every variation as its own card with Opening and Middlegame packages (Endgame dropped by the owner), done and solved-clean progress (migrations V39 and V40), the API, and the measured package sizes. | dated report |
| `2026-12-10-openings-puzzles-pages.md` | Records Openings Puzzles Part 2: the Openings Puzzles page, the variation page with its starting position and packages, the package player with the starting position beside the board, the renames from Puzzle Loop, and the redirect from its old address. | dated report |
| `2026-12-10-thinking-guide-opening-readiness.md` | Records Thinking Guide Part 1: the Thinking Guide page with its four cards, Opening Readiness against Stockfish's best moves until the owner castles (at most 10 moves) with branches and verdicts, the shared questions beside the board, and the removed course frontend. | dated report |
| `2026-12-10-thinking-guide-keep-lines.md` | Records Thinking Guide Part 2: kept lines (migration V41) with each card's end rule checked on the server, the API, the Keep button, the list of lines to continue with removal, and Active Middlegame Play and the third card made playable. | dated report |
| `2026-12-10-thinking-guide-endgame.md` | Records Thinking Guide Part 3: Conversion and Endgame played out to checkmate, stalemate, or a draw by the rules read on the page (repetition across the whole game, the 50-move rule, too little material), and the position of each kept move from the server. | dated report |
| `2026-12-10-thinking-guide-course-cleanup.md` | Records Thinking Guide Part 4: the Grandmaster Thinking Method's server code, content, and progress tables retired (migration V42), with the Puzzle Library references and method attempts kept. | dated report |
| `2026-12-11-automatic-analysis.md` | Records the owner's automatic analysis of every Chess.com game: the Admin switch that is off at every start, one game at a time on one low-priority Stockfish thread with a minute's rest, giving way to the owner's engine use, and its API. | dated report |
| `2026-12-14-faster-ci.md` | Records the faster checks: the backend tests run while the frontend checks run, a PR that changes only Markdown runs only the whitespace check, a newer commit cancels the older run on `main` too, and the measured times. | dated report |
| `2026-12-14-fork-families-page.md` | Records Stage 9B Part 2: one fork family per forking piece (stale packages regrouped at startup), and the Fork families pages under Training (the dashboard card, the families, a family's package cards, and the player). | dated report |
| `2026-12-14-fork-families-backend.md` | Records Stage 9B Part 1: fork families by the moves before the fork and the fork, the four fork rules, rating packages of at least 10 from 1500 to 2299, fingerprints filled inside each import and once at startup (migration V43), the API, and the sizes measured on the owner's library. | dated report |
| `2026-12-14-gate-cleanup.md` | Records the gate review: the retired course puzzle selector removed, CI's whitespace check run on the change itself, and Java compiler warnings made to fail the build after the 26 existing ones were fixed. | dated report |
| `2026-12-14-faster-backend-tests.md` | Records the faster backend tests: a migrated template database copied for each application-starting test, proven equal to a fresh start, and two test JVMs at once, with the measured times. | dated report |
