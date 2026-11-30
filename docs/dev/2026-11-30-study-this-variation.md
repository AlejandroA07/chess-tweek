# Study this variation, part 4a: main line, Masters games, and notes

Stage 10 Part 4 is delivered in three pull requests. This is the first one, 4a. Its scope comes from the owner's 2026-11-27 decisions in `docs/planning/03-delivery-plan.md`, under Stage 10. No dependency was added.

- **4a (this one):** the page, the main line (most played Masters moves, then Stockfish), 10 Masters games to step through, the owner's notes, and the strongest Lichess rating group as the explorer default.
- **4b:** the approved public Lichess studies (`docs/planning/13-opening-study-sources.md`) and the Wikibooks page.
- **4c:** the two puzzle packages of the variation.

## Routes and entry points

- `#/openings/study[/from/{fen}][/line/{uci,...}]` uses the explorer's route grammar (`parseStudyRoute`, `studyHref`).
- The page is opened from two places:
  - "Study this variation" in the explorer's Line panel, at the shown position.
  - The Game Review opening answer, at the position before the move that left theory.
- "Back to the explorer" returns to the same position.

## Main line

- `POST /api/study/variation` takes `{from, moves}`. It is same-origin only.
- The line is replayed on the server (`ExplorerLine`, at most 200 moves). Then `StudyMainLine` walks from its end. At each position it takes the most played Masters move, as long as that move was played in at least 2 Masters games. This is the opposite of the left-theory rule, so the main line ends exactly where theory ends.
- The walk follows theory to its real end (owner decision, 2026-11-30, replacing a first 20-move cap). Two safety stops keep it finite:
  - `repetition`: the main line returns to a position it already reached, as Masters games drawn by repetition do; without this stop it would cycle forever.
  - `ply_limit`: 200 moves, the longest line the explorer holds.
- It also stops when Lichess fails after the first position (`interrupted`): the steps found so far are kept, and Try again continues from the cache. A failure at the first position is returned as a Lichess error.
- Each position is asked once, through the cached Part 1 Masters explorer, one request at a time. A long main line costs one request per move the first time; opening the same variation again is answered from the cache.
- Stockfish is asked only when the walk ended because theory ended (`left_theory`), not after a repetition.
- The answer contains:
  - the variation with SAN and FENs;
  - the deepest named opening;
  - the number of Masters games at the variation's position;
  - the main line with each move's game count;
  - the ending;
  - up to 10 Masters games from the variation's position (the explorer's top games);
  - whether a saved (stale) answer was used.

## Stockfish after theory

- `POST /api/study/engine-line` takes `{fen}`. It is same-origin only. The page asks it only when the main line ended because theory ended.
- The new `gamereview.PositionAnalysis` runs one Stockfish search with the benchmarked profile:
  - its threads, hash, and deep node budget;
  - MultiPV 1;
  - `position fen …`.
- It returns at most 6 moves of the best line, with the score from White's side.
- It shares the single engine lock with game analysis, so it answers `engine_busy` while an analysis runs. Nothing is stored.
- Engine moves are untrusted. Only the legal moves at the start of the line are returned.
- Error codes:
  - `409 engine_profile_missing` and `409 engine_profile_outdated`;
  - `503 engine_busy`, `503 engine_unavailable`, and `503 engine_failed`.

## Masters games

- `POST /api/study/masters-games/{id}` is same-origin only.
- `OpeningExplorer.mastersGame` downloads `GET https://explorer.lichess.org/masters/pgn/{id}` with the owner's token.
  - It shares the explorer's single upstream request and rate-limit wait: a 429 on a game also holds back explorer requests.
  - The body may be at most 64 KB, and must be served as `application/x-chess-pgn` or `text/plain`.
- `MastersPgn` reads the PGN:
  - It keeps bounded headers: names, Elo, titles, result, the year of the date, and the event.
  - It drops comments, variations, and annotation glyphs.
  - Every main-line move must be legal from the standard start. Set-up positions and other variants are rejected. At most 600 plies are kept.
- Migration V22 adds `training_masters_game`. It stores the validated game as JSON, never the raw PGN, with no expiry, because a Masters game never changes. At most 5,000 games are kept, dropping the oldest first.
- The response gives the players, result, year, event, and the first 200 plies with SAN and FENs. It also gives `totalPlies`, so the page can say when a long game is cut.
- Error codes: `404 masters_game_not_found`, plus the explorer codes (`lichess_rate_limited` with `Retry-After`, `lichess_unavailable`, `invalid_lichess_response`, `lichess_explorer_refused`).

## Page

- The page follows `DESIGN.md`, "Study this variation view".
- The board is read-only. Playing moves against Stockfish is Part 5.
- A game opens at the first position that matches the study position, compared by placement, side to move, castling, and en passant. So a game that reached it by another move order opens there too.
- The note panel is the explorer's. Its editing lock also disables the move buttons and the game list.

## Explorer default

- The Lichess filter now starts with Rapid and the 2500-and-above group, the strongest group (owner decision, 2026-11-27: strong players only).
- `DESIGN.md` and the explorer test were updated to match.

## Tests

- Backend:
  - `StudyMainLineTest`: the walk to the end of theory, a main line longer than 20 moves, a repeated position, the safety limit, a later failure keeping its steps, a first failure, a position already out of theory, an illegal upstream move, and stale answers.
  - `StudyControllerTest`: the variation answer without the token, Lichess failures, Stockfish's legal prefix and score, each engine problem, a Masters game with positions, game failures, same-origin POST only, validation before the session, and the session requirement.
  - `StockfishPositionAnalysisServiceTest`: the profile's settings, the deep budget and `position fen`, the White-side score and mate, and a missing or outdated profile, a failed search, and a missing engine.
  - `MastersPgnTest`: headers, the main line without comments or variations, compact move numbers, and rejected input (illegal moves, repeated or malformed headers, set-up positions, variants, bad results, unclosed comments or variations, foreign tokens, games too long).
  - `HttpLichessExplorerClientTest`: the PGN request with the token; not found, rate limit, wrong media type, oversized body, and an invalid id.
  - `OpeningExplorerServiceTest`: a game downloaded once and then served from the saved copy, typed failures that save nothing, and a game's rate limit holding back explorer requests.
  - `MastersGamePersistenceTest`: the bound and the restart.
- Frontend:
  - `OpeningStudy.test.tsx`: routes and the score text; the main line, theory's end, Stockfish, and stepping; a Masters game from the study position and back; engine and game problems with Try again; no Stockfish request after an interrupted line; the rate limit with Try again; a lost session; and a malformed answer.
  - `Openings.test.tsx`: the study link follows the shown position; the new default filter.
  - `GameReview.test.tsx`: the study link in the opening answer.

## Security checklist

- **Authorization:** every endpoint needs a connected session. The data is public Lichess data or engine output; nothing reads another account's data.
- **Request forgery:** all three endpoints are same-origin POSTs, so another site cannot spend the owner's Lichess requests or the engine.
- **Input:** the moves, FEN, and game id are validated before the session check. The game id must be 8 to 12 letters and digits before it is put into the upstream URL.
- **Outbound requests:**
  - Only `explorer.lichess.org`, through the existing client.
  - Redirects are not followed.
  - The client applies timeouts, a body limit, and a media type check.
  - One request runs at a time, and Lichess's rate-limit wait is respected.
  - One walk makes at most 20 requests.
- **Untrusted content:** PGN and engine output are parsed strictly and replayed for legality. Names and events are bounded and rendered as text, never as HTML.
- **Engine:** the FEN sent to Stockfish comes from a parsed, validated position, so it cannot carry extra UCI commands.
- **Secrets:** the token is used only inside `useAccessToken` and never returned or logged. Tests check that it is absent from the responses and from exception messages.
- **Errors:** fixed codes only.
- **Storage:** bounded and validated JSON, accessed with parameterized SQL.
- **Not applicable:** uploads, redirects, webhooks, new dependencies, and CI changes.

## Not checked live

The owner has not used the page live yet. The Masters PGN endpoint and the engine search were exercised only with test doubles.
