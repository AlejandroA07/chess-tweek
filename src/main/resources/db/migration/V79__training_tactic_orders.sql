-- Tactical recognition (docs/specs/tactical-recognition.md, owner decisions of 2026-12-31): ratings are
-- chosen in steps of 50 in place of 200, or all together, and a set has one of three orders.
--
-- A set of a 200-point step has no step to go to, so the sets start again; attempts and Training Lists are
-- untouched. The members and sizes are derived data, which the first start after this migration rebuilds.
DROP TABLE training_tactic_set_item;
DROP TABLE training_tactic_set;
DROP TABLE training_tactic_member;
DROP TABLE training_tactic_size;

-- band is the lower bound of a 50-point step. The rating is as of the last rebuild.
CREATE TABLE training_tactic_member (
    motif TEXT NOT NULL CHECK (length(motif) BETWEEN 3 AND 20),
    band INTEGER NOT NULL CHECK (band BETWEEN 100 AND 3950),
    first_choice TEXT NOT NULL,
    second_choice TEXT NOT NULL,
    puzzle_id INTEGER NOT NULL CHECK (puzzle_id >= 1),
    pieces INTEGER NOT NULL CHECK (pieces BETWEEN 2 AND 32),
    plies INTEGER NOT NULL CHECK (plies >= 1),
    rating INTEGER NOT NULL,
    PRIMARY KEY (motif, band, first_choice, second_choice, puzzle_id)
) WITHOUT ROWID;

CREATE TABLE training_tactic_size (
    motif TEXT NOT NULL,
    band INTEGER NOT NULL,
    first_choice TEXT NOT NULL,
    second_choice TEXT NOT NULL,
    puzzle_count INTEGER NOT NULL CHECK (puzzle_count >= 1),
    PRIMARY KEY (motif, band, first_choice, second_choice)
) WITHOUT ROWID;

-- The account's present set for each choice and order; '' is mixed, and band 0 is every rating.
CREATE TABLE training_tactic_set (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 32),
    motif TEXT NOT NULL CHECK (length(motif) BETWEEN 3 AND 20),
    first_choice TEXT NOT NULL CHECK (length(first_choice) <= 20),
    second_choice TEXT NOT NULL CHECK (length(second_choice) <= 20),
    band INTEGER NOT NULL CHECK (band = 0 OR band BETWEEN 100 AND 3950),
    play_order TEXT NOT NULL CHECK (play_order IN ('rating', 'pieces', 'random')),
    number INTEGER NOT NULL CHECK (number >= 1),
    created_at_ms INTEGER NOT NULL CHECK (created_at_ms >= 0),
    UNIQUE (account_id, motif, first_choice, second_choice, band, play_order)
);

-- attempt_id is the attempt that started the Puzzle, and NULL until then.
CREATE TABLE training_tactic_set_item (
    set_id INTEGER NOT NULL REFERENCES training_tactic_set (id) ON DELETE CASCADE,
    position INTEGER NOT NULL CHECK (position BETWEEN 1 AND 20),
    puzzle_id INTEGER NOT NULL CHECK (puzzle_id >= 1),
    attempt_id INTEGER CHECK (attempt_id >= 1),
    PRIMARY KEY (set_id, position)
) WITHOUT ROWID;
