# Thinking Guide: keeping lines, Active Middlegame Play, and the third card (Part 2)

Scope and owner decisions: `docs/planning/15-thinking-guide.md` (decisions 9, 11, and 13). Part 1 is in `2026-12-10-thinking-guide-opening-readiness.md`. Visual rules: `docs/app-material/DESIGN.md`, "Thinking Guide view".

## What a kept line is

A line the owner finished in one card and kept, where the next card starts. It is the whole game from the starting position, so the next card continues it, with the side the owner played. The card's own moves start at `card_start_ply`. Stockfish's verdicts are not stored: they belong to the game on the board, and the next card judges its own moves again.

| Card | Its line ends, and can be kept, when |
|---|---|
| Opening Readiness | the owner's last move castles, within 10 owner moves, and no earlier owner move castled |
| Active Middlegame Play | the owner has made exactly 5 moves in the card |
| Calculation, Attack and Defense, and Plans | the owner has made exactly 10 moves in the card |
| Conversion and Endgame | never: it is the last card (Part 3) |

In every case the last move is the owner's and the game goes on after it (no checkmate or stalemate). A line ended by Opening Readiness's 10-move cap is not castled, so it cannot be kept.

## Backend

- `training.ThinkingGuideLines`, implemented by `training.internal.guide.ThinkingGuideLineService` with `JdbcThinkingGuideLineStore`.
- Migration V41 adds `training_guide_line`: account, card, side, the moves as UCI separated by spaces, `card_start_ply`, and the time kept. `UNIQUE (account_id, card, moves)` keeps the same line once; keeping it again returns the stored line.
- Keeping:
  - Opening Readiness names the owner's side. Any other card names `from`, a line the same account kept from the card before, and inherits its side and moves.
  - The service plays every move from the starting position with `ExplorerLine` and checks the card's rule above. A line from another account, or from the wrong card, is `FromNotFound`.
  - At most 200 lines are kept per card and account.

| Endpoint | Result |
|---|---|
| `GET /api/training/thinking-guide/counts` | `{ counts: { "opening-readiness": n, "active-middlegame": n, "calculation-and-plans": n } }` |
| `GET /api/training/thinking-guide/lines?card=…` | The lines kept from one card, newest first, each with its moves (UCI and SAN), `cardStartPly`, and the end position's FEN |
| `POST /api/training/thinking-guide/lines` | `{ card, side, moves }` for Opening Readiness, `{ card, from, moves }` otherwise; `201` with the line |
| `DELETE /api/training/thinking-guide/lines/{id}` | `204`, or `404 guide_line_not_found` |

Writes are same-origin only. Every request is validated before the session is checked:
- the card key is one of the three keeping cards;
- `side` is given only with Opening Readiness, and `from` (a positive id) only otherwise;
- there are 1 to 200 moves, each a UCI move.

Refusals:
- `404 guide_line_not_found`: `from`, or the line to remove, is not the account's;
- `422 guide_line_not_ended`: a move is illegal, or the line did not end by its card's rule;
- `409 too_many_guide_lines`.

The codes are in `TrainingErrorCodes` and `trainingErrorCodes.ts`.

## Frontend

- `thinkingGuideApi.ts` is the client. It uses the shared `TrainingRequestError`, so a lost session reaches the shell as on every Training page.
- `guideCards.ts`:
  - `cardLineEnd` and `endsCardLine` give each card's end: castling or the cap for Opening Readiness, and 5 or 10 owner moves for cards 2 and 3.
  - `previousCard` and `nextCard` give the order.
  - Cards 2 and 3 are now playable.
- `ThinkingGuide.tsx`:
  - A later card starts with `LineChoice`: the lines kept from the card before, with "Continue this line" and "Remove…" with a confirmation.
  - `CardGame` is the former Opening Readiness game, made general. It starts at the chosen line's end, and asks Stockfish to move first when it is Stockfish's turn (always, after castling or the owner's last move).
  - A line that ended by its card's rule offers "Keep for {next card}", which sends the whole path from the card's start.
- Status lines:
  - Each card on the Thinking Guide page counts the lines to continue and the lines kept.
  - The Training Dashboard's Thinking Guide card counts all kept lines ("3 lines kept", or "Start with Opening Readiness").

## Tests

- `ThinkingGuideLinesPersistenceTest` uses a real database across a restart:
  - keeping, keeping again, continuing in the next card with the inherited side, counts, and removing;
  - another account's line can be neither continued nor removed;
  - refusals: not castled, the wrong side, an illegal move, castling after the tenth move, the wrong number of moves, a line from the wrong card, and an unknown line.
- `ThinkingGuideControllerTest`:
  - listing, counts, keeping, and each refusal's status and code;
  - malformed requests refused before the session is checked, and cross-site writes refused;
  - removing, and requests without a connected session.
- `guideCards.test.ts`: the card rules and order.
- `ThinkingGuide.test.tsx`:
  - the status lines, keeping a castled line with the request it sends, and continuing a kept line with Stockfish moving first;
  - removing a line after a confirmation, and the last card not playable.
- `ThinkingPractice.test.tsx`: the Training Dashboard count.
