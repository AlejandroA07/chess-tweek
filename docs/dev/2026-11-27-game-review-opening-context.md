# Opening context in Game Review

Stage 10 Part 3 adds the opening context to Game Review (`docs/planning/03-delivery-plan.md`, Stage 10). The named opening at each move comes from the bundled Lichess opening table and works offline. The first move, by either side, that left known theory is found only when the owner asks. No dependency was added.

## Opening table

- `src/main/resources/chess/openings/a.tsv` to `e.tsv` are the Lichess opening-name table (CC0), copied unchanged from `lichess-org/chess-openings` at commit `48a8c0e7`. `SOURCE.md` records the commit and the SHA-256 of each file, and `COPYING.txt` is the upstream CC0 text. Bundling it as data was approved on 2026-11-26.
- `shared.chess.OpeningTable` reads the five files once. Each line's moves are replayed, and the entry is keyed by the explorer position key, so a transposition finds its name too. The load fails if the header is wrong, an ECO code or name is malformed, a move is illegal, or a position repeats. The pinned table has 3,865 positions.
- `GET /api/games/{source}/{gameId}/review` now also returns `openings`: `{ply, eco, name}` for each named position, where `ply` is the position index (0 is the start). Only the first plies are looked up: the table's deepest line plus 10 plies, to allow for transpositions.
- The interface shows the name at the shown position, or the last named one before it.

## Where theory ended

- `POST /api/games/{source}/{gameId}/left-theory` is same-origin only, because it makes outbound requests. It validates the game, then checks the session, then reads the stored game.
- The Lichess rule: a move with at most one Lichess Masters game. The owner's first live use on 2026-11-27 showed that the original "first own move" rule hid the real event: in the game against pradeep4091, 5… Ne4 had no Masters game, and the review named the owner's reply instead. By owner decision that day, the search finds the first such move by **either** side within the first 30 plies (15 moves each).
- The position before each move is asked through the cached Masters explorer from Part 1, in game order, and the search stops at the first such move. So one search makes at most 30 requests, and a repeated search is answered from the cache.
- Lichess lists only the 12 most played moves. A played move missing from a full list has an unknown count, reported as `playedGames: null`; missing from a shorter list, it has none. Lichess may write castling as the king taking its rook, so a move also matches by SAN, and main moves are returned with castling as the king's own move so the board can draw them.
- The answer gives the move, its color, `byOwner`, the Masters games of the move and of the position before it, up to three main Masters moves there, the plies checked, and whether a saved (stale) answer was used.
- Errors use the explorer codes: `429 lichess_rate_limited` with `Retry-After`, `503 lichess_unavailable`, `502 invalid_lichess_response`, and `502 lichess_explorer_refused`. The review codes also apply: `400 invalid_review_request`, `401 not_connected`, `503 session_unavailable`, `404 game_not_found`, and `503 review_unavailable`. A game without replayable moves returns `409 opening_context_unavailable`. A failure stops the search, and the answers already received stay cached.

## Stockfish verdicts and the board

- `theoryVerdict.ts` reads the verdicts from the stored analysis shown in the review, with no new engine work. A move of the analyzed side has its full verdict: label, whether it was the best move, and the best move. A move of the other side has the change in the owner's expected score, from the positions evaluated around the analyzed moves.
- When the opponent left theory, the owner's reply is judged too. In the owner's game, My Moves shows that 5… Ne4 raised the owner's expected score and that 6. Nbd2 was Stockfish's best move.
- "Show on the board", the main-move buttons, "Show Stockfish's move" show a game position with the played move's squares marked and one arrow, described in the board's label. Any navigation returns to the normal view. "Show your reply" shows the position after the owner's reply, with its squares marked and an arrow from where the piece moved to where it stands (owner request after the live check, 2026-11-29). When Stockfish preferred another reply, "Show Stockfish's reply" shows the position before it, with the played reply's squares marked and Stockfish's move as the arrow. The move list marks the move that left theory.

## Tests

- `OpeningTableTest`: the whole bundled table, the London and Caro-Kann names, a transposition, unnamed positions, the TSV format, and rejected tables.
- `GameReviewControllerTest`: the named plies of a real Caro-Kann game, and no names for a game without moves.
- `LeftTheoryTest`: the owner's real game where the opponent left theory with 5… Ne4, the owner leaving theory, every position asked once in order, the main moves with castling as the king's move, a move missing from a full list, castling written as the king taking its rook, the 30-ply limit, a short game, a failed answer stopping the search, and stale answers.
- `OpeningContextControllerTest`: the answer without the token, the opponent leaving theory, a game that stayed in theory, same-origin POST only, validation before the session check, the session requirement, missing games, games without moves, read failures, and each Lichess failure code.
- `GameReview.test.tsx`: the name at the shown move with no Lichess request; the opponent leaving theory with the expected-score change, the reply verdict, the move-list marker, and the marked squares and arrow on the board; the reply shown played with its arrow; Stockfish's better reply; the owner leaving theory with a blunder and Stockfish's move; no analysis, an unlisted move, and a saved answer; the rate-limit wait with Try again; an unreachable Lichess; a malformed answer; and the parsing rules.

## Security checklist

- Authorization: the endpoint needs a connected session and reads only the account's own game.
- Request forgery: same-origin POST only, so another site cannot make the app spend the owner's Lichess requests.
- Input: the game reference is validated before the session check. The positions sent to Lichess come from the stored, replayed game, never from the request.
- Outbound requests: only the existing Part 1 Masters client, with its cache, the single-request gate, the rate-limit wait, and the answer validation. One action makes at most 30 requests.
- Secrets: the token is used only inside `useAccessToken` and never returned or logged. A test checks that it is absent from the response.
- Errors: fixed codes only, with no upstream or database detail.
- Data: the bundled table is validated at load. Names are rendered as text, never as HTML.
- Not applicable: uploads, redirects, webhooks, server commands, new dependencies, and CI changes.

## Not checked live

The owner used the first version live on 2026-11-27 on the game against pradeep4091; the saved Masters answers confirm that 5… Ne4 had no Masters game. The revised version has not been checked live.
