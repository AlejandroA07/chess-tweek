# Opening context in Game Review

Stage 10 Part 3 adds the opening context to Game Review (`docs/planning/03-delivery-plan.md`, Stage 10). The named opening at each move comes from the bundled Lichess opening table and works offline. The first own move that left known theory is found only when the owner asks. No dependency was added.

## Opening table

- `src/main/resources/chess/openings/a.tsv` to `e.tsv` are the Lichess opening-name table (CC0), copied unchanged from `lichess-org/chess-openings` at commit `48a8c0e7`. `SOURCE.md` records the commit and the SHA-256 of each file, and `COPYING.txt` is the upstream CC0 text. Bundling it as data was approved on 2026-11-26.
- `shared.chess.OpeningTable` reads the five files once. Each line's moves are replayed, and the entry is keyed by the explorer position key, so a transposition finds its name too. The load fails if the header is wrong, an ECO code or name is malformed, a move is illegal, or a position repeats. The pinned table has 3,865 positions.
- `GET /api/games/{source}/{gameId}/review` now also returns `openings`: `{ply, eco, name}` for each named position, where `ply` is the position index (0 is the start). Only the first plies are looked up: the table's deepest line plus 10 plies, to allow for transpositions.
- The interface shows the name at the shown position, or the last named one before it.

## Where I left theory

- `POST /api/games/{source}/{gameId}/left-theory` is same-origin only, because it makes outbound requests. It validates the game, then checks the session, then reads the stored game.
- The Lichess rule only (owner decision, 2026-11-26): the first of the owner's first 15 moves with at most one Lichess Masters game. The position before each own move is asked through the cached Masters explorer from Part 1, in game order, and the search stops at the first such move. So one search makes at most 15 requests, and a repeated search is answered from the cache.
- Lichess lists only the 12 most played moves. A played move missing from a full list has an unknown count, reported as `playedGames: null`; missing from a shorter list, it has none. Lichess may write castling as the king taking its rook, so a move also matches by SAN.
- When the position before the move already had at most one Masters game, `opponentLeftFirst` is true: the opponent's previous move left theory first.
- The answer also gives up to three main Masters moves from that position and whether a saved (stale) answer was used.
- Errors use the explorer codes: `429 lichess_rate_limited` with `Retry-After`, `503 lichess_unavailable`, `502 invalid_lichess_response`, and `502 lichess_explorer_refused`. The review codes also apply: `400 invalid_review_request`, `401 not_connected`, `503 session_unavailable`, `404 game_not_found`, and `503 review_unavailable`. A game without replayable moves returns `409 opening_context_unavailable`. A failure stops the search, and the answers already received stay cached.
- The interface links the result to the explorer at the position before the move, and "Show the position" moves the review board there.

## Tests

- `OpeningTableTest`: the whole bundled table, the London and Caro-Kann names, a transposition, unnamed positions, the TSV format, and rejected tables.
- `GameReviewControllerTest`: the named plies of a real Caro-Kann game, and no names for a game without moves.
- `LeftTheoryTest`: the first own move with at most one game, the main moves, only own positions asked in order, the opponent leaving first, a move missing from a full list, castling written as the king taking its rook, the 15-move limit, a short game, a failed answer stopping the search, and stale answers.
- `OpeningContextControllerTest`: the answer without the token, a game that stayed in theory, same-origin POST only, validation before the session check, the session requirement, missing games, games without moves, read failures, and each Lichess failure code.
- `GameReview.test.tsx`: the name at the shown move with no Lichess request, the POST and the result with its explorer link and "Show the position", the opponent leaving first with an unlisted move and a stale answer, the rate-limit wait with Try again, an unreachable Lichess, a malformed answer, and the parsing rules.

## Security checklist

- Authorization: the endpoint needs a connected session and reads only the account's own game.
- Request forgery: same-origin POST only, so another site cannot make the app spend the owner's Lichess requests.
- Input: the game reference is validated before the session check. The positions sent to Lichess come from the stored, replayed game, never from the request.
- Outbound requests: only the existing Part 1 Masters client, with its cache, the single-request gate, the rate-limit wait, and the answer validation. One action makes at most 15 requests.
- Secrets: the token is used only inside `useAccessToken` and never returned or logged. A test checks that it is absent from the response.
- Errors: fixed codes only, with no upstream or database detail.
- Data: the bundled table is validated at load. Names are rendered as text, never as HTML.
- Not applicable: uploads, redirects, webhooks, server commands, new dependencies, and CI changes.

## Not checked live

Masters was not called from this branch, because the owner's token lives only in the browser session. The live check is to open a reviewed London or Caro-Kann game, step through the opening names, and use "Find where I left theory".
