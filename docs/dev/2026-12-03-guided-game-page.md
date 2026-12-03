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
  - the Stockfish rating, 1320 to 3190 as the server reports. It starts at 1500 for every new game, as the owner decided, and White is preselected; nothing is remembered between games. The rating is checked, with its range stated in text;
  - the line "A game is discarded when you leave this page, unless you save it.";
  - **Start game**.
- **Saved games:** each is a link, with a summary in words (side, rating, moves, in progress or finished, the kept moves' labels, retries) and Delete with an inline confirmation.

## During a game

- **Your turn:** the shared question panel (below), headed by the facts: your side, Stockfish's rating, and its last move. Before White's first move there is no opponent move to read, so the Read step asks about the starting position instead. After a Retry, a note names the moves tried before and says their review returns after the next commit; the server withholds it until then. While Stockfish judges the move, the panel says so.
- **Review:** "Stockfish's review" takes focus. It gives:
  - the label in words, for example "e4 is an inaccuracy: your expected score fell by 8.0 percentage points", with a missed or allowed mate named;
  - Stockfish's preferred line, or its line when the move was its choice, and its line after the move, both numbered;
  - your answers, and your earlier tries here with their labels;
  - **Keep my move** and **Retry from before it**, with a line saying a retried move stays in the game's record.

  The board shows your move with Stockfish's reply to step through. A choice switches it to Stockfish's preferred line. Moves played there are only explored.
- **Stockfish's turn:** Stockfish is asked once, automatically. The position stays on the board while it thinks. After a failure, the reason is shown with **Ask Stockfish again**. A repeated request is refused by the server, so a reply is never applied twice.
- **Game over:** the result in words: who won by checkmate, which draw rule applied (including the 600-ply limit), or that you stopped the game. The final position can be explored.
- **The game record:**
  - the numbered moves, each kept move with its label and retries;
  - Save with an optional title (at most 120 characters), or a line saying the game is saved;
  - Stop with an inline confirmation;
  - New game.
- **Without a Lichess connection,** the page says the connection keeps the games and answers under the owner's account on this computer, and that nothing is played online.
- **Errors:** an illegal move, an engine that is busy, unavailable, missing its benchmark, outdated, or failed, and a failed save each have their own message. The draft is kept. A stale request (for example from another tab) reloads the game and says so. A lost session is handed to the shell.

## Discarding an unsaved game

When the page is left (another route, or the tab closing), an unsaved game is deleted with a `keepalive` request. Before a reload or a closed tab would lose an unsaved, unfinished game, the browser asks for confirmation. Development renders a component twice, leaving and returning at once, so the delete waits 100 ms and is cancelled if the game's page returns. The server's startup cleanup removes any unsaved game a closed browser left behind.

## Shared question panel

Puzzle Loop's question panel moved to `RoutineForm.tsx` as `useRoutineForm` and `RoutinePanel`, and both modes now use it. It holds:
- the four steps with Back and Continue;
- help levels;
- Not sure;
- the tentative move;
- the Verify recheck;
- the draft in session storage.

A form can refuse "Not sure of a move", which a game move needs; `MoveChoice` hides that choice when it is not allowed. The form builds its first announcement from an opening sentence and the first step. Drafts are now kept under `chess-tweek.routine.draft.`, so a Puzzle Loop draft left from before this change is dropped once. The interface reads the Guided Game and engine error codes from `trainingErrorCodes.ts`. The page's wording (review sentences, labels, results, summaries, and error messages) lives in `guidedGameText.ts`, with one table for the review labels.

## Decisions after review (2026-12-03, owner delegated)

- **Kept although not asked for:** an optional title and Delete for saved games, and exploring the final position. Each is small and keeps a saved list usable.
- **The Lichess connection stays required.** It scopes the games and answers to the owner's account, as in the other modes; no online play or permission is involved.

## Tests

- `GuidedGame.test.tsx` covers:
  - the routes;
  - the start screen: the saved list, rating checks, the exact start request, and 1500 and White offered again with nothing stored;
  - a move through the routine, with the first-move Read questions, no "Not sure of a move", the exact commit body, the review and its preferred-line switch, Keep, one automatic reply, focus on Read, and the usual Read questions again;
  - a retried move's review hidden;
  - a busy engine, then Ask Stockfish again;
  - the leave confirmation for an unsaved game in progress; an unsaved game deleted when the page is left, and a saved one kept without confirmation;
  - Stop;
  - reopening a saved game, and a missing one;
  - the disconnected notice and a lost session.
- The Thinking Practice and Puzzle Loop tests now expect no Planned mode. The Puzzle Loop tests pass unchanged on the shared question panel.
