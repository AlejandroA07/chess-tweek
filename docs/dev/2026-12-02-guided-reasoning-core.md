# Guided Reasoning: content and service (Stage 10B Part 1a)

Scope and acceptance contract: `docs/planning/12-thinking-practice.md`. Owner decisions of 2026-12-02 are recorded under Stage 10B in `docs/planning/03-delivery-plan.md` by the planning PR #98. This part has no page; Part 1b adds it.

## Content

`src/main/resources/training/thinking-practice.json` holds the shared four-step routine (Read, Choose, Test, Verify) with its full questions and short cues, four themes, and 12 positions: each theme at each stage.

| Theme | Worked example | Prediction | Full routine |
|---|---|---|---|
| Answer a threat | game `jFxDFmhs` | puzzle `Nl7zS` | puzzle `1JCfN` |
| Use an opportunity | puzzle `Ib3t7` | puzzle `ZL9Oz` | puzzle `9kjoP` |
| Spot the unsafe candidate | puzzle `Ca6Cq` | puzzle `807ML` | puzzle `6PqL8` |
| An ordinary position | game `s9uDExk6` | game `s9uDExk6` | game `5C6f03pA` |

- **Sources.** All positions come from Lichess CC0 data: puzzle positions from the Lichess puzzle database (2026-11-01 snapshot in the owner's corpus), and the ordinary positions from Lichess database games. The ordinary full routine comes from a different game than its worked example and prediction, so the independent check is a new position. Threat and unsafe-candidate positions are mostly the position *before* a puzzle's setup move, where the player who erred faced the decision. Each position records its game ID, its ply, and its puzzle ID when it has one. No player names are stored.
- **The opponent's last move.** Every position is stored as the previous position plus the opponent's last move, taken from the source game, so the Read step always has a real move to read. The loader derives the practice position by playing that move.
- **Checked answers.** `acceptedMoves` lists the board answers that local Stockfish 19 rated within 90 centipawns of its best move (most within 50; the widest is Re1 in `threat-full-routine`, which keeps the position level), at depth 16 with one thread, using the multi-line output. Each reference line starts with an accepted move. A move outside the list is reported as "not among the checked answers", never as wrong: a stored engine line does not establish every acceptable move.
- **Explanations** are original, and each claim was compared with a Stockfish line while writing. Any wording that a line did not support was rewritten or removed.

At startup the loader refuses content with an illegal position, last move, accepted move, or reference line, a reference line that does not begin with an accepted move, or an unknown stage, theme, or source.

## What a response is

| Stage | Shown before the response | The response | Kind recorded |
|---|---|---|---|
| Worked example | Everything | None; reading it is recorded as a view | none |
| Prediction | The Read step | Choose (text or Not sure) and a move or Not sure | assisted |
| Full routine | Nothing but the position and last move | All four steps (each text or Not sure) and a move or Not sure | independent, unless this account already saw the reference, then assisted |

- An attempt is started with a help level (full questions, short cues, or no prompts) and committed once. Starting another attempt on the same position abandons the open one.
- The reference (accepted moves, line, step reasoning, summary) is returned only by the commit and afterwards by `GET .../reference`, which stays withheld until the account has committed to that position.
- Free text is stored, never graded. After the reveal, the player may save their own comparison per answered step (matched, partly, missed). This is kept apart from the checked move result.
- Progress shows counts only: example views, committed responses, independent checked answers, and the last result. There is no score.

## API

All under `/api/training/thinking-practice`. The catalog is readable when logged out; everything else requires the connected account, and every write requires the same local origin.

| Method and path | Purpose |
|---|---|
| `GET /` | Routine, themes, positions; worked examples include their reference |
| `GET /progress` | The account's practice counts |
| `POST /positions/{key}/views` | Record reading a worked example |
| `POST /positions/{key}/attempts` | Start an attempt: `{"helpLevel": "full" \| "cues" \| "none"}` |
| `POST /attempts/{id}/response` | Commit: `{"answers": {"read": {"text": "...", "notSure": false}, ...}, "move": "e2e4", "moveNotSure": false}` |
| `GET /positions/{key}/reference` | The reference, once committed |
| `POST /attempts/{id}/self-assessment` | `{"assessments": {"read": "matched"}}` |

New error codes: `practice_position_not_found`, `practice_wrong_stage`, `practice_reference_withheld`, `practice_not_committed`. Attempts reuse `attempt_not_found`, `attempt_finished`, `illegal_training_move`, and `invalid_training_request`.

## Storage

Migration `V27__training_thinking_practice.sql` adds `training_thinking_attempt`, `training_thinking_answer`, and `training_thinking_example_view`. Each answer is at most 1,000 characters. Nothing here reads or writes Puzzle attempts, Puzzle or Own Puzzle performance, or guided-course progress; `ThinkingPracticePersistenceTest` checks those tables stay unchanged.

## Tests

- `ThinkingPracticeContentTest`: 12 positions covering every theme at every stage, provenance, what each stage shows before a response, legality of every last move, accepted move, and line, and refusal of illegal content.
- `ThinkingPracticePersistenceTest`: commit-once, reference withholding, independent versus assisted results, other accounts, stale and unknown attempts, illegal moves, misshapen answers, self-assessment, a restart, and the untouched Puzzle and course tables.
- `ThinkingPracticeControllerTest`: the anonymous catalog leaks no withheld reference, cross-origin and disconnected requests are refused before any action, malformed bodies are rejected, and outcomes map to safe errors.
