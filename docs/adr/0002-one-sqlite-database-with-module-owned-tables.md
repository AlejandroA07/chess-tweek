# One SQLite database with module-owned tables

One SQLite file with Flyway migrations. Each module owns its tables and reaches them only through its own repositories with parameterized Spring JDBC. Information crosses modules through public query and command contracts assembled at the composition root, never by importing another module's repository. External Lichess IDs and account IDs may be copied as scoped values; there is no foreign key across module ownership. OAuth tokens are never database data.

Tables keep their names when their code moves into a business module (ADR 0011), so a prefix names the module that first created a table, not its owner. Moved so far: `practice` owns `training_guided_game`, `training_guided_game_move`, `training_guided_game_attempt`, and `training_guided_game_answer`. `accounts` owns `accounts_profile`, created in its own name. `openings` owns `training_explorer_cache`, `training_masters_game`, `training_opening_note`, `training_study`, `training_study_chapter`, `training_study_position`, `training_wikibooks_page`, and the repertoire tables `training_repertoire`, `training_repertoire_move`, `training_repertoire_seeded`, `training_repertoire_session`, `training_repertoire_session_retry`, `training_repertoire_answer`, and `training_repertoire_progress`. `puzzles` owns every other `training_` table: the Puzzle Library and its full-corpus imports, attempts and performance, Own Puzzles, and the pattern, variation-package, Openings Puzzles, and Fork family indexes (the pattern index keeps the name `training_puzzle_ladder_member` from the removed pattern ladders). `games` owns every `game_review_` table and `game_saved_playthrough`: the game catalog and favorites, Chess.com players, engine profiles, analysis versions and their moves, and the My games position index.

## Considered options

- PostgreSQL or Docker: a service with no need in a single-user local app.
- One generic repository: makes data ownership unenforceable.
- One SQLite file per module: complicates backup and storage caps.

Reopen when concurrent writers or measured query volume exceed SQLite's local single-process envelope.
