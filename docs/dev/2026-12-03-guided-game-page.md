# Guided Game: the page (Stage 10B Part 3b)

Builds on Part 3a (`2026-12-03-guided-game-core.md`). Scope: `docs/planning/12-thinking-practice.md`, Mode 3, and the owner decisions of 2026-12-03 under Stage 10B in `docs/planning/03-delivery-plan.md`. Visual rules: the Thinking Practice section of `docs/app-material/DESIGN.md`.

## Routes and entry

| Route | Screen |
|---|---|
| `#/training/thinking/game` | Start a game, and the saved games |
| `#/training/thinking/game/{id}` | A saved game, reopened where it was left |

The Thinking Practice home now links all three modes; nothing is marked Planned. Guided Game takes the routine's titles, cues, and questions from the Guided Reasoning catalog, like Puzzle Loop.

## The start screen

- **The explanation** says what the mode is: an untimed game against Stockfish on this computer, the routine before each move, and a review to keep or retry.
- **New game:**
  - a White or Black choice;
  - the Stockfish rating, 1320 to 3190 as the server reports, 1500 by default. The side and rating are remembered in local storage, and the rating is checked with its range stated in text;
  - the line "A game is discarded when you leave this page, unless you save it.";
  - **Start game**.
- **Saved games:** each is a link, with a summary in words (side, rating, moves, in progress or finished, the kept moves' labels, retries) and Delete with an inline confirmation.

## During a game

- **Your turn:** the shared question panel (below), headed by the facts: your side, Stockfish's rating, and its last move. After a Retry, a note names the moves tried before and says their review returns after the next commit; the server withholds it until then. While Stockfish judges the move, the panel says so.
- **Review:** "Stockfish's review" takes focus. It gives:
  - the label in words, for example "e4 is an inaccuracy: your expected score fell by 8.0 percentage points", with a missed or allowed mate named;
  - Stockfish's preferred line, or its line when the move was its choice, and its line after the move, both numbered;
  - your answers, and your earlier tries here with their labels;
  - **Keep my move** and **Retry from before it**, with a line saying a retried move stays in the game's record.

  The board shows the move with Stockfish's line to step through, and moves played there are only explored.
- **Stockfish's turn:** Stockfish is asked once, automatically. The position stays on the board while it thinks. After a failure, the reason is shown with **Ask Stockfish again**. A repeated request is refused by the server, so a reply is never applied twice.
- **Game over:** the result in words: who won by checkmate, which draw rule applied (including the 600-ply limit), or that you stopped the game. The final position can be explored.
- **The game record:**
  - the numbered moves, each kept move with its label and retries;
  - Save with an optional title (at most 120 characters), or a line saying the game is saved;
  - Stop with an inline confirmation;
  - New game.
- **Errors:** an illegal move, an engine that is busy, unavailable, missing its benchmark, outdated, or failed, and a failed save each have their own message. The draft is kept. A stale request (for example from another tab) reloads the game and says so. A lost session is handed to the shell.

## Discarding an unsaved game

When the page is left (another route, or the tab closing), an unsaved game is deleted with a `keepalive` request. Development renders a component twice, leaving and returning at once, so the delete waits 100 ms and is cancelled if the game's page returns. The server's startup cleanup removes any unsaved game a closed browser left behind.

## Shared question panel

Puzzle Loop's question panel moved to `RoutineForm.tsx` as `useRoutineForm` and `RoutinePanel`, and both modes now use it. It holds:
- the four steps with Back and Continue;
- help levels;
- Not sure;
- the tentative move;
- the Verify recheck;
- the draft in session storage.

A form can refuse "Not sure of a move", which a game move needs; `MoveChoice` hides that choice when it is not allowed. The interface reads the Guided Game and engine error codes from `trainingErrorCodes.ts`.

## Tests

- `GuidedGame.test.tsx` covers:
  - the routes;
  - the start screen: the saved list, rating checks, and the exact start request with the remembered side and rating;
  - a move through the routine, with no "Not sure of a move", the exact commit body, the review, Keep, one automatic reply, and focus on Read;
  - a retried move's review hidden;
  - a busy engine, then Ask Stockfish again;
  - an unsaved game deleted when the page is left, and a saved one kept;
  - Stop;
  - reopening a saved game, and a missing one;
  - the disconnected notice and a lost session.
- The Thinking Practice and Puzzle Loop tests now expect no Planned mode. The Puzzle Loop tests pass unchanged on the shared question panel.
