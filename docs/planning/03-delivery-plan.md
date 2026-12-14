# Incremental delivery plan

Chess Tweek is delivered as small, reviewable vertical slices. One stage equals one feature branch and one coherent outcome. A later stage does not begin until its prerequisite has been reviewed.

## Gate for every implementation stage

1. Implement one coherent capability.
2. Add unit, integration, architecture, and relevant browser tests with the behavior.
3. Exercise the capability manually through the real interface.
4. Run `node scripts/verify.mjs` after Stage 1 has created and proven it.
5. Inspect the complete diff and update implementation documentation.
6. Commit the verified stage and push the explicit current feature branch to `origin` when publication is requested.
7. Stop for owner review and merge.

Every handoff lists changed files, commands run, manual checks, and known limitations. The agent commits verified work and may push only the explicit current feature branch to `origin`; the owner alone merges.

## Re-scoped plan (owner decision, 2026-11-14)

The owner's goal is to go from about 1300 to 2000 rapid on chess.com while also playing on Lichess. `04-training-goals.md` records the goal, wishes, and tool research; the later owner decisions in `06-puzzle-library-taxonomy-and-sizing.md`, `07-performance-training-lists.md`, and ADR-010 supersede its proposed Puzzle scheduling and import limits. Stages 0 to 4 are unchanged. From Stage 5 on, the plan below replaces the old stages 5 to 12, with the standalone guided course inserted as Stage 6 by owner decision on 2026-11-16. Guided thinking comes before the full Puzzle corpus, performance training, and openings. The old stage sections further down are kept as "Maybe later" reference and are not scheduled.

Training follows its standalone prompt and `docs/app-material/DESIGN.md`; future Patterns and Openings views still need prompts. Every new view uses project tokens and CSS Modules in the existing shell; no second visual system is introduced.

### Stage 5 — Chess.com games

**Branch:** `feature/chesscom-games` · **Needs:** Stage 3.

- Owner-entered chess.com username stored under the active account.
- Manual Get Chess.com Games through the public Published-Data API: 1 to 50 finished games, optional before-date, idempotent by source and game ID. Since 2026-12-05 (owner request) it also gets every game since the newest stored chess.com game, oldest first, at most 200 games and two years of months per run, so a run that stops at a limit leaves no gap.
- One catalog with a source filter and badge; ratings and history per site; standard games analysis-eligible.
- Acceptance: re-fetching creates no duplicate; 404 username, 429, malformed data, and network failure are visible and recoverable; no personal data is sent in request headers.

Delivered in three parts (owner approval, 2026-11-16):

1. **Catalog for two sites.** Games and analysis versions gain a `source` (`lichess` or `chesscom`) and are keyed by source and game ID; the catalog accepts the chess.com values it needs. Existing games and analyses carry over unchanged; Lichess behavior does not change. No visible change.
2. **Chess.com retrieval.** The validated username is stored under the active account. One request at a time reads the public monthly archives newest first; games are mapped into the shared catalog with moves read from the PGN through the approved `chessgame` library. Idempotent with new, updated, and unchanged counts. The archives carry no per-game rating change, so that field stays empty for chess.com games.
3. **Interface.** Chess.com username on Admin next to the Lichess connection, a Get Chess.com Games panel on Games, the source filter and badge, per-site ratings and history on the Dashboard, and analysis and review for chess.com games.

No new dependency is expected; if `chessgame` cannot read the PGN, a proposal comes to the owner first.

### Stage 6 — Grandmaster Thinking Method

**Branch:** `feature/guided-training-method` · **Needs:** Stage 4.

- Add Training as a first-class shell destination and a Dashboard shortcut into a standalone **Grandmaster Thinking Method** course dashboard.
- Ship the complete first module, Repeatable Move Routine: four browseable lessons with original explanations and recall checklists. Each lesson has a Foundation (Lichess 1500–1700), Development (1750–1950), and Stretch (2000–2200) exercise curated from the CC0 Lichess puzzle database; the bands are source-puzzle selection bands, not rating equivalence claims.
- Reuse the project-styled board for click, keyboard, and drag moves. A submitted move changes the board immediately and rolls back when the server rejects it; answer revelation never draws an automatic arrow. Right-button drag is the pointer shortcut for annotations, with a labeled Draw arrow mode for keyboard use. Validate every submitted UCI move server-side with `chessgame`; keep solutions and explanations server-side until a correct attempt or explicit reveal.
- Keep course content readable offline. Require the authorized Lichess account for lesson starts, hints, attempts, reveals, completion, and account-scoped durable progress.
- Show later course modules as Planned. Do not personalize from game evidence, add performance-list classification, or claim improvement in this stage.
- Acceptance: anonymous callers can read only sanitized authored content; protected actions reject missing sessions and cross-origin writes; invalid lesson/exercise keys and illegal moves are rejected safely; progress survives restart; all 12 exercises, complete source lines, rating tiers, and Lichess source records pass content validation; the interface remains keyboard-operable and responsive.

#### Stage 6 follow-up — Focused practice board

**Branch:** `feature/training-practice-experience` · **Needs:** Stage 6.

- Show one active exercise board at a time with Previous and Next controls, while keeping its prompt, hints, feedback, and explanation beside the board or below it on narrow screens.
- Use the shared board behavior everywhere: distinguish the origin and destination of the last move, allow multiple right-drag or keyboard-created arrows, and clear user arrows on the next normal left interaction or move.
- Keep the 12 existing exercises and progress contract unchanged. This slice does not create a second library or pre-empt the Puzzle Library schema.
- Acceptance: only one exercise board is present; navigation preserves the lesson order; accepted and revealed moves show their last-move squares without automatic solution arrows; rejected attempts restore the position and previous highlight; multiple annotations stack and clear predictably; the interface remains keyboard-operable and responsive.

#### Stage 6 follow-up — Board exploration

**Branches:** `feature/board-exploration`, `feature/legal-board-exploration` · **Needs:** Focused practice board.

- Keep an answered or revealed position interactive without creating another course attempt or changing saved progress. Alternate the side to move and retain a local position history; scrolling over the board moves backward and forward through that history, and a move made after rewinding starts a new continuation.
- Enforce legal local exploration: piece movement, blockers, captures, promotion, castling and en passant state, and king safety. An illegal move leaves the position and side to move unchanged and gives accessible feedback.
- Let planning arrows start on any square, including an empty one, because they may describe a future line. Accept any straight, diagonal, or knight movement vector without checking occupancy or blockers; reject vectors no chess piece can make. Render knight vectors with a right-angle path and preserve the existing stacking and clearing behavior.
- Acceptance: answered positions never lock; continued moves do not call the course-attempt endpoint; wheel navigation restores every recorded position and last-move highlight; illegal moves never enter history; planning arrows work from empty squares; `b1-c4` is rejected; knight arrows are bent; click, drag, keyboard annotation, orientation, and responsive behavior remain covered.

### Stage 7 — Shared training foundation

**Needs:** Stage 6.

Deliver this stage as three independently reviewed parts:

1. **Puzzle Library and taxonomy — delivered in PR #42.** Branch: `feature/training-core`. Add the central `training`-owned Puzzle, classification, Puzzle Collection, and Exercise-reference schema from ADR-009. Extract the bounded Lichess parser/normalizer from the existing course selector into one explicit local importer. Preserve CC0 provenance and snapshot metadata, expose all current Lichess theme names, keep openings as a separate hierarchy, and migrate the 12 guided-method exercises to stable Puzzle references before adding the full catalog interface.
2. **Full Puzzle corpus and controlled access — delivered in PR #49.** Branch: `feature/full-puzzle-corpus`. Storage and sampling are recorded in ADR-010; measurements are in `docs/dev/2026-11-19-full-puzzle-corpus.md`. Add the explicit Admin workflow to download, verify, import, resume, cancel, and later update the complete official Lichess Puzzle snapshot. Preflight disk space, expose progress, retain auditable snapshot metadata, delete the compressed source only after a verified import, and implement indexed purpose-specific queries for exact Puzzle references, Random, and category selection. Update checks and downloads are manual-only Admin actions. Apply the retention and immutable-position conflict rules in ADR-010.
3. **Normal Puzzle performance training — delivered in PRs #52, #53, #54, #56, #58, and #59.** Branch: `feature/puzzle-performance-training`. Deliver it as four independently reviewed slices (owner decision, 2026-11-20): 3a the backend performance core (account attempts, server-checked solving with hint and Show solution, list rules, Random that excludes classified Puzzles, By Category that excludes Mastered Puzzles, and corpus retention); 3b the Puzzle dashboard with Random and By Category; 3c the Repetition dashboard, Practice Sessions, and Mastered view; 3d guided methods updating the same performance state. Add the main Puzzle dashboard, one-at-a-time Random, By Category, and the normal-Puzzle Repetition dashboard. Record account-scoped attempts and apply the exact classification, counters, strikes, advancement, demotion, session-randomization, and Mastered behavior from `07-performance-training-lists.md`. Guided methods update the referenced Puzzle's same performance state while preserving independent course progress.

- Part 1 acceptance: import is explicit, bounded, deterministic, resumable, and reports its storage result; duplicate provider/external IDs do not create duplicate Puzzles; methods can invoke an exact Puzzle by internal ID without owning it; removing a method does not remove its Puzzle.
- Part 2 acceptance: the complete verified snapshot is stored without duplicate provider/external IDs; interruption resumes safely; insufficient disk space and conflicting immutable records fail safely; the compressed source is deleted only after verification; manual update checks do not trigger downloads; indexed selection avoids a full-corpus random sort; missing referenced or attempted Puzzles survive refresh.
- Part 3 acceptance: attempts are scoped to the active account and reusable across methods; Random never returns a classified Puzzle; an incomplete Puzzle remains unclassified; every list transition matches the decision table; session order is freshly randomized without repeats until the list is exhausted; counters, strikes, and Mastered categories survive restart; guided-course completion remains independent from Puzzle performance state.

### Stage 8 — Own Puzzles

**Branch:** `feature/own-puzzles` · **Needs:** Stage 7 Part 3.

- Create an Own Puzzle for every owner inaccuracy, mistake, and blunder from a completed My Moves analysis. Never create one from Opponent Moves findings. Prevent reanalysis of a perspective that already completed while still allowing the missing perspective.
- Store Own Puzzles and their classification/attempt state separately from the Lichess Puzzle Library. Group them by opening, game phase, and tactic label and link each one to its exact source Game Review position.
- Add New Own Puzzles, Discarded with Restore, all-category summaries, and a separate Own Puzzles repetition dashboard. Apply the same performance rules as normal Puzzles without sharing selection pools, history, or state.
- Acceptance: game retrieval and Own Puzzle creation are idempotent; each owner inaccuracy, mistake, and blunder produces one Own Puzzle; leaving a new attempt incomplete keeps it new; discard prevents classification and restore returns it new; the normal Puzzle dashboard never returns an Own Puzzle; progress survives restart.

Owner decisions (2026-11-22):

- **Solution:** an Own Puzzle starts at the position before the owner's labelled move and asks for two owner moves: the engine's top move, the engine's reply played automatically, then the engine's top move again. Only the top line counts as correct; other good moves are Wrong Moves. When the stored top line is shorter than three plies, for example because the first move mates, the puzzle is that shorter line. The mating-move rule of Stage 7 still applies: any mating move solves.
- **Source analyses:** only My Moves analyses completed after Stage 8 ships create Own Puzzles. Analyses stored before then are not backfilled.
- **Labels:** inaccuracies, mistakes, and blunders all create Own Puzzles; the owner discards unwanted ones.

Deliver this stage as three independently reviewed parts (owner decision, 2026-11-22):

1. **8a — Own Puzzle creation (backend).** On completion of a My Moves analysis, create one Own Puzzle per owner inaccuracy, mistake, and blunder from the stored analysis: position, two-move solution, label, opening, game phase, tactic label, and a link to the exact Game Review position. Creation is idempotent, never uses Opponent Moves findings, and is stored separately from the Lichess Puzzle Library. Prevent reanalysis of a perspective that already completed while still allowing the missing one.
2. **8b — Own Puzzle training state (backend).** Account-scoped attempts and Training Lists for Own Puzzles under the same rules as normal Puzzles, with separate selection pools, history, and state. New, Discard, and Restore: an incomplete attempt keeps a puzzle New, Discard prevents classification, and Restore returns it New. By owner decision on 2026-11-23, 8b delivers all of the Own Puzzles backend, including repetition sessions, Mastered practice, the opening, phase, and tactic summaries, and their endpoints, so 8c is only the screens. Openings are grouped by family: the stored name before its first `:` or `...` (owner decision, 2026-11-23).
3. **8c — Own Puzzles interface.** New Own Puzzles, Discarded with Restore, summaries by opening, game phase, and tactic label, and a separate Own Puzzles Repetition dashboard, all built from `docs/app-material/DESIGN.md`. By owner decision on 2026-11-23, New Own Puzzles from both sites are shown together with a site filter and a newest or random solving order, which adds small backend parameters to 8c.

### Stage 8B — Deeper Game Review

**Branch:** `feature/<topic>` per part · **Needs:** Stage 8 (owner decision, 2026-11-22: after Own Puzzles, not before).

Stockfish reports only evaluations and move lines; every word in a Game Review is built by the app from them. This stage adds more of that meaning and is kept deliberately simple (owner decision, 2026-11-23); the further ideas from `09-game-review-explanation-research.md` are listed under "Maybe later — Game Review explanation extras". Tactic labels are computed from the stored engine lines each time a review opens, so both parts also improve games analysed earlier, and the grouping of existing Own Puzzles, without reanalysis.

1. **More named tactics.** Add, in this order, discovered attacks and checks, pins, skewers, removing the defender, trapped pieces, deflection, and in-between moves to the tactic labels, under the existing conservative rule: a label is given only when the stored line proves the gain. Each motif has its own tests, including a near miss that must not be labelled. The rules are written for this project, not copied from another tagger.
2. **Measurable positional reasons.** When no tactic explains a loss, the coach card's "Why?" names the measurable features that clearly changed between the end of the engine's preferred line and the end of the line after the played move, a few plies deep: material, the bishop pair, the king's pawn cover and open files near the king, isolated, doubled, and passed pawns, castling, development in the opening, and piece mobility only when the change is large. The wording states these as observations, not as the engine's reasons, because Stockfish's neural evaluation does not break its score into human reasons. By owner decision on 2026-11-24, observations cover inaccuracies as well as mistakes and blunders, and this part also adds the "only move" signal: the engine's move is named the only good one when the next stored line scores at least 20 expected-score points less.

- Acceptance: every new label and reason is proven by a test position and a near miss; reviews of stored analyses show the new labels without reanalysis; the coach card never names a reason that did not change.

### Stage 9 — Pattern ladders

**Branch:** `feature/<topic>` per part · **Needs:** Stage 7 Part 3. Owner request, 2026-11-24. It replaces the earlier curated named collections. The design was simplified by owner decision on 2026-11-26: a ladder is one pattern climbed by rating, with no fixed set size, no depth or combination steps, and no project shape check.

A pattern ladder trains recognition of one pattern by showing many real puzzles of it, from the easiest to the hardest. The owner chooses a pattern and a rating package, plays as many puzzles as they want, and moves to another package or pattern whenever they decide.

Decisions (owner, 2026-11-26):

- **Patterns:** the named mates and the named tactics. Both work the same way. A pattern is a Lichess theme, trusted as tagged; there is no project-written check of the final position.
- **Rating packages:** a fixed list: up to 1000, 1000–1400, 1400–1800, 1800–2200, 2200–2600, and 2600 and above. Each package shows how many puzzles it holds for the chosen pattern. There is no rating floor or ceiling beyond what the corpus holds.
- **Order:** inside a package, puzzles run from the lowest rating to the highest. There is no ordering or filter by mate depth or puzzle length.
- **No combinations:** there is no filter or step for a second theme on the same puzzle.
- **Resume:** each pattern and package remembers where the owner stopped and continues from the next puzzle. The owner can restart a package from its beginning.
- **Quality gates:** as for the guided course. Rating deviation at most 90, popularity at least 80, at least 200 plays.
- **Real puzzles only:** every puzzle comes from the imported, already verified corpus. Positions are not generated or altered.
- **Training state:** attempts update the same Puzzle Training List state as every other puzzle, so misses reach Repetition as usual. Ladders reference shared Puzzles and never copy them.
- **Build-up:** training the set-up before a pattern is not part of this stage (owner decision, 2026-11-26). The ideas below stay for later; Thinking Practice is separately scheduled as Stage 10B.
- **Jump (Part 2, owner request, 2026-11-26):** in a package, go to any puzzle number, or to the last 20 or last 10 puzzles when the package has more than that.
- **Fast ladder (Part 2, owner request, 2026-11-26):** a card first on each ladder page. Each start draws a new random set: one puzzle of the pattern from each 200-point step (below 800, 800–999, up to 2000–2199), then, in random order, one puzzle of the pattern that also carries each other pattern Theme (a "combination", for example Advanced pawn with Capture the defender), rated 2000–2199 or, when there is none, as near to it as possible. A combination that never occurs is left out. Mastered puzzles are skipped.

The Themes page from Stage 7 Part 3b already lists these themes and plays puzzles from them, so the ladder builds on it. Confirmed by the owner on 2026-11-26:

- The patterns are the themes in the Themes page sections Mate themes, Motifs, and Advanced.
- A package skips Mastered puzzles, as By Category does.

**Maybe later: training the build-up.** Possible approaches recorded on 2026-11-24:

- **Earlier start.** Start a puzzle some moves before the pattern, so that the set-up moves are part of the solution. The corpus stores each puzzle's source-game link, but not the earlier moves. Getting them would mean fetching the source game from Lichess, a new outbound call that needs its own decision on caching and failure.
- **Ingredients check.** Before or instead of moving, the owner names what the pattern needs: the open file or diagonal, the guarded escape squares, the defender to remove. The answer is checked against the project's own geometry rules, never against generated text.
- **"Almost there" positions.** Puzzles whose solution creates the pattern with a forcing set-up, using corpus combinations such as clearance, attraction, or deflection followed by the mate.
- **From the owner's own games.** Positions from stored Game Reviews where the pattern became available, or was available to the opponent, a few moves later.

- Acceptance: each package holds exactly the quality-gated corpus puzzles of its pattern within its rating range, ordered by rating. Leaving and returning resumes at the next puzzle. Ladder practice uses the existing Puzzle state. No Puzzle record is copied or altered. Counts match the imported snapshot.

### Stage 9B — Pattern families

**Branch:** `feature/<topic>` per part · **Needs:** Stage 9. Owner request, 2026-12-13; decisions 2026-12-14. The plan, findings, and acceptance are in `17-pattern-families.md`.

- Look-alike puzzles back to back. As built (owner decision 7, 2026-12-14), a Fork family is the puzzles whose forking piece is the same; each puzzle's full pattern is stored for finer families later. Each family is split into rating packages of 1500–1699, 1700–1899, 1900–2099, and 2100–2299; a package with fewer than 10 puzzles is not shown. Inside a package, the fewest pieces on the board come first.
- Parts: 1, Fork families, backend, with wider fork rules; 2, families by forking piece and the Fork families pages under Training; 3, Pin, Skewer, and Discovered attack, one part each.

### Stage 10 — Opening explorer

**Branch:** `feature/opening-explorer` · **Needs:** Stage 5 and Stage 7 Part 2.

- Move statistics for any position from Lichess Masters, Lichess by rating band and speed, and My games computed from stored games of both sites.
- Opening context in Game Review (owner decision, 2026-11-22), kept simple: the named opening at each move from the free Lichess opening table (CC0, bundled as data), and the first move that left known theory (by either side since 2026-11-27, see the decisions below), using the Lichess rule of at most one Lichess Masters game, with the main moves at that point.
- The purpose of an opening or line is authored text, not engine output.

Decisions (owner, 2026-11-26):

- **Starter notes:** the project ships short starter notes, written for this project, on the plans of the London System and the Caro-Kann Defense. The owner can edit them. No generated or copied text (Wikibooks is CC BY-SA and is not used).
- **Explorer calls in Game Review:** only on an explicit owner action. The review opens offline with the opening name from the bundled table; a "find where I left theory" action makes the bounded, cached Masters requests.
- **Left theory:** the Lichess rule only: a move with at most one Lichess Masters game. There is no second check against rating-band games. Changed by owner decision on 2026-11-27: the first such move by **either** side, checked for at most the first 15 moves of each side, so the review says when the opponent left theory first. The stored Stockfish analysis then judges that move and the owner's reply, and the board shows the move played with an arrow for a main Masters move or Stockfish's move.
- **Opening table:** bundling the CC0 Lichess opening-name table as data is approved. No code dependency is added, and no LLM is used.
- **Parts:** Part 1 is the backend: the server-side explorer proxy with its cache, failure handling, and My games statistics from stored games of both sites. Part 2 is the explorer page and the starter notes. Part 3 is the opening context in Game Review.
- Acceptance: the Lichess token never reaches the browser; upstream failure and 429 leave My games usable; responses are cached.

Decisions (owner, 2026-11-27), after the first live use of Part 3:

- **Part 4, "Study this variation":** a page opened from where theory ended, to understand the variation deeply. It holds:
  - the main line: the most played Masters moves until theory ends, then Stockfish for a few moves, playable on the board;
  - 10 Masters games of the variation to step through. Downloading the full moves of Masters games from Lichess is approved, saved after the first time;
  - studies: public Lichess studies added by link, attached to the positions they cover, and the Wikibooks "Chess Opening Theory" page for the line or the nearest one before it. Both are fetched when asked, shown with their author and a link, saved only in the local database, and never committed to the repository. This replaces the 2026-11-26 rule that Wikibooks is not used. A starter list of good public studies for the London System and the Caro-Kann Defense is researched and proposed to the owner;
  - two puzzle packages of the variation, Opening and Middlegame, rated 1800–2199, with the guided-course quality gates, hardest first, remembering the owner's place like pattern ladders, and counting in the Training Lists. A variation never uses its whole family's puzzles: when Lichess tags none with the variation, the page shows no packages (owner decision, 2026-12-01);
  - the owner's notes at the position.
- **Strong players only:** the study page never shows games of lower-rated players, and the explorer's Lichess default becomes the strongest rating group.
- **No measured plan statistics and no AI explanations** for now (counts of castling sides, pawn breaks, or puzzle themes were rejected as not instructive).
- **Part 5, an interactive playthrough with Stockfish (owner clarification, 2026-11-27):** not play for its own sake. From any position (where theory ended, a Masters game, the end of the main line), the owner plays moves on a board with the evaluation bar updated after every move. After each owner move, Stockfish judges it with the Game Review labels within about a second. When it was not the best move, an arrow shows the better move, with "Take back and play it" and "Keep my move". Back and forward step through everything played, and a move from an earlier position starts a branch, so nothing is lost. "Why" comes only from Stockfish's lines and the proven tactic and observation rules: the engine's answer to the owner's move and the line after the better move. The other side always moves by itself: inside Masters theory it plays the most common Masters move, afterwards Stockfish's best move. The owner never has to move the other side (owner decision, 2026-11-27), so there is no switch for it. There are no strength levels. Stockfish is shared with game analysis, and the board says when it is waiting for an analysis.

Decisions (owner, 2026-12-01), on the Part 5 proposal:

- **Slices:** 5a, the backend that judges a move and plays the other side's reply (`docs/dev/2026-12-01-playthrough-move-judge.md`); 5b, the board that accepts moves, the evaluation bar, the better-move arrow with "Take back and play it" and "Keep my move", back and forward with branches, and the three entry points; 5c, "Why" from Stockfish's lines and the proven tactic and observation rules; 5d, saving a playthrough to Games.
- **Depth:** Quick is the default: both searches around a move use the quick node budget (about 0.75 seconds each), with no deep pass. The owner can choose Deep instead: both searches use the deep budget (about 3 seconds each), the searches the Game Review's deep pass uses, so its labels match the review's.
- **Saving:** a playthrough is discarded by default when the page is left. The owner can choose to save it to Games. What a saved playthrough holds (one line or its branches), how Games marks it, and whether it can be analyzed or count in My games statistics are decided before 5d.

Decisions (2026-12-01, owner delegated: "do what you think is best"), for Part 5d:

- **What is saved:** the line on the board when "Save to Games" is pressed, from the start through the end of the shown branch. Each save is its own entry, so other branches can be saved too; a reopened playthrough saves its changes in place.
- **Where it shows:** a "Saved playthroughs" panel on Games, not the game catalog. Opening one restores the playthrough at its last move with Stockfish's verdicts and coach cards, so it can be continued.
- **What it counts for:** nothing else. A saved playthrough is not analyzed again (every move was already judged), counts in no game or My games statistics, and creates no Own Puzzles, because its moves were not played against a real opponent.

### Stage 10B — Thinking Practice

**Needs:** Stage 10, including its interactive Stockfish playthrough. Owner decision, 2026-11-29: record now and implement after the current opening work. Scope and acceptance contract: `12-thinking-practice.md`; research: `11-thinking-process-practice-research.md`.

Deliver three independently reviewed slices, each on its own `feature/<topic>` branch:

1. **Guided Reasoning and the new view.** Add **Training → Thinking Practice**, alongside the existing Grandmaster Thinking Method. Deliver original worked examples, prediction with explanation, response-first feedback, and the choice of full questions, short cues, or no prompts. Reuse the legal board and canonical design. Validate the curated positions and reference lines; save practice separately from existing course progress and Puzzle Training Lists. Owner tries this mode before its experience informs the following slices. By owner decision on 2026-12-03, Puzzle Loop is built before that live check, which the owner will do later.

   Owner decisions, 2026-12-02, deliver it as two independently reviewed parts:
   - **Part 1a, content and service** (`feature/guided-reasoning-core`): 12 curated positions, the four themes (a threat, an opportunity, a tempting unsafe candidate, and an ordinary position without a tactical win) each at the three stages (worked example, partly completed exercise, full routine). The shipped set comes from Lichess CC0 sources: puzzle positions from the Lichess puzzle database and the ordinary positions from Lichess database games, with original explanations and recorded provenance. A test proves every position and reference line legal; each reference line is checked with local Stockfish while authoring. A new migration saves practice responses apart from course progress and both Puzzle Training Lists. The account-scoped API withholds reference answers until a response is committed, with denied-path tests.
   - **Part 1b, the page** (`feature/guided-reasoning-page`): Training becomes a sub-menu, like Puzzles, with **Grandmaster Thinking Method** and **Thinking Practice**. The page provides the worked example, prediction with explanation, the full routine, the help levels, feedback, Review example, and Try another position.
   - Adding positions from the owner's own games is a later option and is not part of Part 1.
2. **Puzzle Loop.** Apply the same routine repeatedly to suitable Own Puzzles, library Puzzles, and ordinary positions, preserving provenance and reference identities. Show the preceding move; accept reasoning and a tentative candidate before the final move; provide supported reference feedback, exploration, and Next position. Repeat the routine after opponent replies in multi-move exercises. Never classify a source Puzzle or move its Training List state through this mode.

   Owner decisions, 2026-12-03, deliver it as two independently reviewed parts:
   - **Ordinary positions** come from the owner's own analyzed games: owner moves in a stored My Moves analysis with no inaccuracy, mistake, or blunder label, no tactic label, and no mate event. Their checked answers are the stored engine lines that lose no more than the inaccuracy threshold; any other move is "not among the checked answers", never wrong. They exist so that not every position announces a tactic: each time, the player must decide whether a tactic is there at all.
   - **Library Puzzles** are drawn at random from a rating range the player sets on the page, 1400–1799 by default. Themes, ratings, and other hints stay hidden until the response is committed.
   - **Multi-move exercises** restart the routine at Read after every opponent reply, at the player's chosen help level.
   - **The page explains the mode**: a visible panel says what Puzzle Loop is for, where its positions come from, and the rating range in use, so the player knows what they are practising while playing.
   - **Part 2a, sources and service** (`feature/puzzle-loop-core`): the ordinary positions from analyzed games (new analyses and those already stored), the position pools, sessions without immediate repeats, practice records apart from both Puzzle Training Lists and from Guided Reasoning, and the account-scoped API that withholds the reference until commitment, with denied-path tests.
   - **Part 2b, the page** (`feature/puzzle-loop-page`): Puzzle Loop under Thinking Practice, with the explanation panel, the rating range, the routine at each owner decision, feedback with the reference line and exploration, Try again, and Next position.
   - Decisions after the code and spec review of 2026-12-03, made on the owner's instruction to apply every fix and decide the best course:
     - **Ordinary positions** keep the stricter filters added in Part 2a: past the opening, the mover's expected score between 15% and 85%, no only-move signal, and an opponent move into the position that gave away less than an inaccuracy. Without them, an "ordinary" position could hold a win the owner found, or be already decided.
     - **The player's own comparison** of each answer with the reference line is saved per decision, as in Guided Reasoning, and never changes the checked move result.
     - **The feedback has no written explanation**, only the checked moves and line, because these positions have no authored reasoning. The page says so.
     - **A solution seen outside the loop** (in Puzzles or Own Puzzles) does not yet make a loop answer assisted. It is listed for later consideration below.
3. **Guided Game.** An untimed game from the starting position, owner colour selection, the same questions before every owner move, and automatic local Stockfish replies. Reuse the shared engine/board capability from Stage 10; hide evaluations and suggestions until commitment, offer review and retry, and handle engine contention/failure without losing the position. Decide playing-strength controls and exact resume storage before this slice.

   Owner decisions, 2026-12-03 (taken before the owner's live check of the first two modes, which the owner will do later), deliver it as two independently reviewed parts:
   - **Playing strength:** the owner picks a target rating before each game, 1500 by default, within the range the installed Stockfish supports for its limited-strength mode (about 1320 to 3190). Stockfish plays deliberately weaker moves to match it. Judging the owner's moves still uses the benchmarked full-strength analysis.
   - **Review of every move:** each committed owner move is judged with the playthrough's quick judgement: its label, the better move, and Stockfish's line. The owner then keeps the move, or retries from the position before it. A kept move after a retry is marked as retried, so the game is never presented as untouched.
   - **Saving:** a game is discarded by default when the page is left. The owner can save it when it is worth keeping, with its moves, routine answers, judgements, and retries. A saved game can be reopened to continue, and is listed with Guided Game. A saved game counts in no game or My games statistics and creates no Own Puzzles, because it was not played against a real opponent.
   - **Part 3a, engine play and service** (`feature/guided-game-core`): the limited-strength engine reply through the shared single-engine access, the move judgement, saved games with their answers, and the account-scoped API, with denied-path tests.
   - **Part 3b, the page** (`feature/guided-game-page`): Guided Game under Thinking Practice, with colour and rating selection, the routine before every owner move, the review with Keep or Retry, game endings, engine waiting and failure states, and Save.

   Owner decisions, 2026-12-04, after trying the merged page: writing the four routine answers before every move, from move 1, and reviewing moves that had no error, made the mode tiring and unclear. They replace the parts of the 2026-12-03 decisions above that conflict:
   - **Start in one of the owner's games:** the start screen lists the owner's last 10 analyzed games and their favorite games. A chosen game opens on a board just before the owner's first mistake in it. With the step arrows or the arrow keys the owner can go back to the start or forward to any move, and the game starts from the position shown, with the owner playing their own colour. The standard starting position stays available. Two earlier versions were built and replaced the same day at the owner's request: starting where theory ended, and starting at a random Own Puzzle (which opened an endgame).
   - **Favorite games:** a whole game can be starred, and unstarred, in Games and in Guided Game's game lists. Favorites stay listed in Guided Game to play from at any time (at most 200).
   - **Review only errors:** a move Stockfish finds no error in is kept at once and Stockfish replies. Only an inaccuracy, mistake, blunder, or a missed or allowed mate stops the game for the review, which adds the Game Review's coach card (Why?) and keeps Keep or Retry.
   - **A checklist instead of written answers:** the four routine steps are shown as a checklist of their cues to tick before moving. Nothing is required, and the move is played when it is made on the board.
   - **Part 3c, the rework** (`feature/guided-game-rework`): those three changes (`docs/dev/2026-12-04-guided-game-rework.md`).

   Owner decisions, 2026-12-09: the owner is rated 1500 on Lichess and their first milestone is 1900. They replace the parts of the decisions above that conflict:
   - **The most played replies as the opponent:** instead of Stockfish, the opponent can play the replies Lichess players rated 1400–1999 played most in Rapid games (the explorer's 1400, 1600, and 1800 groups), at a chosen rank (1 is the most played, up to 12) or at random within a chosen range of ranks. A rank past the replies played in a position plays the least played of them. Where no games at that level reached the position, Stockfish plays at the chosen rating. (The "One screen" follow-up below removed Stockfish as an opponent to choose.)
   - **Every move judged at once:** each owner move is judged by Stockfish and kept at once, with the label, the better move and its line, and Stockfish's answer shown beside the board while the game goes on. The coach card (Why?, the threat, what to train) is not shown in Guided Game (owner request, 2026-12-09). Keep or Retry is gone; a saved game left waiting for it returns to the owner's move with the move recorded as tried (migration V35).
   - **Take-backs:** any owner move can be taken back, during the game or after it ended, to play again from the position before it; the taken-back move stays recorded as retried.
   - **The most played moves:** for each move already played, the owner's and the opponent's, the page lists what players at 1400–1999 played in that position, with the game's move marked. The list for the position the owner is about to move in is not shown, because it would give the answer away.
   - The game still opens just before the owner's first mistake, with stepping back to any earlier move before starting.
   - **No coach card, and board buttons in place of Draw arrow** (follow-up requests the same day): the verdict panel no longer shows the coach card, and Starting position and Flip board sit beside the board's step buttons.
   - **One screen** (follow-up requests the same day): Guided Game opens on a board ready to play from the starting position, with "Starting position" to begin again and "Flip board" to play the other side, before or during a game. There is no choice of start, opponent, or side, and no turn panel or checklist. The opponent always plays the most played replies, with Stockfish where none are left. The box beside the board is as tall as the board and holds the verdict on the last move, the opponent's replies with a "Manual" button to choose them from the Lichess list (shown only on the opponent's turn), and the game record. The owner's games are under the board as a grid of three to a row, and choosing one opens it at the first mistake. Manual replies are recorded as the owner's choice (migration V36).
   - **Part 3d** (`feature/guided-game-common-replies`, PR #124): those changes (`docs/dev/2026-12-09-guided-game-common-replies.md`).

   Owner requests after trying Part 3d, 2026-12-09:
   - **Only the wrong moves are named:** no "Your last move" title and no "Stockfish found no error". An inaccuracy, mistake, blunder, or missed or allowed mate is the panel's heading ("5. h3 is a mistake"), with what it cost, the better move, its line, and Stockfish's answer. A move with no error that was not Stockfish's first choice reads "5. h3 is OK" with the better move only. Stockfish's own first choice gets no verdict. The game record no longer writes "no error" beside a move.
   - **Folded until asked for:** in Auto, the reply settings ("Reply settings") and the Lichess list ("Most played moves") are folded, with a one-line summary of how replies are chosen; in Manual the list shows on the opponent's turn, to choose from. The most played moves before the owner's own move are folded under "Most played and Stockfish's best".
   - **Stockfish's two best moves:** beside the most played moves before the owner's move, Stockfish's first and second choices with their lines. The second comes from the same search that judges the move (its MultiPV lines), so no extra engine time is spent; it is kept with the move (migration V37). Moves kept before this change have no second choice.
   - **The evaluation bar** (owner request, 2026-12-10): the playthrough's bar beside the board, reading Stockfish's evaluation after the owner's last move until their next move, from the search that judged it (migration V38). It never reads the position the owner is about to move in.
   - **The board in the middle** (owner request, 2026-12-10): the verdict to the left of the board, with "Most played and Stockfish's best" as a brown button first, "Take back" beside it, and the verdict beside them when it fits; the opponent's replies to the right; the game record under the board; every panel compact and no taller than the board.
   - **Part 3e** (`feature/guided-game-quiet-panel`): those changes (`docs/dev/2026-12-09-guided-game-quiet-panel.md`).

All three modes are untimed. No speed target or mandatory delay is part of this feature. Explain that free-text answers are self-compared, and grade board answers only where validated evidence supports it. Each slice includes account isolation, same-origin write protection, answer withholding, illegal/stale/duplicate-action checks, keyboard and responsive use, manual exercise, and the complete verification gate. Do not promise habit formation or rating gains.

### Stage 11 — Repertoire builder

**Branch:** `feature/repertoire-builder` · **Needs:** Stage 10B.

- White and Black repertoires starting with the London System and the Caro-Kann Defense; move tree, coverage target, next and biggest gap, transpositions, notes, PGN export.
- Acceptance: export writes the tree with the visible notes; gaps match the coverage rule.
- **Viewer only (owner decision, 2026-12-06):** after the Stage 12 decisions below, moves are not edited by hand. The page shows the tree, coverage, gaps, notes, and the Lichess moves, and exports PGN; adding and removing moves, the "Add the moves I play" switch, and PGN import were removed before merging. The two starting repertoires keep their first moves, which are the fixed moves of decision 2 under Stage 12.

Decisions (owner, 2026-12-05, taking the recommendations):

- **Repertoires:** any number of named repertoires (at most 50), each with a colour and start moves from the standard start. Two are created once per account: "London System" (White, from the first move, with 1.d4 d5 2.Bf4 and 1.d4 Nf6 2.Bf4) and "Caro-Kann Defense" (Black, after 1.e4, with 1...c6 2.d4 d5 and 2.Nc3 d5). The owner prepares one move where the repertoire's colour is to move and any number of replies for the other side. Moves are stored per position, so transpositions meet the same prepared moves.
- **Coverage:** counted from Lichess Rapid games rated 1600–1999, with a default target of 1,000 games, changeable per repertoire. A line is covered once it reaches a position played fewer times than the target. A gap is a position at or above the target where the owner has no prepared move, or an opponent reply at or above the target with no prepared answer; a reply into a position the repertoire already holds counts as covered. The check uses the explorer's cache and stops, saying why, on a Lichess rate limit, an unreachable Lichess, or after 25 seconds or 600 positions; checking again continues from the saved answers.
- **Notes:** shared with the explorer: a repertoire position shows and edits the same per-position note. Export writes the visible note as the comment.
- **Parts:** 11a, the backend (migration V33, the move graph, PGN export, coverage, the account-scoped API); 11b, the Repertoires page under Openings. Both are on `feature/repertoire-builder` (`docs/dev/2026-12-05-repertoire-builder.md`).

### Stage 12 — Repertoire trainer

**Branch:** `feature/repertoire-trainer` · **Needs:** Stage 11.

- Repertoire positions drilled with popularity-weighted opponent replies, notes after each move, and session statistics.
- Before implementation, decide repertoire-specific selection and progression rules. The Puzzle performance lists are not automatically reused for repertoire moves.

Decisions (owner, 2026-12-06). The repertoire is not built by hand: the trainer finds the best move, saves it the first time a position comes up so the drill expects one consistent answer, and drills the owner on it.

1. **The owner's move in a new position:** Stockfish's best move.
2. **Fixed moves:** only the opening's first moves are fixed (for the London System, 1.d4 and 2.Bf4); from there, Stockfish decides.
3. **Opponent replies:** one of the 5 most played replies, picked at random with weights by how often each is played.
4. **The opponent's level:** Lichess Rapid games rated 1600–1999.
5. **Depth:** a drill line ends once its position is played in fewer games than the repertoire's coverage target.
6. **A wrong move:** shows the right move, Stockfish's evaluation of both, and the note; the owner then plays the right move before going on, and the position comes back soon.
7. **Repetition:** spaced. A wrong position comes back in the same session, then the next day, then after longer gaps each time it is answered right.
8. **Learned:** right 5 times in a row, on different days; a later mistake makes it unlearned again.
9. **Stockfish:** depth 22, run once per new position and saved.
10. **Hand-made moves:** none. The trainer uses Stockfish's best; the Repertoires page is a viewer of what was learned (Stage 11 was cut down to a viewer before merging).
11. **A better move found later:** the trainer asks the owner ("Stockfish now prefers …, by n pawns") and replaces the saved move only if the owner agrees; the position's progress then starts again.
12. **Session end:** accuracy (right first time out of all), learned count and new positions met, the weakest positions with a link to each, and the coverage the learned positions reach.

Follow-up decisions (owner, 2026-12-06): Stockfish uses the benchmarked deep node budget (about three seconds, as the Game Review does) rather than a fixed depth 22; a session starts with the positions due, then new lines from the start, and ends after 20 answers or when stopped; the London System's fixed moves are 1.d4 and 2.Bf4, the Caro-Kann Defense's 1...c6 and 2...d5, and a repertoire made from the explorer has none.

- **Parts:** 12a, the backend (migration V34, the trainer service, the Stockfish adapter in `composition.repertoire`, the API; `docs/dev/2026-12-06-repertoire-trainer-core.md`), merged in PR #120 on 2026-12-06; 12b, the page (`docs/dev/2026-12-06-repertoire-trainer-page.md`), merged in PR #121 on 2026-12-06.
- Acceptance: a wrong move shows the prepared move; the chosen progression state and session statistics are correct across restarts.

### Stage 13 — Backup and hardening

**Branch:** `feature/product-hardening` · **Needs:** Stages 5 to 12.

- Simple timestamped local backup and guarded restore with a safety backup first.
- The hardening checklist below.

## Stage 0 — Repository and planning

**Branch:** `feature/project-planning`
**Status:** Ready for owner review after the checks in this document pass.

Deliver only:

- Documentation indexes.
- The decision-complete product specification and decision log.
- Architecture decisions and boundary-test obligations.
- Explicit non-goals and acceptance checks.
- This ordered development backlog.
- Fifteen standalone Google Stitch view prompts and instructions for returning selected designs.
- A versioned root `AGENTS.md` contract plus a local-only, Git-excluded harness implementation.

Do not create an application scaffold, dependencies, lockfile, database, runtime data, or feature code.

Acceptance:

- The repository is `/Users/manuelalmeida/dev/chess-tweek` on `feature/project-planning`.
- Git sees only the intended repository baseline files; root `AGENTS.md` is versioned while machine-local harness implementation and raw design exports remain excluded.
- Every documentation area has a `00-README.md` index.
- The prompt file contains all 15 planned desktop views with visible controls, interactions, and states.
- `docs/app-material/DESIGN.md` records the approved canonical direction and implementation contract.
- The local secret scan and Git publish guard are active and have been observed blocking test inputs.
- Work stops until the owner reviews the repository baseline and approved design direction.

## Stage 1 — Design and application foundation

**Branch:** `feature/app-foundation`
**Needs:** Stage 0 and the approved canonical design direction in `docs/app-material/DESIGN.md`.

Deliver:

- Encode `docs/app-material/DESIGN.md` as the application's only visual system and verify it against the approved reference screens.
- Scaffold Java 25, Spring Boot 4.1, the Maven Wrapper, React 19, strict TypeScript, Vite 8, Node 24 LTS, and pnpm.
- Serve the built React interface and local API from one Spring Boot process bound to `127.0.0.1`.
- Use CSS Modules and design tokens without a component framework.
- Complete the reusable project harness and committed security/quality baseline.
- Configure Java and TypeScript linting/formatting, JUnit, Spring Boot Test, MockMvc, Vitest, Playwright, ArchUnit, dependency audit, secret scanning, CodeQL, CI, and `scripts/verify.mjs`.
- Create the shared desktop shell and empty Dashboard, Games, Reports, Puzzles, and Admin routes.
- Create SQLite JDBC/Flyway migration infrastructure and the ignored `var/` runtime directory.

Acceptance:

- The shell matches the approved designs.
- Every empty route renders correctly and has an intentional state.
- Architecture tests enforce the approved module boundaries.
- `node scripts/verify.mjs` succeeds from a clean locked install.
- Git contains no secrets, runtime data, or machine-local harness implementation files.

## Stage 2 — Lichess connection

**Branch:** `feature/lichess-connection`
**Needs:** Stage 1.

Deliver:

- OAuth2 Authorization Code with PKCE using `S256`.
- Only identity and read-only puzzle permissions.
- A sealed Secure, HttpOnly, SameSite cookie for the token; never SQLite or backups.
- A server bound to `127.0.0.1`.
- Connected account, ratings by speed, connection failures, reconnect, and logout.

Acceptance:

- New and returning authorization work.
- Invalid state, cancellation, expired authorization code, revoked token, and upstream unavailability are handled safely.
- Tokens never appear in client JavaScript, logs, SQLite, Git, or backups.
- Logged-out requests cannot access account-owned data.

## Stage 3 — Get Lichess Games and catalog

**Branch:** `feature/lichess-game-catalog`
**Needs:** Stage 2.

Deliver:

- Manual Get Lichess Games for 1–50 finished games with an optional before-date.
- Moves, clocks, result, ratings, opponent, owner color, speed, opening ECO/name, variant, and available phase divisions.
- Idempotent storage keyed by Lichess game ID.
- The approved library and filters for result, color, opening, opponent type, speed, date, variant, and analysis status.
- Single-game and filtered-group selection for eligible actions.
- Cataloged but analysis-ineligible non-standard variants.
- Current ratings, rating history built from stored rated games, and bot-opponent record on Dashboard.

Acceptance:

- Re-fetching creates no duplicate and older batches can be retrieved.
- Retrieval summaries distinguish new, updated, unchanged, and rejected games exactly.
- Lichess 401, 429, malformed NDJSON, oversized payload, invalid game, and network failures are visible and recoverable.
- Retrieval never starts analysis.
- The catalog survives an application restart.

## Stage 4 — Single-game Stockfish analysis

**Branch:** `feature/single-game-analysis`
**Needs:** Stage 3.

Deliver:

- Detect the official Homebrew Apple Silicon Stockfish binary.
- Benchmark the owner's M4 and persist a reproducible fixed-node profile.
- Analyze My Moves, Opponent Moves, or Both for one game.
- Default to two threads, 256 MB hash, `MultiPV=3`, WDL output, and two passes.
- Store owner and opponent findings separately and immutably.
- Build game review with board, move list, phases/opening, statistics, every error position, principal variations, and deterministic follow-ups.

Acceptance:

- One-side analysis targets about 1–2 minutes and both sides about 2–4 minutes on the measured profile.
- Missing or crashed Stockfish yields a recoverable state.
- Stored analysis evidence is never mutated. Since Stage 8 a completed perspective is not analyzed again.
- Owner and opponent findings are never combined.

## Maybe later — Persistent bulk analysis queue

**Branch:** `feature/analysis-queue`
**Needs:** Stage 4.

Deliver:

- Select 2–20 games; bulk always analyzes My Moves only.
- Process one game at a time.
- Persist queued, running, paused, completed, failed, and canceled states.
- Pause, Resume, Cancel Current, Cancel Remaining, and Retry Failed.
- Reconcile interrupted work safely after restart.
- Thermal-aware pausing: read macOS thermal pressure without administrator rights. Pause between searches with a visible "Paused: Mac is hot" reason while macOS limits the CPU, and resume on its own when it clears.
- Low-heat mode: an owner-selectable 1-thread analysis mode with its own benchmarked profile, recorded on every analysis version that uses it.

Acceptance:

- Completed queue work survives restart.
- Bulk requests reject opponent and both-side modes.
- Cancel stops Stockfish cleanly without removing completed results.
- Ten-game and twenty-game batches are exercised through the real interface.
- Storage-cap checks run before work and during persistence.
- A simulated thermal limit pauses the queue after the current search and resumes it when cleared, without losing or duplicating work.
- Low-heat mode runs with 1 thread, uses its own profile, and is recorded on the analysis version.

## Maybe later — Overall Games Analysis core

**Branch:** `feature/overall-games-analysis`
**Needs:** Stage 5.

Deliver:

- Build a report from exactly 10 distinct games with completed owner analysis.
- Filter candidates by result, color, opening, opponent type, speed, and date.
- Save an immutable report tied to exact analysis versions.
- Include every owner inaccuracy, mistake, and blunder; normalized phase, opening, and supported-theme rates; rating and bot context; and every exact error position.
- Allow one game in multiple reports and exclude opponent analysis.
- Enforce restrictive game/report references.

Acceptance:

- Any selection other than 10 eligible games is rejected.
- A saved report never changes.
- Reports reopen after restart.
- Deleting a referenced game is blocked with every blocking report returned.
- All report queries are account-scoped.

## Maybe later — Report-owned Mistake/Blunder Puzzle package (replaced by the Stage 8 My Mistakes deck)

**Branch:** `feature/report-mistake-puzzles`
**Needs:** Stage 7.

Deliver:

- One report-owned exercise for every owner mistake and blunder.
- Start immediately before the error and play five plies: owner, opponent, owner, opponent, owner.
- Precompute up to three lines.
- Accept alternatives within three expected-score percentage points of the best move.
- Track attempts, hints, solved/failed state, and local difficulty.

Acceptance:

- Every eligible report error creates one reproducible exercise.
- Close alternatives are accepted and inferior moves rejected.
- Hint 1 identifies the piece and Hint 2 identifies the destination.
- Deleting the report deletes this package and its attempts.

## Maybe later — Related Lichess Puzzle package

**Branch:** `feature/report-lichess-puzzles`
**Needs:** Stage 7; follow Stage 8 to reuse the proven player.

Deliver:

- A second, separately owned package record for every report.
- Theme scoring of three points per blunder and two per mistake.
- Up to four safely mapped themes and at most 20 proportionally allocated puzzles.
- Deduplication against every locally stored Lichess puzzle ID.
- Fewer puzzles when related unique material is unavailable, never unrelated filler.
- Isolated retrieval failure with Retry.

Acceptance:

- The two report package types remain distinct.
- Only owner-report evidence affects selection and the package never exceeds 20.
- Retrieval failure does not roll back or hide the report.
- Results remain local and are never submitted to Lichess.
- Report deletion cascades the package and attempts.

## Maybe later — Normal Daily and Mixed puzzles

**Branch:** `feature/normal-puzzles`
**Needs:** Stage 2 and the puzzle infrastructure proven through Stage 9.

Deliver:

- Independent Lichess Daily and Mixed flows.
- Local attempts and histories separate from report packages.
- Easy, Medium, Hard, and Failed classifications defined in the product specification.
- The same two-level hints as report puzzles.

Acceptance:

- Solutions remain server-side until authorized validation or hint disclosure.
- Normal and report-owned histories stay separate.
- No puzzle-write permission or endpoint is used.

## Maybe later — Admin dependencies and deletion

**Branch:** `feature/admin-data-management`
**Needs:** Stages 6–9.

Deliver:

- The approved side-by-side game/report dependency view.
- Every report blocking a selected game deletion.
- Guarded choices to delete a report while retaining source games or atomically delete the report-owned data and selected games.
- Management for analysis versions, failed jobs, reports, and puzzle histories.

Acceptance:

- Restrictive references cannot be bypassed.
- Every destructive action names its exact targets and retained records.
- Any partial failure rolls back the transaction.
- Unrelated data remains untouched.

## Maybe later — Storage and database maintenance

**Branch:** `feature/database-maintenance`
**Needs:** Stage 10.

Deliver:

- A configurable default 5 GB database-plus-journal cap.
- Warnings at 80% and 90%.
- Stop new persistence at 100% or before free disk falls below 10 GB.
- Timestamped backup, guarded restore, mandatory pre-restore safety backup, integrity checks, and SQLite compaction.

Acceptance:

- Cap and disk-reserve behavior are tested with disposable storage.
- Nothing is silently deleted.
- Restore always creates a safety backup first.
- A failed restore leaves the original database usable.
- Compaction demonstrably reclaims deleted space.

## Maybe later — Additional thinking-course content

The practice-view part of `10-thinking-habit-trainer-ideas.md` was selected on 2026-11-29 as Stage 10B above. Its proposed placement only inside the Grandmaster Thinking Method is superseded by a separate Thinking Practice view under Training. The existing course already includes "What's wrong with my opponent's move?"; its wording alone is not a missing feature.

Still to consider separately:

- Grandmaster Thinking Method content for three weaknesses: overlooking threats (partly covered by Module 1), misjudging positions (not covered), and finding plans (the Planned "Plans and Pawn Structures" module).
- Broader authored material on evaluation and planning beyond the small ordinary-position set needed for Thinking Practice.

These course expansions are not prerequisites for the selected practice feature and are not scheduled.

## Maybe later — Game Review explanation extras

**Needs:** Stage 8B. Source: `09-game-review-explanation-research.md` (owner decision, 2026-11-23: keep Stage 8B simple and consider these later).

Consider:

- Marking each coach-card statement as proven, observed, or unknown with its evidence, and offering Aagaard's three questions when nothing explains a loss.
- An optional one-tap cause per mistake (threat not seen, move not considered, calculation, judgement, time pressure, opening knowledge) and an optional "find the better move first" step. This would partly reverse the 2026-11-15 decision to drop the thinking note.
- Time-pressure detection from stored clocks, after confirming clocks are stored for chess.com games.
- Further motifs: overloading, interference, clearance, attraction, and x-ray.
- A "left theory" check against games at the owner's rating, and automatic explorer calls from Game Review rather than on request.

No LLM or generated commentary is planned; any later proposal would be a new dependency decision.

## Hardening checklist (used by Stage 13)

**Branch:** `feature/product-hardening`
**Needs:** Every prior stage.

Deliver:

- Security review of every endpoint and imported payload.
- Complete loading, empty, disabled, retry, and error behavior.
- Accessibility and keyboard navigation.
- Desktop visual comparison against every approved Stitch design.
- Cold-start and measured performance checks.
- Operating documentation and a complete real Lichess/native Stockfish drive.

Acceptance:

- `node scripts/verify.mjs`, CodeQL, dependency audit, secret scan, and workflow hardening are green.
- No external or paid AI call exists.
- No online play or external live-game assistance exists. Local Stockfish play follows the explicitly approved opening playthrough and Thinking Practice training contracts.
- Every promised view and Admin control is manually exercised.

## Current stopping point

### Delivered

- Stages 0 through 3 are complete, including the owner's live catalog check.
- Stage 4 was delivered in independently reviewed parts through PR #32 on 2026-11-15: Stockfish detection and health, benchmark profile, analysis rules, single-game analysis, game review, and tactic labels with coach cards. The owner dropped the "what I was thinking" note. The 2026-11-16 live check confirmed the Part 6 labels and findings on stored My Moves analyses of games `ye7Uy9js` and `nMp7giWQ`; opponent-side coach wording still has only automated coverage because no stored opponent analysis was available.
- Stage 5 is complete: the two-site catalog foundation (PR #35), chess.com retrieval (PR #36), and the chess.com interface (PR #37) merged on 2026-11-16.
- Stage 6 and its board follow-ups are complete: the guided method (PR #38), layout repair (PR #39), immediate movement, annotations, and the version 2 Lichess exercise ladder (PR #40), focused practice (PR #41), replay repair (PR #43), wheel-history exploration (PR #44), and legal exploration with empty-square planning arrows (PR #45). PR #45 merged on 2026-11-18.
- Stage 7 Part 1 is complete in PR #42. The shared Puzzle Library owns stable puzzle records, taxonomy, opening tags, provenance, bounded importing, and the 12 guided-method exercise references. The owner-approved design is recorded in `06-puzzle-library-taxonomy-and-sizing.md` and ADR-009.
- The owner completed the merged-app smoke test on 2026-11-19: all 12 guided exercises loaded, one exercise was completed, and its saved progress remained after the application restarted.
- Stage 7 Part 2 is complete in PR #49, merged on 2026-11-19: the complete Lichess Puzzle snapshot, manual Admin lifecycle, and indexed controlled-access queries. It was measured against the official 2026-11-01 snapshot on the target Mac (`docs/dev/2026-11-19-full-puzzle-corpus.md`).
- The owner ran the first full import from Admin into the real `var/chess-tweek.db` on 2026-11-20: the 2026-11-01 snapshot (SHA-256 `7b0d235f…ebf94253`) verified with 6,193,530 records read, 6,193,518 new, 3 updated, 9 unchanged (the existing guided-method Puzzles), 0 rejected, 0 conflicts, and 0 removed. The database is 2.8 GB and the downloaded source was deleted.
- Stage 7 Part 3a, the backend performance core, is complete in PR #52, merged on 2026-11-20, with the owner's confirmed mating-move and Solve Time decisions (`docs/dev/2026-11-20-puzzle-performance-core.md`).
- Stage 7 Part 3b is complete: the Puzzle dashboard with Random and By Category (PR #53), and its follow-up (PR #54), both merged on 2026-11-20. The follow-up adds the Lichess-style Puzzles sub-menu, dashboard cards, Themes and Openings pages with stored counts, direct puzzle opening, an open board after completion, and the board reset-timing fix (`docs/dev/2026-11-20-puzzle-dashboard.md`). The owner's live check of the merged app on 2026-11-20 found it working.
- Stage 7 Part 3c is complete in PR #56, merged on 2026-11-21. It adds the normal-Puzzle Repetition dashboard, shuffled Practice Sessions that start the next round automatically when one ends (owner request, 2026-11-21), the Mastered view with practice that never changes Mastered status, and migration V13 (`docs/dev/2026-11-21-puzzle-repetition.md`). Before merging, the owner played Practice Sessions in the running app. That play came before the automatic next round was added, and the Mastered view has not been checked live because no puzzle is Mastered yet.
- Stage 7 Part 3d is complete in PR #58, merged on 2026-11-22, so Stage 7 is complete. Each guided-method exercise is now its Lichess puzzle's full line, played as a `method` attempt through the shared engine: Wrong Moves, the written hints, Show solution, and Solve Time update the same Training List state, while lesson and exercise progress stay separate (owner decision, 2026-11-22; `docs/dev/2026-11-22-method-puzzle-performance.md`). The cleanup in PR #59, merged on 2026-11-22, shares the attempt response shapes and error codes between the Puzzle and guided-course controllers, with a test that keeps the interface's error codes aligned with the server. The owner decided that the server need not enforce the order of the two written hints, because either one places the puzzle in Hard to Solve.

- Stage 8 Part 8a is complete in PR #63, merged on 2026-11-23. Each owner inaccuracy, mistake, and blunder of a newly completed My Moves analysis becomes an Own Puzzle (migration V14), and a side with a stored analysis is never analyzed again (`docs/dev/2026-11-23-own-puzzle-creation.md`). The owner's live check on 2026-11-23 found 6 Own Puzzles created from one analyzed game: 2 inaccuracies, 1 mistake, and 3 blunders. The same PR aligned the planning documents with no reanalysis and removed the finished guided-course sourcing and dataset sizing research.
- Stage 8 Part 8b is complete in PR #64, merged on 2026-11-23: Own Puzzle attempts, Training Lists, New, Discard, and Restore, repetition and Mastered practice, the summaries, and the `/api/training/own-puzzles` endpoints (migration V15, `docs/dev/2026-11-23-own-puzzle-training.md`).
- Stage 8 Part 8c is complete in PR #66, merged on 2026-11-23, so Stage 8 is complete. It adds the Own Puzzles dashboard, New Own Puzzles with a site filter and a newest or random solving order (owner decision, 2026-11-23), Discard and Restore, the Training List pages, Own Repetition, and Mastered practice by group. The player is shared with normal Puzzles, and the source-game link opens the Game Review at the puzzle's move (`docs/dev/2026-11-23-own-puzzles-interface.md`). The owner's live check of the merged app on 2026-11-23 found it working: the Own Puzzles from the 8a check appeared as New, a site-filtered Random solve, Discard and Restore, and the source-game link to the move all worked. This also closes the 8b check.
- The thinking-habit trainer ideas were recorded for later in PR #65, merged on 2026-11-23 (`10-thinking-habit-trainer-ideas.md`).
- Stage 8B Part 1 is complete in PR #68, merged on 2026-11-24. It adds discovered checks and attacks, pins, skewers, removing the defender, trapped pieces, deflection, and in-between moves, each proven by a material gain in the stored line, with a near-miss test for each. Coach cards and training suggestions cover the new labels. By owner decision on 2026-11-23, existing Own Puzzles get their tactic labels recomputed from their stored analysis (`docs/dev/2026-11-23-more-named-tactics.md`). By owner decision on 2026-11-24, that refresh runs only once after each tactic-rules change, not on every start (migration V16, `docs/dev/2026-11-24-refresh-on-rules-change.md`). A read-only run over the owner's 11 stored findings added no label and changed none.
- Stage 8B Part 2 is complete in PR #71, merged on 2026-11-24, so Stage 8B is complete. When no tactic explains an inaccuracy, mistake, or blunder, the coach card's Why? names the measured features that differ between the ends of the engine's line and the played line at the same quiet depth, as observations, or says plainly that none changed. It also names an only move when the next engine line scores at least 20 points less (owner decisions, 2026-11-24; `docs/dev/2026-11-24-positional-observations.md`). A read-only run over the owner's 11 stored findings gave observations for one, "nothing measured changed" for two, no comparison for three (two with two-move stored lines, one that never settles), and two only moves. The owner's live check of the merged app on 2026-11-24 found it working.
- Stage 9 is complete. Part 1, pattern ladders by rating package, merged in PR #75 on 2026-11-26, and the owner tried it live the same day (`docs/dev/2026-11-26-pattern-ladders.md`). Part 2, the fast ladder and jumping inside a package (owner request after that live check), merged in PR #76 on 2026-11-26 (`docs/dev/2026-11-26-fast-ladder-and-jump.md`).
- Stage 10 Parts 1 and 2 are complete: the explorer backend (PR #79) and the Openings page with starter notes (PR #80), both merged on 2026-11-27, and the owner's live check of Part 2 on 2026-11-29 found it working (`docs/dev/2026-11-26-opening-explorer-backend.md`, `docs/dev/2026-11-27-openings-explorer-page.md`). By owner decision on 2026-11-27, Openings is a seventh navigation item, notes are saved per position, and the Lichess database starts with Rapid 1600–1999. Since Part 4a, by the same day's "Strong players only" decision, it starts with Rapid and the 2500-and-above group.
- Stage 10 Part 3 is complete in PR #81, merged on 2026-11-29: the opening context in Game Review (`docs/dev/2026-11-27-game-review-opening-context.md`). The review names the opening at each move from the bundled CC0 Lichess opening table, offline. "Find where theory ended" asks Lichess Masters, only on request, for at most the first 15 moves of each side, names the first move by either side that left theory, judges it and the owner's reply with the stored Stockfish analysis, and shows them on the board. The owner's live check on 2026-11-29 found it working; "Show your reply" was then changed to show the reply played with its arrow, and "Show Stockfish's reply" was added.

- Stage 10 Part 4, "Study this variation", is complete. All of its PRs merged on 2026-11-30 or 2026-12-01:
  - Part 4a, PR #83: the page, opened from Game Review's "Find where theory ended" and from the explorer, with the main line of most played Masters moves, Stockfish's best line after theory, 10 Masters games to step through (downloaded once and saved), and the owner's notes (`docs/dev/2026-11-30-study-this-variation.md`).
  - PR #84: the main line follows theory to its real end, stopping on a repeated position (owner decision, 2026-11-30).
  - Part 4b, PR #85: the nine approved Lichess starter studies and any study added by link, attached to the positions their main lines cover, and the Wikibooks page, fetched on request (`docs/dev/2026-11-30-opening-studies-and-wikibooks.md`).
  - Part 4c, PR #86: the Opening and Middlegame puzzle packages, rated 1800–2199, hardest first (`docs/dev/2026-11-30-variation-puzzle-packages.md`).
  - PR #87: each package holds at most its 1,000 hardest Puzzles (owner decision, 2026-11-30).
  - PR #88: study downloads are paced, wait out a Lichess pause, and can be stopped (owner report, 2026-12-01).
  - The owner's live check on 2026-12-01: "Add all" stopped at the seventh study on a Lichess rate limit; after PR #88 it downloaded the remaining three. Stepping through a Masters game worked. The owner then finished the live check of the rest of the page the same day.
  - Owner decisions on 2026-12-01 after that check: the puzzle packages no longer fall back to the whole opening family, so a variation Lichess does not tag shows no puzzles (`feature/variation-puzzles-exact-only`); study side lines stay out for now and are listed for later consideration below.

- Stage 10 Part 5, the interactive playthrough with Stockfish, is complete, so Stage 10 is complete (owner decisions, 2026-11-27 and 2026-12-01, recorded under Stage 10). All of its PRs merged on 2026-12-01:
  - Part 5a, PR #91: judging a move and the other side's reply (`docs/dev/2026-12-01-playthrough-move-judge.md`).
  - Part 5b, PR #93: the board, the evaluation bar, and branches, with the review fixes (`docs/dev/2026-12-01-playthrough-board.md`). PR #92 had merged it into the 5a branch only, so #93 brought it to `main`.
  - Part 5c, PR #94: the Game Review coach card for each labelled move (`docs/dev/2026-12-01-playthrough-why.md`).
  - Part 5d, PR #96: saving a playthrough to Games and opening it again (migration V26, `docs/dev/2026-12-01-saved-playthroughs.md`).
  - The owner played a playthrough in the running app on 2026-12-01 and found it working, then saved one to Games and opened it again the same day.

- Stage 10B, Thinking Practice, is complete (owner decision, 2026-11-29, to follow Stage 10; `12-thinking-practice.md`):
  - Guided Reasoning: Part 1a, the content and service, PR #99, and Part 1b, the page and the Training sub-menu, PR #100, both merged on 2026-12-02 (`docs/dev/2026-12-02-guided-reasoning-core.md`, `docs/dev/2026-12-02-guided-reasoning-page.md`).
  - Puzzle Loop: Part 2a, the sources, sessions, and API, PR #102, and Part 2b, the page with the review fixes, PR #103, both merged on 2026-12-03 (`docs/dev/2026-12-03-puzzle-loop-core.md`, `docs/dev/2026-12-03-puzzle-loop-page.md`).
  - Guided Game: Part 3a, the engine play, games, and API, PR #105, and Part 3b, the page, PR #106, both merged on 2026-12-03 (`docs/dev/2026-12-03-guided-game-core.md`, `docs/dev/2026-12-03-guided-game-page.md`). After trying it on 2026-12-04, the owner asked for the Part 3c rework, merged in PR #107 on 2026-12-05: start from one of the owner's last 10 analyzed or favorite games, favorite games (migrations V31 and V32), only errors reviewed with the coach card, the checklist in place of written answers, board stepping, and the review board opening on Stockfish's reply (`docs/dev/2026-12-04-guided-game-rework.md`). The owner's earlier question about a c4 judged a blunder with the bishop shown on c6 is answered there: the verdict was right (8.c4 allowed ...Bb4, pinning and winning the queen on d2), and the board had shown the end of Stockfish's line.
- Owner-requested Games and layout work, 2026-12-05, outside the stage plan, all merged on 2026-12-05:
  - PR #108: Games cards led by the opening with the move count, and the reworked filter (`docs/dev/2026-12-05-games-cards-and-filters.md`).
  - PR #109: Get Chess.com Games can fetch every game since the newest stored one (`docs/dev/2026-12-05-chesscom-new-games.md`).
  - PR #110: navigation moved from the side bar into a header with drop-down sub-menus, a three-band Games filter style, and older games loading by scrolling (`docs/dev/2026-12-05-header-navigation-and-filter-style.md`).
  - PR #111: dashboards (`docs/dev/2026-12-05-dashboards.md`). The owner asked for a dashboard for each area, with no introduction text at the top of any page, only its name, and the same compact, centred, equal-size cards everywhere (the rules are in `docs/app-material/DESIGN.md`, "Thinking Practice" and "Games view"). The shared `DashboardCards` component renders them. Thinking Practice became the **Training Dashboard** (sub-menu: Training Dashboard, Guided Game, Guided Reasoning, Puzzle Loop, Grandmaster Thinking Method). Games became the **Games Dashboard** with six cards: All Games, Lichess Games, Chess.com Games, Analyzed Games, Favorite Games (`favorite=true` on `GET /api/games`), and Saved Playthroughs, each a page of its own. Getting games moved to Admin only. The owner disliked the PR #110 filter style, so the earlier Filter button, Analyzed only, and fields without Variant are back.
  - PR #113: the **Puzzles Dashboard** with the shared `DashboardCards`: six cards (Random, Themes, Openings, Pattern ladders, Repetition, Own Puzzles), each with a status line in words, a centred "Puzzles Dashboard" title, and "Puzzles Dashboard" in the sub-menu (`docs/dev/2026-12-05-puzzles-dashboard.md`). The Own Puzzles card lost its New Own Puzzles shortcut, because every dashboard card has one action.
  - PR #115: the **Openings Dashboard** with three cards, Explorer, My Openings, and Studies (owner decision, 2026-12-05: My Openings holds the positions with notes), each a page of its own with an Openings sub-menu (`docs/dev/2026-12-05-openings-dashboard.md`). It was first opened as #114, stacked on the Puzzles branch; #114 merged into that branch after #113 had merged, so #115 brought the same commit to `main`.
  - PR #116: the main **Dashboard** with one card per destination except Admin (Training, Games, Reports, Puzzles, Openings) beside a tall summary card: one Ratings box with only the Rapid rating of each site, then stored numbers (puzzles in the library, games stored and analyzed, Own Puzzles) (owner requests, 2026-12-05; `docs/dev/2026-12-05-main-dashboard.md`). The four Lichess rating cards, the Chess.com rating panel, and the course shortcut are gone; the course stays in the Training sub-menu.
  - PR #117: the Dashboard's five cards as a row of three and a centred row of two beside the summary card (owner request, 2026-12-05).
- Stage 11, the repertoire builder, is complete in PR #118, merged on 2026-12-06 (`docs/dev/2026-12-05-repertoire-builder.md`). By owner decision on 2026-12-06 it was cut down to a viewer before merging: no hand-made moves and no PGN import, because the Stage 12 trainer fills each repertoire with Stockfish's best moves. The same PR carries the 2026-12-06 review fixes (replies into one position are one gap, replies the explorer leaves out are reported, a stopped check reads "At most n%", move numbers follow the path) and the PGN reading shared with the study reader. The owner's live check of the viewer is still open.
- Stage 12, the repertoire trainer, is complete: Part 12a, the backend, PR #120, and Part 12b, the page, PR #121, both merged on 2026-12-06. The owner's live check is still open.
- PR #122, merged on 2026-12-07: writes work through the frontend development server (`docs/dev/2026-12-07-dev-server-writes.md`).
- Owner request, 2026-12-09, outside the stage plan: Guided Reasoning replaced by the owner's Hard to Solve Own Puzzles, with every question to ask before a move beside the board and the board open after the solution, merged in PR #123 on 2026-12-09 (`docs/dev/2026-12-09-guided-reasoning-hard-puzzles.md`).
- Guided Game Part 3d, the most played replies on one screen, merged in PR #124 on 2026-12-09 (`docs/dev/2026-12-09-guided-game-common-replies.md`).
- Openings Puzzles Part 1, the London System and Caro-Kann variation index, progress, and API (migrations V39 and V40), merged in PR #127 on 2026-12-10 (`docs/dev/2026-12-10-openings-puzzles-index.md`).

### Not yet delivered

- The owner's review and merge of `feature/guided-game-quiet-panel` (Guided Game Part 3e), the live checks below, then Stage 13.
- Owner request, 2026-12-11: automatic analysis of the owner's moves in every Chess.com game, merged in PR #136 on 2026-12-11 (`docs/dev/2026-12-11-automatic-analysis.md`). Owner check: open Admin and confirm the Automatic analysis section is Off with the analyzed count; Turn On and confirm it starts the newest unanalyzed Chess.com game, shows its progress, and rests a minute between games; open Guided Game and play a move while it runs, and confirm the move is judged after a short wait and Admin then says it is waiting while you use the engine; Turn Off; restart the app and confirm it is Off.
- Owner request, 2026-12-11: a knight favicon in the design's primary and canvas colors, on `feature/favicon` for the owner's review (`docs/app-material/DESIGN.md`, "Canonical decisions"). Owner check: open the app and confirm the browser tab shows the knight.
- Owner request, 2026-12-11: a 30-second fast-solve limit for every Puzzle, replacing 6 seconds plus 5 per further owner move, on `feature/flat-solve-limit` for the owner's review (`07-performance-training-lists.md`). Attempts already started keep the limit they started with. Owner check: start any library or own Puzzle and confirm the panel shows a 30 s limit; solve one cleanly in under 30 seconds and confirm it counts as fast.
- Openings Puzzles, replacing Puzzle Loop (`14-openings-puzzles.md`): Part 2, the pages, is on `feature/openings-puzzles-pages` for the owner's review (`docs/dev/2026-12-10-openings-puzzles-pages.md`). Part 2 also removes Puzzle Loop's frontend page, which the redirect made unreachable; Part 3 retires its backend.

- Thinking Guide, replacing the Grandmaster Thinking Method (`15-thinking-guide.md`, owner request and decisions, 2026-12-10): four cards (Opening Readiness, Active Middlegame Play, Calculation with Attack and Defense and Plans, Conversion and Endgame), each playing on against Stockfish's best moves with the Guided Reasoning questions beside the board. The plan is on `feature/thinking-guide-plan`; Part 1, the page and Opening Readiness, is on `feature/thinking-guide-opening`, built on the plan branch, for the owner's review (`docs/dev/2026-12-10-thinking-guide-opening-readiness.md`). Owner check for Part 1: open Training → Thinking Guide and confirm the four cards and no routine, shortcut, or lessons; open Opening Readiness, choose White, and confirm the guidance on the left, the questions on the right, and that Stockfish answers each move with its best move; play a weak move and confirm the verdict, the arrow, and Take back and play it; castle and confirm the line ends; step back and try another move; play 10 moves without castling and confirm the line ends; then start a new game as Black and confirm Stockfish moves first. Part 2, keeping lines with Active Middlegame Play and Calculation, Attack and Defense, and Plans (migration V41), is on `feature/thinking-guide-keep-lines`, built on Part 1 (`docs/dev/2026-12-10-thinking-guide-keep-lines.md`). Owner check for Part 2: castle in Opening Readiness and press "Keep for Active Middlegame Play"; open Active Middlegame Play and confirm the line is listed, continue it, and confirm Stockfish moves first and the line ends after 5 of your moves; keep it and continue it in the third card for 10 moves; remove a line after confirming; and confirm the status lines on the Thinking Guide page and the Training Dashboard count the kept lines. Part 3, Conversion and Endgame played out (no migration), is on `feature/thinking-guide-endgame`, built on Part 2 (`docs/dev/2026-12-10-thinking-guide-endgame.md`). Owner check for Part 3: keep a line from the third card, open Conversion and Endgame, continue it, and play on; confirm there is no Keep button, and that checkmate names the winner; if a game reaches one, confirm the draw by repetition, the 50-move rule, or too little material ends it with its sentence. Part 4, retiring the old course backend (migration V42 drops the course progress tables), is on `feature/thinking-guide-course-cleanup`, built on Part 3 (`docs/dev/2026-12-10-thinking-guide-course-cleanup.md`); it changes nothing on screen. PRs #130–#133 hold the plan and Parts 1–3; merge them in order.
- Platform upgrade Part 1.1 (`16-platform-upgrade-plan.md`), continuous integration on macOS and Windows (`docs/dev/2026-12-13-continuous-integration.md`). Merged in PR #141 on 2026-12-13; branch protection on `main` requires the macOS check.
- Platform upgrade Part 1.2, the measurement baseline, merged in PR #142 on 2026-12-13 (`docs/dev/2026-12-13-measurement-baseline.md`). It changes no code. Start takes about 2 s, the bundle is 702 KB and served uncompressed, every endpoint measured answers in 34 ms or less unless it waits on Lichess, and the Lichess session check adds about 160 ms after each idle minute.
- Platform upgrade: the Windows CI job runs the gate's frontend steps and must pass, and both checks are required on `main`, merged in PR #143 on 2026-12-13.
- Platform upgrade Part 1.3, step 1, TypeScript 6.0.3 and ESLint, merged in PR #144 on 2026-12-13 (`docs/dev/2026-12-13-eslint.md`). 341 of 367 findings fixed; the 26 left are data-loading effects that step 2 (TanStack Query) replaces, when ESLint joins the gate. The owner checked on 2026-12-13 that the analysis elapsed time counts up each second, that the Guided Game opponent still replies in Auto, and that an unsaved Guided Game is discarded on leaving.
- Platform upgrade Part 1.3, step 2, TanStack Query, with ESLint joining the gate at zero findings, merged in PR #145 on 2026-12-14 (`docs/dev/2026-12-14-tanstack-query.md`). The owner checked on 2026-12-14 that the Admin panels load, that a saved Chess.com username reaches the Get games panel at once, that a game review switches between My Moves and Opponent Moves, that the Explorer steps through a line and switches between Masters, Lichess, and My Games, that a note saves, and that logging out and back in works.
- Platform upgrade Part 1.3, step 3, each page's code loaded when it opens, merged in PR #146 on 2026-12-14 (`docs/dev/2026-12-14-code-splitting.md`). First load 375,015 bytes raw (was 751,461), 114,133 compressed (was 211,560). React Router is deferred to Part 5.2 (owner decision, 2026-12-14). Owner check: open the app on the Dashboard, then open each menu destination once and confirm it appears after at most a brief "Opening the page…".
- Platform upgrade Part 1.3, step 4, browser tests with Playwright Test in the gate and both CI jobs, on `feature/playwright` for the owner's review (`docs/dev/2026-12-14-playwright.md`). With it, Part 1.3 is complete. Owner check: run `node scripts/verify.mjs` once and confirm it downloads Chromium the first time and the browser tests pass.
- Stage 9B, pattern families (`17-pattern-families.md`): the plan merged in PR #149 on 2026-12-14. Part 1, the Fork families backend (migration V43, the API, and the fingerprints filled inside each import and once at startup), merged in PR #153 on 2026-12-14 (`docs/dev/2026-12-14-fork-families-backend.md`). Part 2, one family per forking piece and the Fork families pages under Training, is on `feature/fork-families-page` for the owner's review (`docs/dev/2026-12-14-fork-families-page.md`).

This section is the only record of delivery status. Update it here when a stage or part completes.

**Next immediate action (2026-12-10):**

1. The owner reviews and merges `feature/guided-game-quiet-panel`, tries the new Guided Game, Guided Reasoning, and the repertoire trainer live; then Stage 13.
   - Open choice for the owner: a Game Review's "Back to Games" opens the Games Dashboard, not the list the game was opened from. Changing it means remembering that list.
   - Openings Puzzles Part 2: review and merge `feature/openings-puzzles-pages`, then open Training → Openings Puzzles. Confirm both openings with their variation cards and percentages; open a variation and confirm its starting position (from your side) and both packages; start one, solve a puzzle, and confirm the starting position beside the board and the percentage going up; restart a package; and confirm the old Puzzle Loop address opens Openings Puzzles. Part 3, retiring Puzzle Loop, comes next.
2. Owner checks still open:
   - Stage 12 Repertoire trainer: open Openings → Repertoires → London System and press "Train this repertoire". Play 1.d4 and 2.Bf4 and confirm each is called right with the opponent's reply named; confirm the third move waits a few seconds the first time (Stockfish) and the move is then saved in the repertoire's "All lines". Play a wrong move and confirm the scores, the note, "Play … to go on", the arrow, and that the position comes back a few moves later. End the session and confirm the summary, and the next day that due positions come first.
   - Stage 11 Repertoires (viewer): open Openings → Repertoires and confirm the London System and Caro-Kann Defense repertoires are there. In one, step through its moves and confirm a move played on the board only explores (nothing is added). Press Check coverage and confirm the percentage, the gaps, and that Go to next gap and Go to biggest gap open them; if a check stops early, confirm it reads "At most n% covered so far". Write a note and confirm the Explorer shows it at the same position. Export the PGN and open it in another chess tool. From the Explorer after 1.e4, use "New repertoire from here"
   - Main Dashboard: confirm the Lichess and Chess.com Rapid ratings in the Ratings box match the sites, that the summary's numbers match Admin and Games, and that the five cards' status lines show your real progress and open their destinations.
   - Openings Dashboard: confirm the My Openings and Studies status lines show your real counts, that Explorer, My Openings, and Studies open from the cards and the sub-menu, and that adding or removing a study still works on the Studies page.
   - Puzzles Dashboard: confirm that each card's status line shows real counts (puzzles completed, themes, opening families, patterns, puzzles to repeat and Mastered, new Own Puzzles) and that each card opens its area.
   - Dashboards (PR #111): on the Training Dashboard and the Games Dashboard, confirm that each card's status line shows real progress and counts. Unstar a game on Games → Favorite Games and confirm it leaves the list. Get a few games on Admin → Get games and confirm they appear under All Games and their site's list. Open a saved playthrough from Games → Saved Playthroughs.
   - Stage 10B Guided Game (PR #107): star a game under Games → All Games and confirm it appears under Favorites in Guided Game and under Games → Favorite Games; unstar one in Guided Game. Choose one of the last 10 analyzed games, confirm it opens just before your first mistake, step back and forward, and start from another move. Play on and confirm that every move is judged at once. Take back a move, Save a game with a title, reopen it from the saved list, Stop one, and leave an unsaved game to confirm it is gone. Also start one game from the standard starting position as Black.
   - Stage 10B Puzzle Loop: the first start collects positions from the already analyzed games. Open Training → Puzzle Loop, check the pool sizes in the "What you are practising" panel, answer a few positions (including one with a second move), save an own comparison, open a source link, and use Try again and Next position.
   - Guided Game Part 3d (2026-12-09): open Training → Guided Game and confirm it opens on the board with the box beside it as tall as the board and your games in rows of three underneath; play 1.e4 straight away and confirm the move is judged and the most played reply follows. Turn on Manual and choose a reply from the list. Press Flip board and confirm you now play the other side and the opponent moves. Press Starting position. Then choose one of your analyzed games under the board, confirm it opens just before your first mistake, step back a move, and start with "The most played replies" at rank 1. Open "Most played moves" and confirm the opponent's reply matches the top move of "Before your opponent's …" and the record names it ("most played of n, … games"). Play a weak move and confirm the verdict and "Better was" appear at once while the game goes on, with no coach card. After a common opening such as 1.d4 d5 2.Bf4 Nf6, open "Most played and Stockfish's best" and confirm it lists the moves players chose there (it showed none before the fix to exact positions). Take a move back from its panel and an earlier one from the record. Start another game with "At random between" 2nd and 4th under "Reply settings" and confirm the replies vary within that range. Play deep into a game until "Stockfish: no games at 1400–1999" appears in the record. Save, reopen, and confirm a saved game from before this change opens at your move.
   - Guided Game Part 3e (2026-12-09): play a game from the start and confirm that a move with no error shows no verdict, that an OK move that was not the best reads "… is OK" with the better move, and that an error is the heading with its line and Stockfish's answer. Confirm that in Auto the reply settings and the Lichess list stay folded until "Reply settings" or "Most played moves" is pressed, and that in Manual the list is there on the opponent's turn. Press "Most played and Stockfish's best" and confirm Stockfish's two best moves sit beside the most played moves (a move from a game played before this change shows the first only). Confirm the evaluation bar appears beside the board after your first move and changes with each of your moves, and not after the opponent's reply. Confirm the board sits in the middle with the verdict to its left and the replies to its right, both no taller than the board, and the record under it with Save and Stop on one row.
   - Guided Reasoning (2026-12-09): confirm the Training Dashboard card counts your Own Puzzles in Hard to Solve. Open Training → Guided Reasoning: confirm a Hard to Solve Own Puzzle opens with the questions beside the board, about as tall as the board, make a wrong move and confirm the message sends you back to the questions, solve it and confirm "Solved", then move both sides to play the position on. Press Next puzzle and confirm the next Hard to Solve puzzle opens. Confirm Puzzles → Own Puzzles → Own Repetition shows the same Hard to Solve list.
   - Stage 9 Part 2: on a pattern page, use "Go to puzzle", "Last 20", and "Last 10" on a large package and confirm the player opens at that position; start a fast ladder on a large pattern (for example Fork) and on a rare one (for example Balestra mate), and check the rating steps and the "With …" combination steps.
   - Stage 8B Part 1: restart the app and open a reviewed game. Confirm that the existing labels and coach cards are unchanged, and that the Own Puzzles tactic summary still lists the same groups. New labels will appear on newly analyzed games with these motifs.
   - Part 3c: the automatic next round in the merged app, and the Mastered view once a puzzle reaches Mastered.
   - Part 3d: solve one guided exercise in the merged app and confirm that the completion message names the Training List move and that the puzzle appears on the Repetition dashboard.

**For later consideration (2026-12-09):** the old Guided Reasoning's curated positions, attempts, progress, reference, and self-assessment endpoints (`ThinkingPracticeController`, `ThinkingPracticeService`, the positions in `thinking-practice.json`, and the migration V27 tables) are no longer used by the interface. The catalog's routine is still used by Puzzle Loop and Guided Game. Removing the rest is a backend cleanup for its own branch.

**For later consideration (2026-12-03):** Puzzle Loop answers on an Own Puzzle or library Puzzle whose solution was already shown in Puzzles or Own Puzzles still count as independent. Making them assisted means the loop reading the Puzzle and Own Puzzle attempt history, which crosses the separation between the loop's records and both Training Lists.

**For later consideration (owner, 2026-12-01):** study side lines. Only each Lichess study chapter's main line is attached to positions today; adding the chapters' variations means downloading them and indexing every position in them.
