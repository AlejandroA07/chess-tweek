-- Stage 11 (owner decisions, 2026-12-05): opening repertoires.
--
-- A repertoire is a named set of prepared moves for one colour from a start position, written as
-- the moves from the standard start (UCI, comma-separated; empty means the standard start). Its
-- moves are stored per position, so a move order that reaches a position already in the
-- repertoire meets the same prepared moves: transpositions need nothing extra. The owner prepares
-- one move in each position where the repertoire's colour is to move, and any number of replies
-- where the other side is.
--
-- Notes are not stored here: a repertoire position shows the shared per-position opening note
-- (training_opening_note), the same one the explorer shows.
CREATE TABLE training_repertoire (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 32),
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
    color TEXT NOT NULL CHECK (color IN ('white', 'black')),
    start_moves TEXT NOT NULL CHECK (length(start_moves) <= 400),
    coverage_target INTEGER NOT NULL CHECK (coverage_target BETWEEN 1 AND 100000000),
    created_at_ms INTEGER NOT NULL CHECK (created_at_ms >= 0),
    updated_at_ms INTEGER NOT NULL CHECK (updated_at_ms >= 0),
    UNIQUE (account_id, name)
);

CREATE INDEX training_repertoire_account ON training_repertoire (account_id, id);

-- One prepared move: from a position (its explorer key), the move, and the position it reaches.
-- The ordinal keeps the order moves were added, so the first reply stays the main line.
CREATE TABLE training_repertoire_move (
    repertoire_id INTEGER NOT NULL REFERENCES training_repertoire (id) ON DELETE CASCADE,
    position_key TEXT NOT NULL CHECK (length(position_key) BETWEEN 20 AND 100),
    uci TEXT NOT NULL CHECK (length(uci) BETWEEN 4 AND 5),
    san TEXT NOT NULL CHECK (length(san) BETWEEN 2 AND 10),
    child_key TEXT NOT NULL CHECK (length(child_key) BETWEEN 20 AND 100),
    child_fen TEXT NOT NULL CHECK (length(child_fen) BETWEEN 20 AND 100),
    ordinal INTEGER NOT NULL CHECK (ordinal >= 0),
    PRIMARY KEY (repertoire_id, position_key, uci)
) WITHOUT ROWID;

-- The starting repertoires (London System and Caro-Kann Defense) are created once per account;
-- a row here means they were, so deleting them never brings them back.
CREATE TABLE training_repertoire_seeded (
    account_id TEXT PRIMARY KEY CHECK (length(account_id) BETWEEN 1 AND 32),
    seeded_at_ms INTEGER NOT NULL CHECK (seeded_at_ms >= 0)
) WITHOUT ROWID;
