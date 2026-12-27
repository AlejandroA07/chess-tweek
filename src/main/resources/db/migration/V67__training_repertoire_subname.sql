-- The owner builds a repertoire on the board (docs/specs/my-repertoires.md, 2026-12-27). It is named
-- after the opening its moves reach, so two repertoires may share a name when the owner's subname
-- tells them apart, and it has a note. SQLite cannot change a table's UNIQUE rule, so the table is
-- made again. Dropping the old one also empties the tables that belong to it (ON DELETE CASCADE),
-- so their rows are set aside first and put back.
CREATE TABLE training_repertoire_new (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 32),
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 160),
    subname TEXT NOT NULL DEFAULT '' CHECK (length(subname) <= 80),
    note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 4000),
    color TEXT NOT NULL CHECK (color IN ('white', 'black')),
    start_moves TEXT NOT NULL CHECK (length(start_moves) <= 400),
    fixed_moves TEXT NOT NULL DEFAULT '' CHECK (length(fixed_moves) <= 200),
    coverage_target INTEGER NOT NULL CHECK (coverage_target BETWEEN 1 AND 100000000),
    created_at_ms INTEGER NOT NULL CHECK (created_at_ms >= 0),
    updated_at_ms INTEGER NOT NULL CHECK (updated_at_ms >= 0),
    UNIQUE (account_id, name, subname)
);

INSERT INTO training_repertoire_new
    (id, account_id, name, color, start_moves, fixed_moves, coverage_target, created_at_ms, updated_at_ms)
SELECT id, account_id, name, color, start_moves, fixed_moves, coverage_target, created_at_ms, updated_at_ms
FROM training_repertoire;

CREATE TABLE keep_repertoire_move AS SELECT * FROM training_repertoire_move;
CREATE TABLE keep_repertoire_progress AS SELECT * FROM training_repertoire_progress;
CREATE TABLE keep_repertoire_session AS SELECT * FROM training_repertoire_session;
CREATE TABLE keep_repertoire_retry AS SELECT * FROM training_repertoire_session_retry;
CREATE TABLE keep_repertoire_answer AS SELECT * FROM training_repertoire_answer;

DELETE FROM training_repertoire_answer;
DELETE FROM training_repertoire_session_retry;
DELETE FROM training_repertoire_session;
DELETE FROM training_repertoire_progress;
DELETE FROM training_repertoire_move;
DROP TABLE training_repertoire;
ALTER TABLE training_repertoire_new RENAME TO training_repertoire;
CREATE INDEX training_repertoire_account ON training_repertoire (account_id, id);

INSERT INTO training_repertoire_move SELECT * FROM keep_repertoire_move;
INSERT INTO training_repertoire_progress SELECT * FROM keep_repertoire_progress;
INSERT INTO training_repertoire_session SELECT * FROM keep_repertoire_session;
INSERT INTO training_repertoire_session_retry SELECT * FROM keep_repertoire_retry;
INSERT INTO training_repertoire_answer SELECT * FROM keep_repertoire_answer;

DROP TABLE keep_repertoire_answer;
DROP TABLE keep_repertoire_retry;
DROP TABLE keep_repertoire_session;
DROP TABLE keep_repertoire_progress;
DROP TABLE keep_repertoire_move;
