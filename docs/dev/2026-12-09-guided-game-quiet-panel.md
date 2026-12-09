# Guided Game: a quieter panel, Stockfish's two best moves, the evaluation bar, and the board in the middle (Stage 10B Part 3e)

Builds on Part 3d (`2026-12-09-guided-game-common-replies.md`). Scope: the owner requests of 2026-12-09 after trying Part 3d, under Stage 10B in `docs/planning/03-delivery-plan.md`. Visual rules: the Thinking Practice section of `docs/app-material/DESIGN.md`. No dependency was added.

## Why

While playing from the starting position, the owner saw more than they wanted beside the board: a "Your last move" title, "Stockfish found no error in h3", the most played moves before every move, and the reply settings and the Lichess list on every turn. They want only the wrong moves named, and the rest folded until they ask for it. They also asked to see Stockfish's two best moves beside the most played moves.

## The verdict (interface)

- `verdictHeading` and `verdictDetail` in `guidedGameText.ts` replace `reviewSentence`:
  - an inaccuracy, mistake, or blunder is the panel's heading ("5. h3 is a mistake"), with what it cost; a missed or allowed mate with no label is named the same way;
  - a move with no error that was not Stockfish's first choice reads "5. h3 is OK", with "Better was" only;
  - Stockfish's own first choice (its best line starts with the move played) has no verdict; the panel keeps a visually hidden heading with the move.
- An error keeps "Its line" and "Stockfish's answer". "Take back" is unchanged.
- The game record no longer writes "no error" beside a move (`ownerMoveNote`).
- Error messages no longer say "Your answer is kept", left from the removed checklist; they say nothing has changed.

## Folded until asked for (interface)

- **"Most played and Stockfish's best"** under the verdict unfolds, side by side, the most played moves before the owner's move and Stockfish's two best moves with their lines, the move played marked.
- **Your opponent's replies**, in Auto: one summary line, and "Reply settings" and "Most played moves" unfold the settings and the list. Settings with an error are never folded. In Manual the list is there on the opponent's turn, to choose from.
- Each fold is `aria-expanded` with `aria-controls`. The state lives in `GuidedBoard`, so it stays as the owner left it from move to move.
- A folded list is not read from Lichess: the explorer is asked only when a list is shown.

## Stockfish's second choice (backend)

- The move judge already searches the position before the move with the benchmarked profile's MultiPV, so the Game Review finding it returns (`Judgement.review().before()`) holds Stockfish's lines in engine order. `GuidedGamePlay.review` takes the first of them, after its legal prefix, that starts with a move other than the best line's. Nothing is searched again.
- `GuidedGames.Review` gains `secondLine` (UCI, empty when the search gave one line); a seven-argument constructor keeps the old shape. `ReviewView` gains `secondLineSan`.
- **Migration V37:** `training_guided_game_attempt.second_line`, `TEXT NOT NULL DEFAULT ''`. Moves kept before it have no second line, and the page then says Stockfish gave no second move.
- `GuidedGameService` refuses a review whose second line does not replay, is longer than the line limit, or starts with the best move.
- The game response carries `review.secondLine` and `review.secondLineSan`; the interface refuses a response whose second line starts with the best move.

## The evaluation bar (follow-up, 2026-12-10)

The owner asked for the evaluation bar beside the board, as in the playthrough and the Game Review.

- **What it reads:** Stockfish's evaluation after the owner's last move. It comes from the search that judged the move: White's expected score and the score from White's side. It stays through the opponent's reply until the owner's next move.
- **Why not the current position:** the bar never reads the position the owner is about to move in. That would take another search, and a sudden swing after the opponent's reply would give away that something is there.
- **When it is missing:** before the first move, and for moves kept before this change, the bar is not shown. A move that ended the game shows the result.
- **Backend:**
  - `GuidedGames.Review` gains `whiteCpAfter` and `whiteMateAfter`, never both, taken from `Judgement.scoreAfter`.
  - **Migration V38:** `training_guided_game_attempt.score_after_cp` and `score_after_mate`, nullable, with a check that only one is set.
  - `GuidedGameService` refuses a score after a move that ended the game.
  - The response carries both, with `whiteExpectedAfter`, which the interface now reads.
- **Interface:** the shared `EvaluationBar` at the board's left edge, in a `.boardRow` like the playthrough's.
- **Tests:**
  - backend: the mapping in `GuidedGamePlayTest`, the round trip and the refusal after checkmate in `GuidedGamePersistenceTest`, the response fields in `GuidedGameControllerTest`, and 38 migrations;
  - frontend: no bar before the first move, the bar's reading after a move, and no bar for a move kept without a score.

## The board in the middle (follow-up, 2026-12-10)

The owner asked to try the board in the middle, with everything around it compact.

- **Layout:** `.playArea` is a three-column grid with named areas: the verdict box on the left, the board, and the replies box on the right, each side box as tall as the board and scrolling inside, and the record under the board. In the document the board comes first, then the left box, the right box, and the record. Below 1100px it is the board with both boxes stacked to its right; below 900px one column.
- **The verdict panel:** "Most played and Stockfish's best" is now a primary button, first, with "Take back" beside it and the verdict to their right when it fits. The verdict is first in the document and placed after the buttons with CSS `order`; it holds no focusable control, so the tab order is unchanged. Stockfish's two lines are no longer numbered by the list, which repeated the move number.
- **Compact panels:** `.compact` (status, verdict, replies, record) has less padding and spacing, smaller headings and text, and denser tables. Buttons keep the 44px minimum target from DESIGN.md.
- **The record:** the title, Save, and Stop share one row (`.recordFooter`), with the note under it. The unused `.saveFields` styles are gone.
- **Browser check:**
  - at 1440 and 1280px wide, against the frontend development server, with the API answered by sample data in the test browser;
  - at 1440px the buttons and the verdict share a row, and the open lists stay shorter than the board;
  - at 1280px the two buttons wrap;
  - the record went from 280px to 205px tall.

## Review fixes (2026-12-10)

- The game record names a missed or allowed mate that has no other label ("missed mate", "allowed mate").
- A move with no second line says "No second move from Stockfish was kept for this move", which holds for moves kept before V37 and for a profile searching one line.
- The fold buttons point at their content (`aria-controls`) only while it is shown.
- The compact table padding uses a spacing token instead of a raw pixel value.

## Review of Part 3d (PR #124)

The owner asked for a check of the merged Part 3d for invented claims. Checked against the code:

- The explorer's cache and paced single upstream request, the Rapid speed and the 1400, 1600, and 1800 rating groups, Stockfish's 1320–3190 rating range, castling written as the king taking its rook (`ExplorerLine` accepts it), the 12-rank limit, and the stale guards on take-backs, side switches, and replies all hold as the dev note describes them.
- Found and fixed here:
  - the error messages that still spoke of a kept answer;
  - the PR #107 live check in the delivery plan, which still asked to tick the checklist and look for the coach card;
  - the Part 3d decision that said Stockfish stays available as an opponent, which its own "One screen" follow-up had removed;
  - the delivery status still listing `feature/guided-game-common-replies` as waiting for merge.

## Tests

- **Backend:**
  - `GuidedGamePlayTest`: the second line skips a repeat of the best move and an illegal line, and is empty with one line.
  - `GuidedGamePersistenceTest`: a second line kept and read back with its SAN, none for a review without it, and a repeated or illegal one refused.
  - `GuidedGameControllerTest`: `secondLine` and `secondLineSan` in the response.
  - `DatabaseFoundationTest`: 37 migrations.
- **Frontend:** `GuidedGame.test.tsx`:
  - the error as the heading, with no "Your last move";
  - no verdict for Stockfish's own choice, and "is OK" with only the better move otherwise;
  - the folded settings and list in Auto, with no Lichess request until one is shown;
  - Stockfish's two best moves beside the most played moves.
