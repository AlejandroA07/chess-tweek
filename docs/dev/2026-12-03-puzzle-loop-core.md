# Puzzle Loop: sources and service (Stage 10B Part 2a)

Scope and acceptance contract: `docs/planning/12-thinking-practice.md`, Mode 2. Owner decisions of 2026-12-03 are recorded under Stage 10B in `docs/planning/03-delivery-plan.md`. This part has no page; Part 2b adds it.

## What the loop is for

Each exercise is a position where the player answers the routine (Read, Choose, Test, Verify) and then commits a move. Positions come from three sources, mixed so that the player cannot assume a tactic is waiting:

| Source | Where it comes from | Decisions |
|---|---|---|
| Own Puzzle | An owner inaccuracy, mistake, or blunder in an analyzed game, the same moves Own Puzzles come from | The first three moves of the engine's best line: two decisions, or one when the line is shorter, as in Own Puzzle solving |
| Ordinary | An owner move in an analyzed game with nothing to find (rules below) | One |
| Library | A random current Lichess Puzzle rated within the player's range, 1400–1799 by default | One per player move of the Puzzle's solution |

Each `next` picks one of the three sources at random, with equal chances. A source with nothing to offer passes the pick to the others. Only when all three are empty does the API answer `loop_no_position`.

## Positions from analyzed games

`composition.puzzleloop.LoopPositionCollection` reads the public game review of each My Moves analysis. It runs when an analysis completes, and at startup for games analyzed under an older `RULES_VERSION`. The startup run records the version only when every game was read, so a failed game is retried on the next start, and a failure never stops the application starting. A new read-only interface, `gamereview.AnalyzedGames`, lists the games with an owner analysis. Nothing is reanalyzed.

- **An error** is a move with the label inaccuracy, mistake, or blunder.
- **An ordinary move** must meet every one of these:
  - it has no label, no tactic label, no mate event, no only-move signal, and no game end;
  - it is played past the opening;
  - in its position, the mover's expected score is 15% to 85%;
  - the opponent's move into the position handed the owner less than an inaccuracy (8 percentage points).

  That last rule leaves out a position where the opponent blundered and the owner found the win. Such a move has no tactic label, because nothing was missed.
- **Checked answers:** every stored engine line that scores less than an inaccuracy below the best line (`GameReviews.INACCURACY_LOSS`, which a test keeps equal to the labelling rule). An ordinary move adds the played move itself. An error never counts its own played move. At later decisions of an Own Puzzle or library Puzzle, the checked answer is the line's move. A checkmating move always counts, as in Puzzle solving.
- **What is kept:** each position stores the opponent's previous move and the position before it, so the Read step always has a real move to read. A position whose moves do not replay is skipped on its own. Own Puzzle positions whose Own Puzzle is discarded are left out of the pool.

## An exercise

- **Before a commit,** an exercise shows only the position, the opponent's last move (UCI and SAN), the side to move, whether it is independent or assisted, and the rating range. Its source, themes, rating, error label, and engine line stay on the server.
- **What a commit needs:** all four steps, each as text or Not sure, the help level used, and a move or Not sure. That matches the Guided Reasoning full routine.
- **What a commit returns:** the move result (`checked_answer`, `not_checked`, or `not_sure`, never "wrong"), the checked moves, and the reference line from this decision on. Before the last decision that line stops at the opponent's reply, which the next decision shows anyway, so a later decision's answer is never revealed before it is committed and its independent result stays honest. It then returns either the next decision, played on after the reference move and the opponent's reply, or, after the last decision, the source: the game and ply with its label, phase, and opening, or the Puzzle's ID, rating, themes, and game link.
- **Stale and repeated requests:** a commit names its decision index, and only the exercise's next decision is accepted, once. A repeated, stale, or late request answers `attempt_finished` and changes nothing.
- **Independent or assisted:** an exercise is independent unless it is a Try again, or this account already committed a decision on that position in the loop. Leaving an exercise before committing shows nothing, so the next draw of that position is still independent. Seeing an Own Puzzle's or library Puzzle's solution outside the loop is not tracked.
- **Leaving early:** starting a new exercise abandons the open one, and an abandoned exercise is never finished. `current` returns the open exercise at its next decision, so the page can continue it after a reload or restart.
- **No immediate repeats:** a game position is drawn never-served first, then least recently served. A library Puzzle is not drawn again within the account's last 100 exercises. Across sources, the position of the latest exercise is skipped when picked again, and is served again only when no other position is available, so the loop never repeats a position at once by accident (fixed after the 2026-12-03 review: a single-position source could otherwise return its position at once).
- **Counts only, no score:** finished exercises, committed decisions, independent checked answers, and Not sure answers.

## Review follow-ups (2026-12-03)

- `PuzzleLoopPositions.Kind` names an Own Puzzle position `OWN_PUZZLE`, the same as its source, and carries that source. Only the store translates it to the `own_error` value V28 stores.
- The ordinary-move cut-offs are named `UNDECIDED_FROM` and `UNDECIDED_TO`.
- The controller uses the shared `TrainingRequests` checks. A new `ThinkingRequests` reads the routine response and the own comparison for both Thinking Practice controllers.
- Migration `V29__training_puzzle_loop_self_assessment.sql` adds the player's own comparison per answer. `POST /exercises/{id}/decisions/{index}/self-assessment` takes `{"assessments": {"read": "matched" | "partly" | "missed", ...}}` for a committed decision and answers `practice_not_committed` before one.

## Library draws

`JdbcPuzzleLibraryStore.randomPuzzleIdInRatings` seeks a uniform point in the current Puzzle ID range and takes the first Puzzle in the rating range among the next 5,000 rows on the primary key. It tries four random points, then once from the lowest ID. Each try reads a bounded number of rows, so a narrow or empty range never scans the 6.2-million-row corpus.

## API

Every endpoint requires the connected account, and every write requires the same local origin. All are under `/api/training/puzzle-loop`.

| Method and path | Purpose |
|---|---|
| `GET /` | Pool sizes (Own Puzzle positions without discarded ones, ordinary positions, library available), the default range and rating limits, the counts, and the open exercise ID |
| `GET /current` | The open exercise at its next decision, or `204` |
| `POST /exercises` | Start the next exercise: `{"minRating": 1400, "maxRating": 1799}`. The range must lie within 400–3300 and span at least 99 points |
| `POST /exercises/{id}/decisions/{index}` | Commit: `{"helpLevel": "full" \| "cues" \| "none", "answers": {"read": {"text": "..."}, "choose": ..., "test": ..., "verify": ...}, "move": "e2e4", "moveNotSure": false}` |
| `POST /exercises/{id}/try-again` | The same position again, as an assisted exercise |

New error code: `loop_no_position`. The loop reuses `attempt_not_found`, `attempt_finished`, `illegal_training_move`, and `invalid_training_request`.

## Storage

Migration `V28__training_puzzle_loop.sql` adds five tables:

- `training_loop_game_position`, holding the collected positions, unique per account and source game move;
- `training_loop_collection`, holding the collection rules version;
- `training_loop_exercise`, `training_loop_decision`, and `training_loop_answer`, holding the practice records. Each answer is at most 1,000 characters.

Nothing here reads or writes Puzzle attempts, Puzzle or Own Puzzle performance, Own Puzzles, guided-course progress, or Guided Reasoning; a test checks those tables stay unchanged.

## Tests

- `PuzzleLoopPersistenceTest` covers:
  - collection: valid positions only, collected once per account;
  - an Own Puzzle answered over two decisions, with the first feedback's line stopping before the second decision's answer, the source revealed only at the end, and the open exercise surviving a restart;
  - foreign, unknown, illegal, misshapen, stale, and repeated commits;
  - Not sure answers;
  - independent versus assisted results, and Try again;
  - no immediate repeats;
  - discarded Own Puzzles left out;
  - library Puzzles from the rating range, and an empty range;
  - the untouched Puzzle, Own Puzzle, course, and Guided Reasoning tables.
- `LoopPositionCollectionTest` covers:
  - which owner moves qualify, including the opening, decided-position, opponent-error, and tactic exclusions;
  - the checked answers;
  - opponent analyses ignored, and repeated completion;
  - the startup run once per rules version, and a failed game retried on the next start;
  - registration as a completion listener.
- `PuzzleLoopControllerTest` covers:
  - responses that never carry the source before the end;
  - request mapping;
  - cross-origin, disconnected, malformed-range, and malformed-body refusals before any action;
  - safe error mapping.
- `AnalysisVersionPersistenceTest` lists each owner-analyzed game once. `MoveRulesTest` keeps the public inaccuracy threshold equal to the labelling rule. `OwnPuzzleCreationTest` now expects Own Puzzle creation beside the loop's collection listener.
