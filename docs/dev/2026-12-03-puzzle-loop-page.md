# Puzzle Loop: the page (Stage 10B Part 2b)

Builds on Part 2a (`2026-12-03-puzzle-loop-core.md`). Scope: `docs/planning/12-thinking-practice.md`, Mode 2. Visual rules: the Thinking Practice section of `docs/app-material/DESIGN.md`.

## Route and entry

`#/training/thinking/loop` opens Puzzle Loop. The Thinking Practice home now links it with **Open Puzzle Loop**; only Guided Game is still marked Planned. Puzzle Loop takes the routine's titles, cues, and questions from the Guided Reasoning catalog, so both modes word the routine the same way.

## What the page shows

- **The "What you are practising" panel.** It is on the start screen and stays beside the board during practice and feedback (owner request, 2026-12-03). It explains why positions are mixed: work out for yourself whether there is something to find. It then names the three sources:
  - your mistakes, with how many there are or "None yet. Analyze one of your games under Games to add them.";
  - ordinary moves, with how many;
  - library puzzles, with the rating range in use, or a note that the library is empty.

  It also says that the source appears only after the last move. On the start screen it adds that a multi-move position restarts at Read, and that nothing changes the Puzzle Training Lists.
- **Start.** The library rating range takes two labelled number fields, defaulting to 1400–1799 and remembered in local storage. The page checks the same limits as the server (400–3300, at least 100 points wide) and explains any problem next to the fields. **Start Puzzle Loop** starts a position. With an unfinished position open, **Continue where you left off** comes first, and **Start a new position** says the unfinished one is not counted.
- **A decision.** The board and the question panel work as in the Guided Reasoning full routine:
  - Read, Choose, Test, and Verify, one at a time, with Back and Continue;
  - help levels, with Show full questions;
  - Not sure, for any step and for the move;
  - the tentative move drawn as an arrow;
  - the Verify recheck when the move changes after Verify was answered;
  - a draft per decision in session storage.

  The facts show the side to move, the opponent's last move, and whether the practice is independent or assisted. A later decision in the same position says that the opponent replied, and that the routine starts again at Read.
- **Feedback.** It gives:
  - the move result in words ("is one of the checked answers", or "is not among the checked answers. That does not make it wrong");
  - why the practice is independent or assisted;
  - your four answers;
  - the checked moves and the numbered reference line.

  The board shows the reference line to step through, and moves played there are only explored, never saved. If the position needs another move, **Continue to your next move** follows. After the last move, **Where it came from** names the source:
  - your mistake, or an ordinary move, with the move number and opening, and a link to the game at that move in Game Review;
  - or the Lichess puzzle with its rating and themes, and a link to it on Lichess.

  **Next position** keeps the same range, and **Try again** repeats the position as assisted practice.
- **No written explanation.** These positions have no authored reasoning, so the feedback says that only the moves are checked and asks the player to compare their own reasoning with the line. The comparison is saved per step as **Your own comparison**, labelled as the player's own assessment, and does not change the checked move result.
- **Careful wording.** An ordinary move is described as one where the analysis flagged no error, tactic, or mate, never as one with nothing to find.
- **States:**
  - loading;
  - a failed overview, with Retry;
  - the disconnected notice, which keeps the explanation readable;
  - no position available, which points to analyzing a game or widening the range;
  - a failed save, which keeps the draft;
  - a stale answer (already answered or replaced, for example in another tab), which returns to the start;
  - a lost session, which is handed to the shell.

## Shared parts

The step prompt, move choice, answer text, move and line notation, help-level storage, and session-failure handling moved from `ThinkingPractice.tsx` to `thinkingPracticeParts.tsx`, so both modes use them. Both modes' request errors extend one `TrainingRequestError` (`trainingRequestError.ts`), so the shared session-failure handler reads its code without depending on either mode. The interface reads the new `loop_no_position` error code from `trainingErrorCodes.ts`.

## Tests

- `PuzzleLoop.test.tsx` covers:
  - the route and the home link;
  - the explanation with pool sizes and the empty Own Puzzle pool;
  - the disconnected view, which asks for nothing;
  - range checks and storage, with the exact start request;
  - a two-decision position, with the exact commit body, the source hidden until the last move, focus moving to Read for the next move, and the game link at the right ply;
  - the own comparison, with its exact request;
  - a library puzzle's source, and Try again recorded as assisted;
  - the careful wording for an ordinary move's source;
  - continuing an unfinished position with its draft;
  - the empty-pool, failed-save, and stale-answer messages;
  - a lost session.
- `ThinkingPractice.test.tsx` now expects the Puzzle Loop link and one Planned mode.
