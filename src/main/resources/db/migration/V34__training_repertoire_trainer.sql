-- Stage 12 (owner decisions, 2026-12-06): the repertoire trainer.
--
-- The trainer fills a repertoire as it drills it: where the owner is to move and nothing is saved,
-- it saves the repertoire's fixed move (if one applies and is legal) or Stockfish's best move;
-- where the opponent is to move, it plays one of the five most played Lichess Rapid 1600-1999
-- replies, weighted by how often each is played, and saves it too. Those moves are ordinary
-- training_repertoire_move rows, so the Repertoires viewer shows what was learned.

-- The owner's fixed moves, in SAN, one per own move from the standard start (comma-separated):
-- the opening's identity, played whenever legal before Stockfish decides. The starting
-- repertoires get theirs here; a repertoire made from the explorer has none.
ALTER TABLE training_repertoire
    ADD COLUMN fixed_moves TEXT NOT NULL DEFAULT '' CHECK (length(fixed_moves) <= 200);

UPDATE training_repertoire SET fixed_moves = 'd4,Bf4'
    WHERE name = 'London System' AND color = 'white' AND start_moves = '';
UPDATE training_repertoire SET fixed_moves = 'c6,d5'
    WHERE name = 'Caro-Kann Defense' AND color = 'black' AND start_moves = 'e2e4';

-- One drill session. The line is the moves (UCI, comma-separated) from the repertoire's start to
-- the shown position. stage says what the session waits for: the owner's move (expected_uci is
-- the saved move), the owner's replay of the right move after a mistake, the trainer's next step
-- (the owner's move to find, or the opponent's reply to choose), or nothing (finished).
CREATE TABLE training_repertoire_session (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 32),
    repertoire_id INTEGER NOT NULL REFERENCES training_repertoire (id) ON DELETE CASCADE,
    stage TEXT NOT NULL CHECK (stage IN ('your_move', 'replay', 'pending', 'finished')),
    line TEXT NOT NULL CHECK (length(line) <= 1400),
    expected_uci TEXT CHECK (expected_uci IS NULL OR length(expected_uci) BETWEEN 4 AND 5),
    -- Stockfish's preferred move at the shown position, when the last answer's feedback offered it.
    better_uci TEXT CHECK (better_uci IS NULL OR length(better_uci) BETWEEN 4 AND 5),
    answered INTEGER NOT NULL DEFAULT 0 CHECK (answered >= 0),
    right_first INTEGER NOT NULL DEFAULT 0 CHECK (right_first >= 0),
    new_positions INTEGER NOT NULL DEFAULT 0 CHECK (new_positions >= 0),
    started_at_ms INTEGER NOT NULL CHECK (started_at_ms >= 0),
    updated_at_ms INTEGER NOT NULL CHECK (updated_at_ms >= 0)
);

CREATE INDEX training_repertoire_session_account ON training_repertoire_session (account_id, id);

-- Positions answered wrong in a session come back in it once a few other answers were given.
CREATE TABLE training_repertoire_session_retry (
    session_id INTEGER NOT NULL REFERENCES training_repertoire_session (id) ON DELETE CASCADE,
    position_key TEXT NOT NULL CHECK (length(position_key) BETWEEN 20 AND 100),
    line TEXT NOT NULL CHECK (length(line) <= 1400),
    after_answers INTEGER NOT NULL CHECK (after_answers >= 0),
    PRIMARY KEY (session_id, position_key)
) WITHOUT ROWID;

-- Each position the owner answered in a session, for its summary.
CREATE TABLE training_repertoire_answer (
    session_id INTEGER NOT NULL REFERENCES training_repertoire_session (id) ON DELETE CASCADE,
    ordinal INTEGER NOT NULL CHECK (ordinal >= 0),
    position_key TEXT NOT NULL CHECK (length(position_key) BETWEEN 20 AND 100),
    right_first INTEGER NOT NULL CHECK (right_first IN (0, 1)),
    PRIMARY KEY (session_id, ordinal)
) WITHOUT ROWID;

-- Spaced repetition per position where the owner is to move. streak counts right first answers
-- in a row, at most one per day (last_right_day, days since 1970-01-01 UTC); five make the
-- position learned, and a mistake sets it back to zero. due_at_ms is when it should come back;
-- line is the first move order the trainer reached it by, to bring it back.
CREATE TABLE training_repertoire_progress (
    repertoire_id INTEGER NOT NULL REFERENCES training_repertoire (id) ON DELETE CASCADE,
    position_key TEXT NOT NULL CHECK (length(position_key) BETWEEN 20 AND 100),
    line TEXT NOT NULL CHECK (length(line) <= 1400),
    streak INTEGER NOT NULL DEFAULT 0 CHECK (streak >= 0),
    last_right_day INTEGER,
    due_at_ms INTEGER NOT NULL CHECK (due_at_ms >= 0),
    right_total INTEGER NOT NULL DEFAULT 0 CHECK (right_total >= 0),
    wrong_total INTEGER NOT NULL DEFAULT 0 CHECK (wrong_total >= 0),
    PRIMARY KEY (repertoire_id, position_key)
) WITHOUT ROWID;

CREATE INDEX training_repertoire_progress_due ON training_repertoire_progress (repertoire_id, due_at_ms);
