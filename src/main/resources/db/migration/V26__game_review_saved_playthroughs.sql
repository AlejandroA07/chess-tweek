-- Stage 10 Part 5d (owner decision, 2026-12-01): a playthrough with Stockfish is discarded unless
-- the owner saves it to Games. A saved playthrough is the line shown on the board: its start
-- position, the side the owner played, and each move with Stockfish's judgement or the other
-- side's reply, kept as validated JSON. It is not a catalog game: it is not analyzed again, and it
-- counts in no game statistics and creates no Own Puzzles.
CREATE TABLE game_saved_playthrough (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 32),
    title TEXT CHECK (title IS NULL OR length(title) BETWEEN 1 AND 120),
    start_fen TEXT NOT NULL CHECK (length(start_fen) BETWEEN 20 AND 100),
    owner_side TEXT NOT NULL CHECK (owner_side IN ('white', 'black')),
    plies INTEGER NOT NULL CHECK (plies BETWEEN 1 AND 400),
    inaccuracies INTEGER NOT NULL CHECK (inaccuracies >= 0),
    mistakes INTEGER NOT NULL CHECK (mistakes >= 0),
    blunders INTEGER NOT NULL CHECK (blunders >= 0),
    moves_json TEXT NOT NULL CHECK (length(moves_json) <= 4000000),
    saved_at_ms INTEGER NOT NULL CHECK (saved_at_ms >= 0)
);

CREATE INDEX game_saved_playthrough_account ON game_saved_playthrough (account_id, saved_at_ms DESC, id DESC);
