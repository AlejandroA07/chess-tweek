# Platform upgrade plan: a desktop app anyone can clone, offline-capable, well structured

Status: owner decisions recorded 2026-12-12 and 2026-12-13 (see "Owner decisions"). The visual rework is deliberately deferred until the owner brings reference images. Each part becomes its own `feature/<topic>` branch and PR, in the order given, and every part keeps `node scripts/verify.mjs` green.

## Where the app stands today (measured on `main`, 2026-12-11)

| Area | Fact | Consequence |
|---|---|---|
| Size | About 38,000 lines of Java in 261 files, 33,000 lines of TypeScript in 147 files, 42 migrations, 760 backend tests. | A real product, not a prototype. The test suite is a strong base to refactor safely. |
| Login | The only way in is Lichess OAuth. Every API request re-checks the token with Lichess; a successful check is reused for only 60 seconds (`LichessSessionService.VALIDATION_REUSE`). | **This is why the app stops working without a Lichess connection.** Within a minute of Lichess being unreachable, every page that needs your data fails, even though the data lives on your own disk. |
| Accounts | 25 migrations already scope rows by `account_id` (the Lichess account ID). | Data is already separated per account; only the identity behind the ID has to change. |
| Platform | Mac only: `scripts/start.sh` is a shell script, Stockfish is found only at Homebrew's `/opt/homebrew/bin/stockfish`, the Puzzle import needs the `zstd` program, and private files are locked with POSIX permissions. | A friend on Windows cannot run it, and a Mac friend without Homebrew Stockfish loses every engine feature. |
| Frontend | One 719 KB JavaScript bundle (no code splitting), hash-based routing in an 816-line `App.tsx`, large page files (`GuidedGame.tsx` 1,399 lines), hand-written fetch and validation repeated per feature (`puzzles.ts` and `ownPuzzleApi.ts` validate the same attempt shape twice), and no linter. | Slow first load and growing cost to change any page. |
| Structure | Five top-level packages (`identity`, `gamereview`, `training`, `shared`, `composition`), with ArchUnit stopping modules from importing each other's internals. Inside them there is no consistent layering: all 41 controllers share one flat `composition/web` folder, `training/internal/persistence` holds 30 database classes for every training feature, `identity` is flat, `training` has 101 files spanning puzzles, openings, and guided play, and retired Puzzle Loop code remains (`composition/puzzleloop`, `training/internal/loop`). The frontend keeps all 147 files in one flat `src/` folder. | Finding, changing, or removing one feature means searching several unrelated folders. |
| Delivery | No GitHub Actions workflow; verification runs only on the owner's Mac. | A PR can be merged without the gate having run anywhere visible, and Windows is never checked. |

## What the app becomes

**A desktop app on Mac that a friend gets by cloning the GitHub repository and running it the way the owner does.** No server, no installer, no sign-up. Each copy holds one person's data on their own computer and listens only on `127.0.0.1`.

**Nothing outside the app is required to open and use it.** Each outside piece adds features, and a missing piece is explained where it matters instead of breaking the app:

| What the person has set up | What works |
|---|---|
| Nothing | The app opens and works offline: the board, the Masters explorer (online, no login needed), the Puzzle Library and Training Lists (after the Puzzle download), Openings Puzzles, repertoires, notes, saved studies, and every interactive Stockfish feature through the browser engine (Guided Game, playthroughs, the evaluation bar). |
| + Internet only | The full Puzzle download from `database.lichess.org`. It needs no Lichess account. |
| + Lichess (recommended by the app) | Lichess game import, ratings, Lichess studies, and everything built on the Lichess games explorer, which requires a logged-in token: the explorer's Lichess statistics, repertoire coverage and gaps, the repertoire trainer's most played replies, and Guided Game's most played replies (Guided Game falls back to Stockfish replies without it). |
| + Chess.com | Chess.com game import and rating. |
| + Native Stockfish | Full-speed game analysis and Game Review, and Own Puzzles built from the findings. Without it, game analysis runs more slowly with the browser engine while the app's tab is open. |

### Answer to "why is the app always connected to Lichess?"

The app has no identity of its own, so "who you are" is answered by asking Lichess, and it asks again every minute (ADR 0004). That joins three unrelated things: **who you are**, **where your games come from**, and **live Lichess data**. Only the last needs the network. The fix is to separate them: the app has its own local profile; Lichess and Chess.com become linked accounts used only to import games, show ratings, and query live Lichess data. A Lichess outage then affects only those live features, which show saved data and its date.

## Target code structure: layered business modules

Accepted as [ADR 0011](../adr/0011-layered-business-modules.md). The app stays **one program**; the structure only changes how the code is organised and which code may call which.

### Two rules

1. **Business modules on the outside.** A module is a business area that holds many features, not one module per feature. Chess Tweek needs five, and should stay near that number as it grows.
2. **Layers on the inside.** Every module has the same layers, and calls only go downward.

### The five modules

| Module | Owns | Moves from today |
|---|---|---|
| `accounts` | The local profile, linked Lichess and Chess.com accounts, settings (including the native Stockfish location), and which outside pieces are set up. | `identity`; session, authorization, and Chess.com username controllers. |
| `games` | Game import from Lichess and Chess.com, the game library, favorites, Stockfish analysis, Game Review, tactic findings, and the My games position index. | `gamereview`; game catalog, retrieval, analysis, review, engine, and favorites controllers. |
| `puzzles` | The Puzzle Library and full corpus import, Training Lists and attempts, Own Puzzles (built from `games`' public findings), Openings Puzzles, variation packages, Tactic patterns (named Fork families until 2026-12-25, #234), Guided Reasoning. Pattern ladders were removed on 2026-12-24 (#232). | `training/internal/{corpus,library,performance,ownpuzzles}`, their stores in `training/internal/persistence`, and the puzzle controllers. Puzzle Loop code is deleted, not moved. |
| `openings` | The explorer (with its Lichess cache), opening notes, My Openings cards, studies and Wikibooks pages, repertoires, the repertoire trainer, PGN export, playthroughs. | `training/internal/{explorer,notes,studies,repertoire,pgn}`, their stores, and the openings controllers. |
| `practice` | Practice positions (called Guided Game until #230) and Play a game (`docs/specs/bot-games.md`). The Thinking Guide was removed on 2026-12-24 (#231). | `training/internal/{guidedgame,guide}`, their stores, and their controllers. The old Guided Reasoning (`training/internal/thinking`) is deleted, not moved. |

`shared` stays for narrow technical pieces only (database connection, error format, clock, chess primitives) and must not gain business rules. The thin application root keeps startup, request filters, and serving the frontend.

### The layers inside every module

```
puzzles/
  api/             the module's public interface and its data types; the only package other modules may import
  web/             controllers, request and response shapes (DTOs), input validation
  application/     use cases ("start an attempt", "import the corpus"), transactions, ownership checks
  domain/          pure rules (for example PerformanceRules): no Spring, no SQL, no network
  infrastructure/  JDBC stores, Lichess and Chess.com HTTP clients, the Stockfish adapter, file access
```

Allowed calls: `web` → `application` → `domain`; `application` → `infrastructure` through interfaces it defines; `infrastructure` → `domain`. `domain` depends on nothing. Another module is used only through its `api`.

### Why this shape (owner discussion, 2026-12-11)

- **Layers** give one fixed place for each kind of code, fast tests for the rules, technology swaps contained in `infrastructure`, and security checkpoints: input checked in `web`, ownership checked in `application`, SQL only in `infrastructure`, so each concern is audited in one layer. Layers do not make the app secure by themselves; enforced rules and denied-path tests do.
- **Modules** stop the "everything depends on everything" decay of a large layered-only app. Corporations also use them to give each team its own area; for a single owner working with coding agents, they keep each change inside one small area, make retiring a feature one deleted folder, and leave a clean seam to run heavy analysis as a separate process later if measurements ever require it.
- Deployment is unchanged: modules and layers are folder organisation and compile into the same single program at the same cost. Only microservices would cost more.
- This is the mainstream industry shape: the Spring Modulith project for Spring Boot applications, Shopify's componentised monolith, and domain-driven design's bounded contexts with layers inside.

### The frontend mirrors it

```
frontend/src/
  app/            router, layout shell, providers
  features/
    accounts/  games/  puzzles/  openings/  practice/  admin/
  shared/
    ui/           design-system components (buttons, cards, DashboardCards)
    chess/        ChessBoard, EvaluationBar, PuzzlePlayer, the browser engine
    api/          the generated API types and fetch setup
```

A feature folder may import `shared` and its own files, never another feature's internals. ESLint's built-in `no-restricted-imports` rule, set per feature folder, enforces it.

*As built (Part 5.1):* `app/` holds the shell and the home Dashboard, which draws on every feature; `admin/` is the Settings page. A feature's public files are named in `publicFiles` in `frontend/eslint.config.js`, not re-exported from an index file, because an index would pull other pages' screens and styles into the chunk that imports it. `shared` may import no feature and not `app`; tests may import anything. `PuzzlePlayer` stays in `features/puzzles`, since it reads puzzle types and styles. No CSS Module is public: the panel, notice, and muted-text classes that the variation puzzles reuse live in `shared/ui/Panel.module.css`, the playthrough's move feedback and actions, which the Thinking Guide reused until it was removed (#231), in `shared/ui/MoveFeedback.module.css`, and the variation's package grid in the puzzles' own styles (issue #192). The Openings pages import the shared modules directly; CSS `composes` across files was tried and dropped, because Vite warns about it. Moving a rule to another file can change which of two equally specific rules wins, so the move was checked by comparing every element's computed style on ten Openings and training pages, at 1280 and 560 px, before and after, against a clone of the owner's data. The one difference it found, the My Openings group headings, now wins by specificity.

### How we get there without a big-bang rewrite

- **Part 1.4** adds the rules first: ArchUnit's `layeredArchitecture()` and module rules, and a frozen rule that every class lives in the application root, `shared`, or a layer of a business module. Existing violations (every class in today's packages) are recorded in a baseline file, `src/test/archunit-baseline`, and allowed, but no new violation can be added, and the baseline may only shrink: a test run never changes it, and a stale entry fails the test until the move removes it. The layer and module rules have no baseline, since nothing breaks them today.
- **One module per PR after that**, smallest risk first: delete Puzzle Loop leftovers; `practice`; `openings`; `puzzles`; `games`. `accounts` is built directly in the new shape in Part 2.1. Each PR moves code without changing behaviour, so the existing tests prove it, and removes its entries from the baseline.
- Database tables keep their names; only Java and TypeScript files move. Table ownership is updated in ADR 0002.
- Done when the baseline file is empty and deleted.

## The plan, in five phases and ordered parts

Each part is shippable on its own. Parts in the same phase can run in parallel branches.

### Phase 1 — Foundations that make everything else safe

**1.1 Continuous integration.** A GitHub Actions workflow runs `node scripts/verify.mjs` on every PR on a Linux runner (a macOS runner until decision 35), with pinned action versions and least-privilege permissions. Branch protection on `main` requires it, and no check may stay red, so a new failure is never hidden (owner decision 2026-12-13). A PR that changes only Markdown files runs only the whitespace and docs checks on its change, and the check still reports (owner decision 2026-12-14). A Windows job that ran the frontend steps was removed with Windows support (decision 16).

**1.2 Measurement baseline.** Before optimizing, record numbers to beat: cold start time, first page load (bundle size, time to interactive), the slowest 20 API calls, Puzzle start latency, game-analysis time per game, and database size. Recorded in `docs/research/measurement-baseline.md` and rechecked at the end of each phase. *Rule:* no performance change is merged without a before-and-after number. Recorded on 2026-12-13 in [`docs/research/measurement-baseline.md`](../research/measurement-baseline.md), with its setup and method.

**1.3 Frontend toolkit (approved 2026-12-13).**
- *Routing:* React Router, with nested routes and per-route code splitting. Replaces the hash routing in `App.tsx`, so each page loads only its own code.
- *Server data:* TanStack Query for fetching, caching, retries, and showing saved data when a live source is unreachable. Replaces the hand-written loading and error state in each page.
- *Linting:* ESLint, in `scripts/verify.mjs`, with its recommended rules, `typescript-eslint`'s type-aware rules (including `no-floating-promises`, which catches a failed request nobody handles), the React hooks rules (`rules-of-hooks`, `exhaustive-deps`), and the module import-boundary rule (`no-restricted-imports` per feature folder). **Every warning is fixed; none is silenced** (no disable comments, no turning a rule off or down to pass).
- *TypeScript 6 for now:* `typescript-eslint` (latest 8.75.0, and its canary) requires TypeScript below 6.1, so this part first moves the frontend from TypeScript 7.0.2 to 6.0.3, a one-line change. Checked 2026-12-13: the whole frontend type-checks with 6.0.3 with no errors and no settings changes; type-checking takes about 3.0 s instead of about 0.4 s. The project uses no TypeScript 7 feature. Move back to TypeScript 7 in its own small PR once `typescript-eslint` supports it.
- *Expected work:* a trial run of Oxlint's React rules on `frontend/src` (2026-12-13) found about 39 warnings (mostly state set inside effects, plus refs read during render, unused variables, and one missed effect dependency); ESLint's type-aware rules will likely add more. All are fixed in the part that adds ESLint, before it joins the gate.
- *Order (2026-12-13):* (1) TypeScript 6.0.3 and ESLint, fixing every finding except the 26 `set-state-in-effect` data-loading effects; (2) TanStack Query, which replaces those effects, and ESLint joins `scripts/verify.mjs` at zero findings (the games lists and about a dozen other reads move with their pages later); (3) per-route code splitting: done with React's `lazy` after the route parsers moved out of the page files, first load 751,461 to 375,015 bytes raw and 211,560 to 114,133 compressed; React Router is deferred to Part 5.2 (owner decision 9); (4) Playwright Test, in the gate and both CI jobs. The first run found 367 findings, not 39: most were the type-aware rules on test files.
- *Browser tests:* Playwright Test (development only) for the main journeys, run in CI. It complements the Playwright MCP that agents use: an agent explores with the MCP once, then writes a Playwright test that repeats the check on every PR at no token cost.
- *Not adopted:* Zod. Response shapes will instead be generated from the Java DTOs (Part 5.4), so each shape has one source.

**1.4 Structure rules and the first moves.** Add the module and layer rules as frozen ArchUnit rules with a baseline, delete the Puzzle Loop leftovers, and move `practice` into the new shape as the pattern for the rest.

### Phase 2 — Local profile and independence from Lichess

**2.1 `identity` becomes the `accounts` module, built in the layered shape.** A local profile with an internal ID and display name replaces the Lichess account as the app's identity. Requests are no longer authorized by calling Lichess.

Built in two PRs (owner decision 13). First the profile alone: the `accounts` module with one `accounts_profile` row (an internal ID, `profile-` and 22 random characters, never sent to the browser; the name; when it was made), `GET` and `POST /api/profile`, and a first start that creates the profile without asking, named after the Chess.com username set in Settings, else the connected Lichess username, else "Player". Then the switch: every request takes its account from the profile instead of Lichess, together with Part 2.3, since data stored under the Lichess account ID would otherwise look empty.

The switch, as built: once the profile's account ID is settled, a request is identified by it without asking Lichess, so local features keep working when Lichess is down or not connected. A request that uses Lichess itself (game import, the Masters and Lichess explorers, a study's Masters games and variations, a playthrough's theory replies, the repertoire trainer's and Guided Game's most played replies) still asks Lichess and needs a working connection; My games in the explorer, the explorer's line, a study's engine line, and a playthrough out of theory do not. The profile belongs to one Lichess account, the first one connected once it exists, which need not be the one whose data it adopted; that account's Lichess requests, such as game import, go into the profile. While another Lichess account is connected, a request that needs Lichess stays under that account's own ID, so its data is never mixed in (decision 14). The interface follows: every page opens once the profile exists, with or without Lichess; the Lichess panel offers Lichess as optional, Settings shows "Get games" only with Lichess connected, and a page part that needs Lichess (such as the Masters explorer) is left out without it. Without a profile, pages follow the Lichess session as before.

**2.2 Request security without a login.** The app listens only on `127.0.0.1`, but a website open in the same browser can still try to send requests to it. Keep and test every existing guard: the `Host` header must be the app's own loopback address (stops DNS rebinding), the `Origin` must be the app itself on every change (stops cross-site requests), and a per-install secret cookie, created on first start and stored with owner-only file access, is required on every API call. Each guard gets a denied-path test. Every response also carries browser security headers: a Content-Security-Policy that allows only the app's own files (plus Lichess as the sign-in form's target) and forbids framing, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin` (no referrer leaves the app, and the app's own posts keep their `Origin`) and `Cross-Origin-Resource-Policy: same-origin` (owner decision 2026-12-23, #157).

Built first in Phase 2 (owner decision 10), alongside the Lichess check that 2.1 then removes. The per-install secret is 32 random bytes in `var/install.key`, created owner-only on first start. Loading the app's page or its files from the app's own `Host` sets the install cookie (`__Host-`, `HttpOnly`, `SameSite=Strict`, 400 days) when the browser lacks it (owner decision 11). Every `/api` request needs the cookie, except the Lichess OAuth callback, which Lichess reaches from another site (so a `SameSite=Strict` cookie is not sent) and which its OAuth state already guards. A page that loses the cookie while open shows only a notice asking for a reload. The page and its assets need no cookie. The guards live in one request filter in the application root, `com.chesstweek.web.RequestGuardFilter`, ahead of every controller.

**2.3 Data migration.** One migration maps the existing Lichess account ID to the new profile ID across the 25 account-scoped tables, so the owner keeps every game, analysis, Puzzle history, repertoire, and note. Tested on a copy of the real database first, as earlier migrations were. *As built (owner decision 15):* no stored row moves. The profile adopts the account ID the data is already under, so the owner keeps everything without rewriting the account-scoped tables, whose analyses are immutable by design (ADR 0005) and whose links between tables carry the account ID. With no data the profile keeps its own random ID; with data it adopts the account ID holding the most rows, at its first request and whichever Lichess account is connected, and any other account's data stays under its own ID, kept but never shown (decision 14). Only the profile's own row changes. Checked on a copy of the owner's database: its data was under two Lichess accounts, 12,108 rows and 53 rows; the profile adopted the larger one with no Lichess session, and its 104 games and both repertoires loaded.

**2.4 Linked accounts.** *As built (owner decisions 17 and 18):* Settings replaces Admin (the old `#/admin` address leads there) and holds, in order: You ("Your account" since #244: the profile's name, renamed with `PATCH /api/profile`), the Lichess connection, the Chess.com username, getting games, Stockfish, and the Puzzle library. When Lichess is connected as another account than the one importing into the profile, You says so and offers to import from it instead (`POST /api/profile/lichess-account`, which takes the account from the Lichess session, never from the request); until then that account's data stays separate. Each Rapid rating on the Dashboard shows when it was last updated: Lichess's is the time it was read from Lichess with the session check, Chess.com's is the time of the newest stored rated Rapid game. The plan as first written: a Settings page: link Lichess (OAuth, used only for import, ratings, the explorer, and studies; recommended by the app), and set a Chess.com username. The Lichess token stays out of the database (ADR 0004's rule) and is sent only to Lichess. Unlinking keeps imported games. Ratings show their last-updated time. Checked 2026-12-13 with one unauthenticated request each: the Lichess games explorer (`explorer.lichess.org/lichess`) answers 401 Authorization Required, so it needs the linked Lichess token; the Masters explorer (`explorer.lichess.org/masters`) answers without a login. Every feature built on the Lichess games explorer therefore needs a linked Lichess account (see "What the app becomes").

**2.5 Each feature says what it needs.** Every feature is classified as *local* (always works), *cached* (shows saved data with its date when the source is unreachable), or *needs a piece* (Lichess, Chess.com, or native Stockfish), and the latter shows one short message with how to set the piece up. A single status panel lists which pieces are set up.

*Feature table (owner decisions 19 to 22, 2026-12-17).* The current state is in `no-account-needed.md`; this table is kept as the plan it was.  "Class today" is how each feature behaves on `main` before 2.5 is built; decisions 19 to 21 change three rows. Mapped from the code on `main`: the requests that ask Lichess for its session, the ones that call Stockfish, and the ones that need the Puzzle download. Until Phase 4 brings Stockfish into the browser, "Stockfish" means the native engine. A feature with two needs lists each part.

| Area | Feature | Class today | Needs |
|---|---|---|---|
| Dashboard | Summary numbers and destination cards | local | — |
| Dashboard | Lichess Rapid rating | needs a piece | Lichess (without it, it now says "Not rated", which is wrong; becomes local by decision 20) |
| Dashboard | Chess.com Rapid rating | local | stored Chess.com games |
| Training | Guided Game: saved games, favorites, manual replies | local | — |
| Training | Guided Game: judging moves, Stockfish's best moves | needs a piece | Stockfish |
| Training | Guided Game: most played replies | needs a piece | Lichess |
| Training | Guided Reasoning | local | Own Puzzles |
| Training | Openings Puzzles, Tactic patterns | local | the Puzzle download |
| Games | Every game list, favorites, saved playthroughs | local | — |
| Games | Game Review of an analyzed game | local | — |
| Games | Analyzing a game | needs a piece | Stockfish |
| Games | "Left theory" in Game Review | needs a piece | Lichess |
| Puzzles | Themes, random, repetition, Training Lists, my openings | local | the Puzzle download |
| Puzzles | Own Puzzles | local | analyzed games |
| Openings | Notes, repertoires viewer, my games in the explorer, saved studies | local | — |
| Openings | Masters explorer, studying a Masters game | needs a piece | Lichess (Lichess itself needs no login here; needs only the internet by decision 19) |
| Openings | Lichess explorer statistics | cached | Lichess; shows saved results with their date when Lichess cannot be reached |
| Openings | Repertoire coverage and gaps | needs a piece | Lichess |
| Openings | Repertoire training | local (since 2026-12-27, [Repertoires](my-repertoires.md)) | Lichess only for the most common reply order, Stockfish only for the optional evaluation |
| Openings | Study a variation, playthrough theory replies | needs a piece | Lichess |
| Openings | Engine line, playthrough replies after theory | needs a piece | Stockfish |
| Settings | Lichess game import | needs a piece | Lichess |
| Settings | Chess.com game import | needs a piece | the Chess.com username and the internet |
| Settings | Puzzle download | needs a piece | the internet and the `zstd` program (until Part 3.3) |

*The message.* Wherever a piece is missing, one line in place of the feature: "Needs Lichess. Connect it in Settings." (or Chess.com, Stockfish, the Puzzle download), with Settings as a link. It replaces today's mix of "Connect Lichess to …" texts and "Could not be loaded" states.

*The status panel.* At the top of Settings, one row per piece with its state: Lichess (connected as whom, or not), Chess.com (the username, or none), Stockfish (found and its version, or not found), and the Puzzle library (its snapshot date, or not downloaded). *As built:* the panel is "What is set up" at the top of Settings, and the message is one shared line; where the rest of a section still works, it names the part that needs the piece, as in Settings' Get games without Lichess: "Getting Lichess games needs Lichess. Connect it above.", with Chess.com import still offered.

*Decided by the owner* (decisions 19 to 22): the Masters explorer needs only the internet; without the Lichess connection, the Lichess rating is the one after the newest stored rated Rapid Lichess game, with its date; the repertoire trainer trains the stored lines without Lichess and leaves out only the most played replies; and the message and the status panel are as described above.

*As built (decisions 19 to 21).* The Masters explorer and the download of a Masters game are asked without a login and without the Lichess token; checked on 2026-12-17 with one anonymous request each, both answer. Every feature built only on them therefore works with the local profile too: studying a variation, playthrough theory replies, and "Left theory" in Game Review. Without the Lichess connection, the Dashboard's Lichess rating is the one after the newest stored rated Rapid Lichess game, with that game's time. The repertoire trainer uses Lichess when it is connected; without it, the other side plays a move the repertoire already holds from the position, at random, and a line with none stored ends there, as a rarely played reply does with Lichess.

### Phase 3 — Mac from a clone, with nothing but Java, Node, and pnpm

Windows is not supported (owner decision 16): the earlier Parts 3.1 (a cross-platform start script), 3.4 (owner-only files on Windows), and 3.5 (the whole gate on a Windows runner) are dropped.

**3.1 Setup guide.** The README gains a setup guide: what is required (Java 25, Node 24, pnpm) and what is optional (Lichess, Chess.com, native Stockfish through Homebrew). `scripts/start.sh` stays the way to start.

**3.2 Native Stockfish anywhere.** Find Stockfish on the system path or at a location chosen in Settings, instead of only Homebrew's path. Verify the chosen file is a real Stockfish by its UCI answer before using it.

*As built (owner decisions 23 and 24).* Stockfish is looked for in this order: the `chess-tweek.stockfish.path` setting, else the first executable `stockfish` in the absolute directories of the PATH the app was started with, else Homebrew's places on Apple silicon (`/opt/homebrew`) and Intel (`/usr/local`), each of which must still resolve into its Stockfish cellar. A configured file is the only one tried, so a missing one is reported, never quietly replaced. Settings shows where Stockfish was found and whether it answered; there is no field for choosing a file (decision 24). Every launch still completes the UCI handshake, as before.

**3.3 Puzzle download without the `zstd` program.** Decompress with the approved `zstd-jni` library, removing the `zstd` install step. Keep the existing integrity and SHA-256 checks.

*As built.* The snapshot is decompressed inside the app by `zstd-jni` 1.6.0-2, which carries its own native code for Apple silicon and Intel Macs. The integrity check reads the whole file, so a truncated or damaged stream or a wrong frame checksum still fails it, and the SHA-256 check is unchanged. The `zstd` program, its location setting, the "zstd missing" state in the API and in Settings, and CI's `brew install zstd` step are gone.

### Phase 4 — Speed and efficiency (measured against 1.2)

- **Stockfish in the browser and natively (decision 6, option C; replaced by decision 36, `docs/specs/browser-stockfish.md`).** Interactive features (Guided Game, playthroughs, the evaluation bar) use Stockfish compiled to WebAssembly in the browser, so they work right after cloning with nothing installed. Full game analysis and automatic analysis use native Stockfish when it is set up; without it, game analysis runs in the browser while the tab is open. Every stored analysis records which engine, version, and settings produced it, and a browser-made review says so and can be redone natively. The app's own server sends the browser headers that allow multi-threaded WebAssembly. Stockfish is GPL-3.0; the public repository satisfies its source requirement. This amends ADR 0003.
- **Frontend:** per-route code splitting (target: first load under 200 KB of JavaScript), lazy-loading of the board and the browser engine, and preloaded fonts. *As built (decisions 27 and 28):* the target counts gzip-compressed bytes, since React's own runtime is about 242 KB raw. The Dashboard's first load (the entry and the files it preloads) went from 382,838 bytes raw and 116,317 compressed to 337,950 and 102,595, against 718,663 and 201,000 at the 1.2 baseline (`gzip -9`). The shell and the Dashboard now read small route and notes modules (`explorerRoutes`, `explorerNotes`, `repertoireRoutes`, `guideCardKeys`, `tacticText`) instead of the explorer client, the coach, and the Game Review data. The board was already loaded only by the pages that show it. The browser engine comes with its own item. Fonts are not preloaded (decision 29): measured on `main` at `ae952e0` over five loads of the Dashboard from the running app, the three Latin font files (about 104 KB) had arrived before the first paint every time, at 129 ms against 132 ms on the first load and 38–54 ms against 44–60 ms after, so a preload would start them about 20 ms earlier with nothing visible to gain.
- **Backend:** add missing indexes found by the slow-query log, cache read-mostly shared data (Puzzle categories, opening catalogue) in memory, paginate every list that can grow, stream large exports, and use Java virtual threads for outbound Lichess and Chess.com calls. *As built (decision 32): measured, nothing changed.* On 2026-12-20, a copy of the app on `main` at `1d68129` ran against a clone of the owner's 2.8 GB database: 6.2 million Puzzles, 30.5 million category links, and 3.2 million ladder links, but only 173 games and 356 Own Puzzles. A headless browser opened 34 pages twice each, including dashboards, Games, a game review, Puzzle categories, ladders, Fork families, Openings Puzzles, Own Puzzles, the explorer, and Settings. The slowest API request was a game review, at 66 ms the first time and 41 ms after; every other request took under 45 ms, most under 20 ms, and startup took about 2 seconds. Every read query on the Puzzle tables was also checked with `EXPLAIN QUERY PLAN`: they use indexes, and the full scans left are on small tables. So no index, cache, pagination, streamed export, or virtual threads were added: each would add code or a chance of stale data for no time anyone would notice. The Own Puzzle lists are already paginated. Measure again before acting if a page feels slow or the library grows past the current download.
- **Startup:** move index rebuilds that run at boot (for example the Openings Puzzles index, about 3–6 s) to a background task with a "preparing" state. The baseline found that this rebuild runs only after a Puzzle import or a change to its rules; a normal start takes about 2 s.

  *As built (owner decisions 25 and 26).* When the Openings Puzzles index needs building at startup, a library of more than 10,000 Puzzles is built in the background once the app is ready, so the server opens at once; the built-in library still builds before the server starts, in milliseconds. Until it is built, the Openings Puzzles overview and variation pages and the two dashboards' Openings card say it is being prepared, offer no package to start, and the pages ask again every 2 seconds. The build and every Puzzle import take turns through one lock, so neither waits on the other inside the database. SQLite now waits 15 seconds instead of 5 for a busy database. The Fork families stay filled before the server starts, as Stage 9B decided, because a training action must never race their rebuild. The Own Puzzle tactic labels already refresh after the server opens and keep doing so.

  *Choices made while building it (2026-12-20), for the owner's review:*
  - **Fork families not moved.** The approved design moved them too, but Stage 9B had removed their "preparing" state on purpose: a training action that read the old packages and then writes fails when a rebuild commits in between (SQLite rejects that write at once, so a longer wait does not help). They stay filled before the server starts, about 10 seconds, once per rules change.
  - **Small libraries build at once.** Up to 10,000 Puzzles the index builds before the server starts, as before, because it takes milliseconds. This also keeps the tests that start the whole application deterministic, and avoids a "preparing" flash with nothing to wait for.
  - **Own Puzzle tactic labels not moved.** They already refresh after the server opens, so a background thread would gain nothing.
  - **Where the code lives.** The lock is `shared/database/MaintenanceLock`, and the background build reuses `OpeningsPuzzleIndexRefresh`, because the frozen ArchUnit rule allows no new class in the `training` packages until Part 5.1 moves them.
  - **Only the startup build shows "preparing".** A rebuild after an import runs inside the import, as before, and the pages show no "preparing" during it.

  *Known risks:*
  - While the index is being prepared, a variation page still takes its name and starting position from the previous index, and a package page opened by its address can start a Puzzle from it.
  - A training write that started reading just before the build commits can still fail once; the person sees the usual error and tries again. The lock covers only imports, and the 15-second wait only plain writes that queue behind the build.
  - Stopping the app during a build waits for it to finish, up to 30 seconds.
  - The 10,000-Puzzle threshold is a guess between the built-in library and a download (about 5 million); it has not been measured.
  - Not yet tried in the running app on a downloaded library; it is the owner check on the pull request.

### Phase 5 — Code quality and structure (interleaved with the phases above, one area per PR)

- **5.1 Finish the module moves** (`openings`, `puzzles`, `games`), one PR each, until the ArchUnit baseline is empty, and reorganise the frontend into `features/` folders alongside each backend move.
- **5.2 Split the large files by responsibility** (and decide there whether React Router should take over the hash routing in `App.tsx`, owner decision 9), starting with `GuidedGame.tsx` (1,399 lines), `App.tsx` (816), `GamesLibrary.tsx`, `GameReview.tsx`, `ChessBoard.tsx`, and on the backend `PuzzleCorpusService`, `JdbcPuzzleCorpusStore`, and `RepertoireTrainerService`. Use the `codebase-design` skill's "deep module" vocabulary: small interfaces, behaviour hidden behind them. *As built so far (decision 33):* React Router 8 took over the routing, with hash addresses, and `App.tsx` was split along its routes. `App.tsx` only creates the query client and the router. `app/routes.tsx` is the route table: one route per header destination, under the layout route `AppLayout`, which holds the Lichess session, the header (`AppHeader`), the page title, and the workspace the page renders into through `<Outlet>`. Pages read the session with `useShell()` (`useOutletContext`), and each route's `handle` gives its page's destination, title, and width, which the layout reads with `useMatches()`. Each destination's page in `app/pages/` still reads the rest of the address with its feature's route parser, which checks every part of it; an address none of them names shows the Dashboard, as before. Retired addresses (`#/admin`, Puzzle Loop's, the old course's) are rewritten before the router starts and replaced with `<Navigate replace>` when opened from inside the app. Feature links are `<Link>`s: the route helpers still build `#/…` addresses, and `shared/ui/routePath.ts` gives `<Link to>` the path after the `#`; links to other sites and the PGN download stay plain anchors. The `window.location.hash` changes made after an action still work, since the browser reports them to the router as `popstate`. Every file listed above is now split, each part moved out unchanged: `GuidedGame.tsx`, `GameReview.tsx`, `GamesLibrary.tsx`, and `ChessBoard.tsx` on the frontend, and `PuzzleCorpusService`, `JdbcPuzzleCorpusStore`, and `RepertoireTrainerService` on the backend. The Dashboard's first load grew from 337,950 bytes raw and 102,595 compressed to 435,839 and 134,083 (`gzip -9`), almost all of it React Router, still under the 200 KB target.
- **5.3 One Puzzle attempt contract.** Library Puzzles and Own Puzzles share the same rules but have two response types, two controllers' mappers, and two frontend validators. Unify the shape while keeping their storage separate (as `puzzle-training-lists.md` requires). *As built (decision 31):* the rules were already shared (`AttemptSolver`, `PerformanceRules`, one set of outcomes) and so was the player, so the JSON stays exactly as it was. `PuzzleTraining`'s move, reveal, and session-attempt results are now generic over the attempt and completion, and Own Puzzles use them in place of their own three copies. The web layer's eight move, hint, reveal, session, and Training List responses live once in `PuzzleAttemptResponses` for both controllers. On the frontend, `parseAttemptCore` and `parseCompletionCore` in `puzzles.ts` check the fields both kinds share, and each kind adds only its own Puzzle details: a library Puzzle's Lichess ID, rating, game link, and themes; an Own Puzzle's label, phase, tactics, and source game.
- **5.4 Generated API types.** TypeScript types are generated from the Java DTOs at build time, so the frontend stops compiling when a response changes. The hand-written runtime checks in `puzzles.ts`, `ownPuzzleApi.ts`, and similar files are then removed, because the frontend and backend always ship together from one clone. The generator tool is a dependency that needs owner approval when this part starts. *As built (decision 34):* Maven's `typescript-generator` writes `target/api-types/apiTypes.ts` from every `…Response` record and `ApiError` while compiling. The copy the frontend compiles against, `frontend/src/shared/api/apiTypes.ts`, is committed, because the frontend is built before Maven runs; `ApiTypesTest` fails while the two differ, and `pnpm api:types` regenerates it. Nested records that share a name are named after their outer class in `pom.xml`. The Puzzle corpus status was the first response read through the generated types. The library Puzzles followed: training and its Training Lists, ladders and fast ladders, variation packages, Openings Puzzles, and Fork families. A field with fixed values is a web-layer Java enum that writes its old JSON value, so the generated type is the exact union, and a field that can be null is marked `@Nullable`. A client keeps only a mapping where its page reads another shape (a move result, a fast ladder step, a Fork package's place) and the checks on what it sends. Own Puzzles followed, and the shared attempt checks went with them. Their label, phase, tactic kind, and game site are enums over the values the database already allows, and the client still checks a source game's reference, because the page links to that game. The repertoires and the repertoire trainer came next. Many responses there are records named `…Body`, so the generator now reads those too, and it writes an `Instant` as a string, as Jackson does, where it had written `Date`. The explorer, the Masters study, and saved playthroughs, then Games, Practice, Settings, and the session followed in one PR. A game's colour, result, speed, and site are shared enums in `com.chesstweek.web.GameJson`, so every module writes them the same way. A saved playthrough whose stored moves hold a value the response cannot carry answers as a line that cannot be opened (404), not as a server error. Records in a module's `api` package that are also stored as JSON or used across the backend, such as the Game Review's judged moves, the game card, and Guided Game's review label, keep their fixed values as strings, and the frontend names their unions; making them enums is left for later. Every response is now read through the generated types. The clients still check a game's reference before it becomes a link, a study's address before it is opened, and what they send. The Settings page now also names the engine's `busy` state, which the server could already send.
- **5.5 Consistent error model:** one problem-details JSON shape for every error, with stable codes the frontend maps to messages. *As built (decision 30):* the shape is the one the controllers already used, `{"error": "<code>"}`, not RFC 9457 problem details. `com.chesstweek.web.ApiError` replaces fifteen identical per-controller records, and every controller's error helper builds it. A change from another origin or a request with another `Host` now answers `403 {"error": "request_refused"}` instead of an empty body. Errors Spring raises around a controller, which used to come back in its default body (`timestamp`, `status`, a sentence in `error`, `path`), go through `ApiErrorHandler` in the application root: `invalid_request`, `not_found`, `method_not_allowed`, `unsupported_media_type`, or `server_error`, chosen by status only, so nothing about the failure is sent; an unexpected failure is logged. This also applies outside `/api`: an unknown page address answers `404 {"error": "not_found"}` instead of Spring's error page. Every error is `no-store` and typed as JSON. On the frontend, `shared/api/responseErrorCode.ts` is the one reader, in place of eleven copies, and accepts only text of at most 64 characters.
- **5.6 Docs:** done on 2026-12-14. `AGENTS.md` holds only commands, rules, and pointers; decisions are ADRs in `docs/adr/`; work still to do is in GitHub issues.

## Visual rework: deferred, with fixed constraints

The owner will explore designs in other tools and return with reference images; the visual rework is planned then, and its result is written down as a new, short design document in `docs/design/` (the earlier `DESIGN.md` was removed on 2026-12-14; until then the tokens in `frontend/src/styles/tokens.css` are the visual source). Constraints already decided (2026-12-13):

- **One dark theme.** A dark background; no light theme and no theme switch. *As built (2026-12-27):* the colors in `tokens.css` are the dark ones, for every page. The chess board and its pieces keep their colors.
- **No animation on the board while playing:** no sliding pieces, no shake on a Wrong Move.
- **Animation is welcome off the board:** cards, dashboards, panels, and other places outside the board.

Ideas kept for that discussion: live board diagrams on dashboard cards (the next Puzzle, the critical moment of the last game, the repertoire line most in need of review), board and piece themes in Settings, and visible progress (a calendar of training days, rating over time, and Puzzles moving from Hard to Solve to Mastered).

## Owner decisions

| # | Question | Decision | Date |
|---|---|---|---|
| 1 | Code structure | Five layered business modules: `accounts`, `games`, `puzzles`, `openings`, `practice` (ADR 0011). | 2026-12-12 |
| 2 | How a friend uses the app | A desktop app on Mac (Windows dropped, decision 16), cloned from GitHub and run like the owner runs it; no server or installer. Lichess, Chess.com, and native Stockfish are each optional; the app recommends Lichess. | 2026-12-12 |
| 3 | Login method | No longer applies: each copy has one local profile. | 2026-12-12 |
| 4 | Who can sign up | No longer applies: there is no sign-up. | 2026-12-12 |
| 5 | New dependencies | Approved: React Router, TanStack Query, `zstd-jni`, Playwright Test (development only), and ESLint with `typescript-eslint` type-aware rules, React hooks rules, and the import-boundary rule (every warning fixed, never silenced). Because `typescript-eslint` does not yet support TypeScript 7, the frontend moves to TypeScript 6.0.3 until it does (owner choice over keeping TypeScript 7 with Oxlint). Not approved: Zod. To be proposed later: the API type generator (Part 5.4). | 2026-12-13 |
| 6 | Stockfish in the browser | Both (option C): the browser engine for interactive features, native Stockfish for full and automatic game analysis when installed, browser analysis otherwise. Approves the Stockfish WebAssembly build as a dependency. | 2026-12-13 |
| 7 | Visual direction | Deferred until the owner brings reference images. Fixed now: one dark theme, no board animation, animation allowed off the board. | 2026-12-13 |
| 8 | Hosting budget | No longer applies: there is no server. | 2026-12-12 |
| 9 | React Router | Deferred to Part 5.2. Page-by-page loading did not need it, and adopting it now would rewrite `App.tsx`'s routing for structure only. It stays an approved dependency, to be weighed when `App.tsx` is split. | 2026-12-14 |
| 10 | Phase 2 order | Part 2.2 first, so the Lichess check is removed (2.1) only after the guards that replace it exist. | 2026-12-16 |
| 11 | How the browser gets the per-install secret | Set when the app's own page loads, with no step for the person. A start link printed by the app (as Jupyter does) was built first and dropped as a hassle: it kept out other programs and users on the same computer, which this choice accepts; websites stay blocked by the `Host`, `Origin`, and `SameSite` checks. | 2026-12-16 |
| 12 | Local profile name | Not asked: the first start creates the profile silently, named after the Chess.com username set in Settings, else the connected Lichess username, else "Player", and the name can be changed on the Settings page (Part 2.4). A name step on first start was built first and dropped: the name is not shown anywhere yet. | 2026-12-16 |
| 13 | Order of 2.1 and 2.3 | The profile is added first on its own; the switch to it ships with the data migration. | 2026-12-16 |
| 14 | Data under another Lichess account | The profile takes the data of the account holding the most (the owner's main account) and belongs to the first Lichess account connected afterwards (the owner's preferred login, whose new imports go into the profile; its 50 earlier games stay out). Data under any other account stays under its own ID, kept, never shown, not deleted, and never mixed in. | 2026-12-16 |
| 15 | How existing data joins the profile | The profile adopts the account ID the data is under; no stored row is rewritten. Chosen over re-filing every row, which would have to lift the analyses' immutability and the tables' links. | 2026-12-16 |
| 16 | Windows | Not supported. The owner runs the app only on a Mac, so Windows work would cost effort for no use: the Windows CI job and its required check are removed, and the Windows parts of Phase 3 are dropped. | 2026-12-16 |
| 17 | Settings and Admin | One page: Settings replaces Admin, with sections from who you are to the tools. Two pages would mean guessing which one holds a setting, and "Admin" suggested an administrator in an app used by one person. | 2026-12-16 |
| 18 | Another Lichess account connected | Ask: Settings says which account imports into the profile and offers to import from the connected one from now on; nothing changes until the owner chooses. | 2026-12-16 |
| 19 | Masters explorer without Lichess | It needs only the internet: Lichess answers it without a login, so the app stops asking for the Lichess session first (Part 2.5). | 2026-12-17 |
| 20 | Lichess rating without the connection | The rating after the newest stored rated Rapid Lichess game, with its date, as Chess.com's is shown; the live rating replaces it when connected. No new storage (Part 2.5). | 2026-12-17 |
| 21 | Repertoire trainer without Lichess | Replaced on 2026-12-27 by [Repertoires](my-repertoires.md), rules 10 to 16. It was: it trains the stored lines without Lichess and leaves out only the most played replies, as Guided Game does with manual replies (Part 2.5). | 2026-12-17 |
| 22 | Missing pieces and their status | One line in place of a feature whose piece is missing, "Needs Lichess. Connect it in Settings." (or Chess.com, Stockfish, the Puzzle download), with Settings as a link; one status panel at the top of Settings for Lichess, Chess.com, Stockfish, and the Puzzle library (Part 2.5). | 2026-12-17 |
| 23 | Where Stockfish is looked for | The configuration file's Stockfish path if set, else the first `stockfish` on the system PATH, else Homebrew's places on Apple silicon and Intel Macs (Part 3.2). | 2026-12-19 |
| 24 | No file chosen in Settings | Dropped after it was built. Checking a chosen file means running it, so the field would let the app's page start any program, and the PATH search already finds Stockfish wherever a terminal can. A copy no terminal can find is named in the configuration file instead. Settings keeps showing where Stockfish was found and whether it answered (Part 3.2). | 2026-12-19 |
| 25 | The Openings Puzzles index at startup | Built in the background for a downloaded library, with a "preparing" state on its pages and the dashboards' card, in turn with imports through one lock. The Fork families stay before the server starts, so no training action races their rebuild (Phase 4, Startup). | 2026-12-20 |
| 26 | How long a write waits for a busy database | 15 seconds instead of 5, longer than an index build, so a click during one waits instead of failing (Phase 4, Startup). | 2026-12-20 |
| 27 | What "under 200 KB of JavaScript" counts | Gzip-compressed bytes, keeping React: React's runtime alone is about 242 KB raw, and replacing it with Preact was not worth the risk (Phase 4, Frontend). | 2026-12-20 |
| 28 | Compressing server responses | Not turned on: the app answers only on 127.0.0.1, where the bytes saved buy no measurable time and compression costs CPU per response, and built files are cached for a year (Phase 4, Frontend). | 2026-12-20 |
| 29 | Preloading fonts | Not done: on 127.0.0.1 the fonts arrive before the first paint, so a preload changes nothing the person sees and would tie `index.html` to three hashed font files (Phase 4, Frontend). | 2026-12-20 |
| 30 | One error shape | Keep `{"error": "<code>"}` for every API error, including Spring's own and the guards' refusals, over RFC 9457 problem details: the frontend already reads it, and the standard would rewrite every controller, reader, and test for no gain in a local single-user app (Part 5.5). | 2026-12-20 |
| 31 | One Puzzle attempt contract | Shared records and checks with the JSON unchanged, over one new JSON shape for every attempt: the two kinds already shared their rules and player, and a new shape would have rewritten every Puzzle mode, test, and mock to rename fields (Part 5.3). | 2026-12-20 |
| 32 | Backend speed work | None for now: measured on the owner's data, every request answers in under 70 ms, so indexes, caches, pagination, streamed exports, and virtual threads would add code and risk for no visible gain. Measure again before acting (Phase 4, Backend). | 2026-12-20 |
| 33 | React Router | Adopted in Part 5.2 at the owner's choice: a standard, recognisable routing structure makes the code easier to read and change, worth its 30 KB compressed on the first load. Hash addresses stay (`createHashRouter`), so links and bookmarks keep working and the backend still serves one page. Decision 9 had deferred it because page-by-page loading did not need it. | 2026-12-20 |
| 34 | Generated API types | `typescript-generator` 4.2.1, a build-time Maven plugin, over springdoc-openapi with openapi-typescript: one dependency, nothing added to the jar and no new endpoint. Fields with a fixed set of values become Java enums whose JSON stays lower case, so the generated types are exact unions; fields that may be null carry JSpecify's `@Nullable`. A test that exercises only a removed response check is deleted with it, and the PR lists it. | 2026-12-21 |
| 35 | CI runner | Verify runs on `ubuntu-latest`, not macOS. On 2026-12-23 hosted `macos-15` and `macos-15-intel` jobs found no machine five times and were cancelled after 15 minutes each (PRs #218 and #220), while Linux jobs start in seconds. The app still runs only on macOS: the full gate runs on the owner's Mac before every push, and the check is now named `Verify`. | 2026-12-23 |
| 36 | Stockfish in the browser, again | A fallback only, for when native Stockfish is missing or not working, so one engine judges at a time. Replaces decision 6; the rules are in `docs/specs/browser-stockfish.md`. | 2026-12-26 |

## Architecture decisions this plan changes

| ADR | Change |
|---|---|
| ADR 0001 Local modular monolith | Stays local and a modular monolith. "One owner, one Mac" becomes "one person per copy, on a Mac". Its module list is replaced by ADR 0011. |
| ADR 0003 Native Stockfish | Amended by decision 36: native Stockfish stays the engine for everything and becomes optional; a browser build stands in when it is missing or not working. |
| ADR 0004 Sealed cookie for the Lichess token | The token's storage rule stays (never in the database), but it is no longer the app's login: it is only a linked-account credential used to call Lichess. |

## Honest expectations

"100 times better" will not come from one rewrite. It comes from removing the Lichess dependency, making every outside piece optional, making first load and engine feedback feel instant, and making the code small enough per area that each change is quick and safe. The largest risk is the profile migration (protected by testing on a copy of the real database). A rough guess, not a measured estimate: about 2–3 months of part-time work at the pace of the last month, with something visible after every part.
