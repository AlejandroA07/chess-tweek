-- Openings Puzzles Part 1 (docs/planning/14-openings-puzzles.md, owner decisions 2026-12-10):
-- London System and Caro-Kann Defense library Puzzles by variation, in an Opening and a
-- Middlegame package each, with the owner's progress per package.
--
-- The member and count tables are derived data, rebuilt after every Puzzle import and, at startup,
-- whenever the index state below differs from the application's rules (rules version, rating
-- range). Selection always joins training_puzzle_current, so a Puzzle removed
-- by a later import is never served. This migration only creates the tables; the first start
-- builds the index.
CREATE TABLE training_openings_puzzle_member (
    variation_key TEXT NOT NULL CHECK (length(variation_key) BETWEEN 1 AND 120),
    phase TEXT NOT NULL CHECK (phase IN ('opening', 'middlegame')),
    rating INTEGER NOT NULL,
    puzzle_id INTEGER NOT NULL,
    PRIMARY KEY (variation_key, phase, rating, puzzle_id)
) WITHOUT ROWID;

CREATE TABLE training_openings_puzzle_count (
    variation_key TEXT NOT NULL CHECK (length(variation_key) BETWEEN 1 AND 120),
    phase TEXT NOT NULL CHECK (phase IN ('opening', 'middlegame')),
    puzzle_count INTEGER NOT NULL CHECK (puzzle_count >= 1),
    PRIMARY KEY (variation_key, phase)
) WITHOUT ROWID;

-- Seeks a Puzzle's package from progress rows, which name the Puzzle but not its rating.
CREATE INDEX training_openings_puzzle_member_puzzle
    ON training_openings_puzzle_member (variation_key, phase, puzzle_id);

-- The rules the index was last built with: the rules version, the rating range, and the
-- catalogue (the London tags and the Caro-Kann family). No row means never built.
CREATE TABLE training_openings_puzzle_index_state (
    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
    rules_version INTEGER NOT NULL CHECK (rules_version >= 1),
    low_rating INTEGER NOT NULL,
    high_rating INTEGER NOT NULL,
    catalogue TEXT NOT NULL CHECK (length(catalogue) BETWEEN 1 AND 1000),
    built_at_ms INTEGER NOT NULL CHECK (built_at_ms >= 0)
);

-- Every attempt the account started from a package. A Puzzle of the package is done once one of
-- its attempts here is completed; its result is the earliest completed one, which never changes
-- ('clean': no wrong move, no hint, no Show solution; 'helped': solved after a hint or a wrong
-- move; 'failed': Show solution). Progress is read from the attempts, so reads never write, and
-- overlapping starts of the same Puzzle cannot lose a result. Restart deletes the package's rows.
CREATE TABLE training_openings_puzzle_attempt (
    attempt_id INTEGER PRIMARY KEY REFERENCES training_puzzle_attempt(id) ON DELETE CASCADE,
    account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 32),
    variation_key TEXT NOT NULL CHECK (length(variation_key) BETWEEN 1 AND 120),
    phase TEXT NOT NULL CHECK (phase IN ('opening', 'middlegame')),
    puzzle_id INTEGER NOT NULL REFERENCES training_puzzle(id) ON DELETE RESTRICT
);

CREATE INDEX training_openings_puzzle_attempt_package
    ON training_openings_puzzle_attempt (account_id, variation_key, phase, puzzle_id);
