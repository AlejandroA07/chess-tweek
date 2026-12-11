# Platform upgrade plan: from a personal Mac app to a shared, offline-capable, beautiful app

Status: proposal, 2026-12-11. Nothing here is decided until the owner answers the questions in "Decisions for the owner". Each part becomes its own `feature/<topic>` branch and PR, in the order given, and every part keeps `node scripts/verify.mjs` green.

## Where the app stands today (measured on `main`, 2026-12-11)

| Area | Fact | Consequence |
|---|---|---|
| Size | About 38,000 lines of Java in 261 files, 33,000 lines of TypeScript in 147 files, 42 migrations, 760 backend tests. | A real product, not a prototype. The test suite is a strong base to refactor safely. |
| Login | The only way in is Lichess OAuth. Every API request re-checks the token with Lichess; a successful check is reused for only 60 seconds (`LichessSessionService.VALIDATION_REUSE`). | **This is why the app stops working without a Lichess connection.** Within a minute of Lichess being unreachable, every page that needs your data fails, even though the data lives on your own disk. |
| Accounts | 25 migrations already scope rows by `account_id` (the Lichess account ID). | Multi-user data separation is mostly there already; the account identity is the part to change. |
| Hosting model | Bound to `127.0.0.1`, one SQLite file (2.8 GB with the full Puzzle corpus), Stockfish from Homebrew, session-sealing key in `var/`. | Cannot be used by anyone else without running it on their own Mac. |
| Frontend | One 719 KB JavaScript bundle (no code splitting), hash-based routing in an 816-line `App.tsx`, large page files (`GuidedGame.tsx` 1,399 lines), hand-written fetch and validation repeated per feature (`puzzles.ts` and `ownPuzzleApi.ts` validate the same attempt shape twice). | Slow first load and growing cost to change any page. |
| Engine | Native Stockfish runs on the server, one game at a time. | Fine for one person; on a shared server every friend's analysis would compete for one CPU. |
| Delivery | No GitHub Actions workflow; verification runs only on the owner's Mac. | A PR can be merged without the gate having run anywhere visible. |

## Answer to "why is the app always connected to Lichess?"

It is a design choice from the start (ADR-004): the app has no accounts of its own, so "who you are" is answered by asking Lichess, and it asks again every minute. That was reasonable for a single-owner app and a quick start, but it ties three unrelated things together:

1. **Who you are** (login),
2. **Where your games come from** (import), and
3. **Live Lichess data** (opening explorer, ratings).

Only the third genuinely needs the network. **Recommendation: separate them.** Chess Tweek gets its own accounts. Lichess and Chess.com become *linked sources* you connect in Settings to import games and show ratings. Once you are logged in, everything stored locally (games, analyses, puzzles, repertoires, notes, training lists) works offline. Features that need live Lichess data (the explorer's Lichess tab, rating refresh, new imports) show "Offline: showing saved data" instead of failing. "Sign in with Lichess" can stay as one convenient login option, but it is no longer the only door.

## The big choice: how a friend gets to use it

| Option | What a friend does | Cost and effort | Recommendation |
|---|---|---|---|
| A. Hosted web app | Opens a link, creates an account. | A small server (about 10–25 EUR a month for 4 vCPU, 8 GB RAM, 80 GB disk), a domain, TLS, backups, and the security work in Part 3. | **Recommended.** It is what "tell a friend to use it" means, and it works on any device, including phones. |
| B. Downloadable desktop app | Installs a Mac/Windows app; everything stays on their machine. | Packaging and signing per platform, a bundled Java runtime and Stockfish, a 2.8 GB Puzzle download per user, no shared data. | Keep as a later option. The multi-user and offline work below also makes this possible. |
| C. Both from one codebase | Either. | A + B. | The long-term shape: one server build that runs "hosted" or "single user on my Mac" through configuration. |

The plan below assumes **A first, built so that C stays possible**: the same app runs in `personal` mode (today's experience, one implicit account, no sign-up screen) or `hosted` mode (accounts, sign-up, quotas).

## The plan, in five tracks and ordered parts

Each part is shippable on its own. Parts in the same phase can run in parallel branches.

### Phase 1 — Foundations that make everything else safe (about 2–3 weeks)

**1.1 Continuous integration.** A GitHub Actions workflow runs `node scripts/verify.mjs` on every PR, with pinned action versions and least-privilege permissions. Branch protection on `main` requires it. *Why first:* every later refactor is large; it must be proven on a clean machine, not only on the owner's Mac.

**1.2 Measurement baseline.** Before optimizing, record numbers to beat: cold start time, first page load (bundle size, time to interactive), the slowest 20 API calls (server timing log), Puzzle start latency, game-analysis time per game, database size per account. Stored in `docs/dev/` and rechecked at the end of each phase. *Rule:* no performance change is merged without a before-and-after number.

**1.3 Frontend toolkit decisions (proposals; each new dependency needs owner approval).**
- *Routing:* a real router with nested routes and per-route code splitting (React Router is the standard choice). Replaces the hash routing in `App.tsx` and makes each page load only its own code.
- *Server data:* TanStack Query for fetching, caching, retries, and offline reads. Removes most hand-written loading/error state and makes "show saved data when offline" a configuration, not per-page code.
- *Response validation:* one schema per API response (Zod), generated or shared, replacing the duplicated hand validators.
- *Alternative if the owner prefers no new dependencies:* the same three ideas as small in-house modules. Slower to build, but possible.

### Phase 2 — Own accounts and offline independence (about 3–4 weeks)

**2.1 `identity` becomes Chess Tweek accounts.** New tables: `account` (internal UUID, display name, email, created), `credential` (password hash with Argon2id, or passkeys), `session` (server-side, revocable, hashed token), `linked_source` (Lichess or Chess.com username, optional OAuth token encrypted at rest). Sessions are checked locally against the database; Lichess is never called to authorize a request.

**2.2 Data migration.** One migration maps the existing Lichess account ID to a new internal account ID across the 25 account-scoped tables, so the owner keeps every game, analysis, Puzzle history, repertoire, and note. Tested on a copy of the real database first, as earlier migrations were.

**2.3 Linked sources.** Settings page: link Lichess (OAuth, only for import and ratings), set a Chess.com username. Unlinking keeps imported games. Ratings are cached with a "last updated" time.

**2.4 Offline behaviour.** Every feature is classified as *local* (works offline), *cached* (shows saved data with its date), or *live* (needs the network, says so politely). The frontend shows one quiet offline indicator. Lichess explorer answers are already cached for 7 days; repertoire coverage and Openings already partly work from cache.

**2.5 `personal` mode.** A configuration switch keeps today's one-person experience: no sign-up screen, one implicit owner account, bound to `127.0.0.1`.

### Phase 3 — Hosted, multi-user, and secure (about 3–4 weeks)

**3.1 Authorization everywhere, tested from the denied side.** Every endpoint already takes an account ID from the session; add a test per controller that user B cannot read, change, or delete user A's games, attempts, repertoires, notes, playthroughs, or studies (the most common real-world flaw in multi-user apps). Add an ArchUnit rule that every repository query that touches account-owned tables takes an account ID.

**3.2 Roles.** `owner/admin` and `user`. The full Puzzle corpus import, engine settings, and the automatic-analysis switch become admin-only. The Puzzle corpus and opening data are shared read-only material for everyone; each user's attempts and lists are private.

**3.3 Hosted hardening.** TLS through a reverse proxy, secure headers (CSP without inline scripts, HSTS, frame-ancestors none), login and sign-up rate limiting, account lockout with backoff, email verification and password reset (or passkeys only, which avoids passwords entirely), secrets from environment or the host's secret store instead of `var/`, dependency and container scanning in CI, structured logs without personal data, and a privacy page.

**3.4 Fair use of shared resources.** Per-user quotas for server-side analysis and for Lichess API calls (Lichess rate-limits per IP, so a hosted server shares one budget across every user; the explorer cache becomes shared across users, which helps a lot). A job queue with per-user fairness instead of "one game at a time for everyone".

**3.5 Database.** Keep SQLite for a group of friends (it handles one server and dozens of users well), with WAL mode, continuous backup (Litestream to object storage), and a restore drill. Move to PostgreSQL only when measured concurrent writes require it; the parameterized JDBC code makes that move mechanical. This reopens ADR-002 deliberately, not now.

**3.6 Deployment.** One container image (Java runtime, built frontend, Stockfish), a single small VM, automatic TLS, a health endpoint, zero-downtime restarts, and a documented "deploy" and "roll back" command. Publishing a release stays an explicit owner action.

### Phase 4 — Speed and efficiency (continuous, measured against 1.2)

- **Engine in the browser for interactive work.** Guided Game, the playthrough, and the Thinking Guide call Stockfish for every move. Running Stockfish as WebAssembly in the user's browser (the approach Lichess uses) makes these instant, free for the server, and usable offline. The server keeps native Stockfish only for batch game analysis with quotas. This reopens ADR-003; Stockfish is GPL-3.0, so the app must publish its source for the engine build it ships (the repository being public covers this).
- **Frontend:** per-route code splitting (target: first load under 200 KB of JavaScript), lazy-load the board and engine, preload fonts, image formats for any new board art, and a service worker so the app shell and saved data open offline.
- **Backend:** add missing indexes found by the slow-query log, cache read-mostly shared data (Puzzle categories, opening catalogue) in memory, paginate every list that can grow, stream large exports, and use Java virtual threads for outbound Lichess and Chess.com calls.
- **Startup:** move index rebuilds that run at boot (for example the Openings Puzzles index, about 3–6 s) to a background task with a "preparing" state.

### Phase 5 — Code quality and structure (interleaved with the phases above, one area per PR)

- **Split the large files by responsibility**, starting with `GuidedGame.tsx` (1,399 lines), `App.tsx` (816), `GamesLibrary.tsx`, `GameReview.tsx`, `ChessBoard.tsx`, and on the backend `PuzzleCorpusService`, `JdbcPuzzleCorpusStore`, and `RepertoireTrainerService`. Use the `codebase-design` skill's "deep module" vocabulary: small interfaces, behaviour hidden behind them.
- **One Puzzle attempt contract.** Library Puzzles and Own Puzzles share the same rules but have two response types, two controllers' mappers, and two frontend validators. Unify the shape while keeping their storage separate (as `07-performance-training-lists.md` requires).
- **A typed API client** generated from one OpenAPI description, so frontend and backend cannot drift.
- **Consistent error model**: one problem-details JSON shape for every error, with stable codes the frontend maps to messages.
- **Test pyramid**: keep the fast unit and controller tests; add a small set of end-to-end browser tests (Playwright) for the five most important journeys (sign up, import games, analyze a game, solve a Puzzle, train a repertoire), run in CI.
- **Docs**: `AGENTS.md`'s architecture paragraph has grown into one very long sentence; restructure it into a short table per destination after Phase 2, when the product shape changes anyway.

## Visual direction: experiment, then choose

The owner is open to changing the established design. Proposal: build a **design exploration page** with three or four directions shown side by side on the same real screens (Dashboard, a Puzzle, Game Review), then pick one or mix. `DESIGN.md` stays the single visual source of truth, so the winning direction replaces it in one deliberate update rather than living alongside it.

Candidate directions:

1. **Club room.** Warm wood and green felt tones, serif headings, a real-looking board with subtle grain, brass accents. Calm and classic.
2. **Night study.** Dark mode first: deep navy, soft glowing highlights for best moves and threats, high-contrast board, evaluation shown as a gentle light gradient. Good for long evening sessions.
3. **Editorial.** A magazine feel: large position diagrams as hero images on each dashboard card, generous white space, strong typography, colour used only for meaning (good, mistake, blunder).
4. **Playful progress.** Brighter colours, streaks and progress rings for Training Lists, small piece illustrations, celebratory moments when a Puzzle reaches Mastered.

Ideas that fit any direction:

- **Board pictures on dashboards.** Each dashboard card shows a small live diagram: the next Puzzle, the last game's critical moment, the repertoire position most in need of review.
- **Board and piece themes** chosen in Settings (several free, openly licensed piece sets exist; licences must be checked per set).
- **Motion with purpose.** Pieces slide, a wrong move shakes gently, the evaluation bar animates; all respecting "reduce motion".
- **Progress you can see.** A calendar heat map of training days, rating over time, and Training List flow (Hard to Solve to Mastered) as a chart.
- **Mobile layout** that puts the board first and the panels in a swipe-up sheet, since a hosted app will be opened on phones.
- **Light and dark themes** built from the same tokens.

## Decisions for the owner

1. **Hosted first (A), desktop first (B), or both (C)?** Recommendation: A, built to allow C.
2. **Login method:** email and password, passkeys only, "Sign in with Lichess" kept as an extra option, or a mix? Recommendation: email plus passkey, with Lichess sign-in as an option.
3. **Who can sign up:** invite-only (you send links to friends) or open? Recommendation: invite-only; it removes most abuse and cost risk.
4. **New dependencies (each needs your approval):** a router, TanStack Query, Zod, Argon2 or a passkey library, Stockfish WebAssembly, Playwright for end-to-end tests, Litestream for backups.
5. **Engine in the browser** for interactive features (reopens ADR-003)?
6. **Which visual directions** to mock up first, and should the exploration page be built before Phase 1 so design and foundations move together?
7. **Hosting budget** and whether to buy a domain.

## ADRs this plan reopens

| ADR | Why it reopens |
|---|---|
| ADR-001 Local modular monolith | Stays a modular monolith, but no longer local-only. Its own reopen condition (remote hosting) is met. |
| ADR-002 One SQLite database | Kept for now with backup; PostgreSQL becomes the documented next step when measured. |
| ADR-003 Native Stockfish | Interactive analysis moves to the browser; batch analysis stays native. |
| ADR-004 Sealed cookie for the Lichess token | Replaced by Chess Tweek sessions; the Lichess token becomes an optional, encrypted linked-source credential. Its reopen condition (remotely hosted) is met. |
| ADR-007 No automatic work | Already partly reopened by automatic analysis; a hosted queue with per-user quotas needs its own decision. |

## Honest expectations

"100 times better" will not come from one rewrite. It comes from removing the Lichess dependency, making first load and engine feedback feel instant, and making the code small enough per file that each change is quick and safe. The largest risks are the account migration (protected by testing on a copy of the real database) and hosted security (protected by denied-path tests and invite-only sign-up). A realistic total is about 3–4 months of part-time work at the pace of the last month, with something visible after every part.
