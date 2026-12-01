# Playthrough with Stockfish, part 5d: saving to Games

Stage 10 Part 5d lets the owner keep a playthrough (`docs/planning/03-delivery-plan.md`, Stage 10, "Decisions (2026-12-01, owner delegated)"). A playthrough is still discarded by default when it ends. No dependency was added.

## What is saved

- The line on the board when "Save to Games" is pressed: every move from the start position through the end of the shown branch. Each owner move keeps Stockfish's judgement, including the Game Review finding for the coach card. Each reply keeps its source, Masters game count, and evaluation. The theory state is kept after every move.
- Each save is a new entry. A reopened playthrough saves its changes into the same entry ("Save changes").
- A saved playthrough is not a catalog game. It is never analyzed again, counts in no game or My games statistics, and creates no Own Puzzles.

## Storage (migration V26)

`game_saved_playthrough` holds, per account:
- the title (the opening's name, or none), the start FEN, and the side played;
- the number of plies and of inaccuracies, mistakes, and blunders, for the list;
- the checked moves as JSON, and the save time.

An account keeps at most 500. A line holds at most 400 plies.

## Server-side checks (`SavedPlaythroughsController`)

- **The line:** every move is replayed from the start position and must be legal.
- **Owner moves:** a move played when the owner's side is to move must carry a judgement with:
  - allowlisted label and mate event;
  - a loss from 0 to 100 points;
  - expected scores from 0 to 2000;
  - bounded scores;
  - engine lines of at most 8 well-formed moves;
  - a score and an answer line exactly when the game goes on;
  - a Game Review finding for that move and position, with the same label and at most 40,000 characters as JSON.
- **Reply moves:** every other move must carry a reply with an allowlisted source, a Masters game count only for Masters, and a bounded evaluation.
- **What is stored:** only the checked fields are re-serialized. SAN, positions, and anything else the browser sends are dropped.
- **On opening:** SAN, positions, engine-line notation, and game endings are rebuilt by replaying the moves. Only the numbers, labels, and the finding come from storage. A stored line that no longer replays is reported as not found.

## Endpoints

- `GET /api/playthroughs`: the account's saved playthroughs, newest first.
- `POST /api/playthroughs`: saves a line and answers `201 {id}`. A full list answers `409 too_many_playthroughs`.
- `GET /api/playthroughs/{id}`: the summary and the rebuilt moves.
- `PUT /api/playthroughs/{id}`: replaces the line.
- `DELETE /api/playthroughs/{id}`: answers `204`.
- An unknown id answers `404 playthrough_not_found`. An invalid line answers `400 invalid_training_request`, checked before the session.

## Interface

- **The playthrough:**
  - "Save to Games" and "Save changes", with a line saying the shown line is saved or differs.
  - Failures are alerts with "Try again".
  - Engine lines are sent as moves only.
- **Games:** a "Saved playthroughs" panel after the game library. Each entry is a link with its summary, and Delete confirms inline.
- **Reopening:** `#/openings/playthrough/{id}` opens the saved line with "Back to Games". The board is at its last move, with every verdict, coach card, and evaluation restored. Opening it asks Stockfish nothing until the owner moves.
- The rules are in `docs/app-material/DESIGN.md`, "Playthrough view".

## Tests

- `SavedPlaythroughsPersistenceTest` (real database): saving, listing, opening, replacing, and deleting per account across a restart; the 500-playthrough limit; a bad account id.
- `SavedPlaythroughsControllerTest`:
  - a valid line saved with only checked fields, then opened with rebuilt notation, replaced, deleted, and not found;
  - invalid lines refused before the session: none, a bad title, an illegal move, a missing judgement, a reply on the owner's turn, a finding for another move, mismatched labels, and an unknown label;
  - the same-origin check.
- `playthroughTree.test.ts`: the saved line runs through the end of the shown branch, and it restores to the same line.
- `Playthrough.test.tsx`: saving with moves-only engine lines, saving changes, and a full list.
- `SavedPlaythroughs.test.tsx`: routes; the Games list with confirmed delete and focus; reopening with verdicts and no Stockfish request; a deleted playthrough.
- `DatabaseFoundationTest`: 26 migrations. The Games tests now answer the playthrough list request.

## Security checklist

- **Authorization:** every endpoint needs a connected session, and every query is scoped to the account.
- **Request forgery:** writes are same-origin.
- **Input:** the line is replayed and every field is bounded and allowlisted before the session check. Only checked fields are stored, and the notation is rebuilt on reading. All SQL is parameterized.
- **Output:** fixed labels, numbers, and server-built notation, parsed strictly in the interface.
- **Not applicable:** outbound requests, uploads, redirects, secrets, new dependencies, and CI changes.

## Not checked live

The owner has not saved or reopened a playthrough in the running app yet.
