-- Stage 10 Part 4: Lichess Masters games saved after their first download.
--
-- A Masters game never changes, so it is kept without expiry. Only the validated, reduced game is
-- stored as JSON, never the raw PGN. Games are public, not account data, so one table serves every
-- account. At most a bounded number of games is kept, dropping the oldest first.
CREATE TABLE training_masters_game (
    game_id TEXT NOT NULL PRIMARY KEY CHECK (length(game_id) BETWEEN 8 AND 12),
    game_json TEXT NOT NULL CHECK (length(game_json) BETWEEN 2 AND 65536),
    fetched_at_ms INTEGER NOT NULL CHECK (fetched_at_ms >= 0)
) WITHOUT ROWID;

CREATE INDEX training_masters_game_age
    ON training_masters_game (fetched_at_ms, game_id);
