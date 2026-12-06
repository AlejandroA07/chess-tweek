# Repertoire trainer core (Stage 12, Part 12a)

Owner decisions, 2026-12-06: the twelve recorded under Stage 12 in `docs/planning/03-delivery-plan.md`, plus three follow-ups:

- **Engine strength:** the benchmarked deep node budget (about three seconds a search, the same as the Game Review and the playthrough) rather than a fixed depth 22.
- **Sessions:** due positions first, then new lines from the start; a session ends after 20 answers or when the owner stops it.
- **Fixed moves:** each repertoire holds the owner's fixed moves in SAN, one per own move from the standard start. The London System has `d4,Bf4` and the Caro-Kann Defense `c6,d5`; a repertoire made from the explorer has none.

Part 12a is the backend and API; Part 12b is the page.

## Storage (migration V34)

- `training_repertoire.fixed_moves`: the fixed moves. The migration sets them on the existing starting repertoires (matched by name, colour, and start moves); new accounts get them when the starting repertoires are created.
- `training_repertoire_session`: the session's stage (`your_move`, `replay`, `pending`, `finished`), the line from the repertoire's start, the saved move expected, Stockfish's preferred move when one was offered, and the counts (answered, right first time, new positions).
- `training_repertoire_session_retry`: a position answered wrong comes back in the session after three more answers.
- `training_repertoire_answer`: each answer, for the summary and for playing on through positions already answered right in the session.
- `training_repertoire_progress`: spaced repetition per position where the owner is to move: streak, last day it went up, when it is due, right and wrong totals, and the first line that reached it.
- Foreign keys are not enforced in this database, so deleting a repertoire deletes its sessions, retries, answers, and progress explicitly (tested).

## Rules (`RepertoireTrainerService`)

- **The owner's move:** the saved move. With none saved, the repertoire's fixed move for that turn when it is legal, otherwise Stockfish's best move at the deep budget. Engine output is untrusted: a move that is not legal is not saved. The move is saved as an ordinary repertoire move, so the Repertoires viewer shows what was learned.
- **The opponent's move:** the explorer (Lichess Rapid, 1600 and 1800 groups, the owner's token, cached) is asked for the position. If fewer games than the repertoire's coverage target reach it, or no reply reaches the target, the line ends. Otherwise one of the five most played replies that reach the target is chosen at random, weighted by games, checked for legality, and saved.
- **Lines:** a session starts each line with a retry whose turn came, then a position due again (one the repertoire no longer reaches is forgotten), then the repertoire's start. In a line, a position already answered right in the session is played on without asking again. A session ends after 20 answers; a line that cannot start anything after 12 tries ends the session.
- **A right first answer** adds one to the streak, at most once a day, and sets the next due date by streak: 1, 3, 7, 14, then 30 days. Five make the position learned.
- **A wrong answer** sets the streak to zero, makes the position due the next day, and adds a retry three answers later. The answer shows the right move, Stockfish's scores (from the owner's side) after the played move and after the right one, and the note after the right move (or else the position's note). The owner then plays the right move (`replay`); that move does not count again.
- **A better move** (decision 11): when Stockfish's best move at the deep budget beats the saved move by 30 centipawns or more, the answer offers it. Accepting it replaces the saved move, removes the moves only the old one led to, and resets the position's progress.
- **Waiting:** when Stockfish is busy, missing its benchmark, or unavailable, or Lichess is rate-limited or unreachable, the session stays `pending` and the answer names the problem (with the wait for a rate limit); `proceed` tries again.
- Engine and Lichess work runs outside any transaction. Each session is handled one request at a time.

The training module never reaches the engine: `RepertoireTrainer.Engine` is passed in, and `composition.repertoire.TrainerEngine` implements it with the game-review module's public `PositionAnalysis` (`ArchitectureTest` passes).

## API

Responses are `no-store`. Writes are same-origin and validate their input before the session check. Every query is scoped to the connected account. The Lichess token is used on the server only (tested that it is absent from the response).

| Method and path | Purpose |
|---|---|
| `POST /api/repertoires/{id}/training` | Start a session (201) |
| `GET /api/repertoire-training/{sessionId}` | The session as it stands |
| `POST /api/repertoire-training/{sessionId}/answer` | `{uci}`: check the owner's move |
| `POST /api/repertoire-training/{sessionId}/proceed` | Take a waiting session on |
| `POST /api/repertoire-training/{sessionId}/better-move` | `{uci}`: accept Stockfish's preferred move |
| `POST /api/repertoire-training/{sessionId}/stop` | End the session |
| `GET /api/repertoire-training/{sessionId}/summary` | Answers, right first time, new positions, learned and known positions, the five weakest |

Error codes: `repertoire_session_not_found` (404), `repertoire_session_finished`, `repertoire_session_stale`, `no_better_move` (409), `illegal_training_move`, `invalid_training_request` (400), plus the shared session codes. A waiting session is a normal answer with `problem`: `engine_no_profile`, `engine_profile_outdated`, `engine_busy`, `engine_unavailable`, `engine_failed`, `lichess_rate_limited`, `lichess_unavailable`.

## Coverage in the summary (decision 12)

The summary gives accuracy, the learned count out of the positions met, new positions, and the weakest positions. Coverage comes from the repertoire's existing coverage check, which the trainer's saved moves feed. The page (12b) offers it from the summary, because a full check can take up to 25 seconds.

## Security checklist

- Authorization: every endpoint needs the connected session. Sessions, retries, and answers are reached only through a session the account owns, and progress only through a repertoire it owns (cross-account tested).
- Input: ids and UCI are pattern-checked before the session; moves are replayed for legality.
- Upstream: the explorer's replies and Stockfish's moves are checked for legality before they are saved.
- Secrets: the token never leaves the server.
- Nothing new: no dependency, file path, command, or redirect.

## Checks

- `RepertoireTrainerServiceTest`: fixed moves, then Stockfish's best saved; the five most played replies by weight; a mistake's feedback, replay, retry, and due date; a better move replaced; five different days to learn, and a mistake undoing it; a session ending with its summary; waiting for Lichess and for Stockfish; account scoping and deletion.
- `RepertoireTrainerControllerTest`: routes, token kept on the server, same-origin writes, validation, every refusal code, and a disconnected session.
- Not yet checked live: the page (12b), and the owner's real Lichess and Stockfish.
