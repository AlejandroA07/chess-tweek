-- Openings Puzzles Part 1 (docs/planning/14-openings-puzzles.md, owner decisions 2026-12-10):
-- London System and Caro-Kann Defense library Puzzles by variation, in an Opening, a Middlegame,
-- and an Endgame package each, with the owner's progress per package.
--
-- The member and count tables are derived data, rebuilt after every Puzzle import and, at startup,
-- whenever the index state below differs from the application's rules (rules version, rating
-- range, own-card threshold). Selection always joins training_puzzle_current, so a Puzzle removed
-- by a later import is never served. This migration only creates the tables; the first start
-- builds the index.
CREATE TABLE training_openings_puzzle_member (
    variation_key TEXT NOT NULL CHECK (length(variation_key) BETWEEN 1 AND 120),
    phase TEXT NOT NULL CHECK (phase IN ('opening', 'middlegame', 'endgame')),
    rating INTEGER NOT NULL,
    puzzle_id INTEGER NOT NULL,
    PRIMARY KEY (variation_key, phase, rating, puzzle_id)
) WITHOUT ROWID;

CREATE TABLE training_openings_puzzle_count (
    variation_key TEXT NOT NULL CHECK (length(variation_key) BETWEEN 1 AND 120),
    phase TEXT NOT NULL CHECK (phase IN ('opening', 'middlegame', 'endgame')),
    puzzle_count INTEGER NOT NULL CHECK (puzzle_count >= 1),
    PRIMARY KEY (variation_key, phase)
) WITHOUT ROWID;

-- The rules the index was last built with. No row means never built.
CREATE TABLE training_openings_puzzle_index_state (
    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
    rules_version INTEGER NOT NULL CHECK (rules_version >= 1),
    low_rating INTEGER NOT NULL,
    high_rating INTEGER NOT NULL,
    min_own_card INTEGER NOT NULL,
    built_at_ms INTEGER NOT NULL CHECK (built_at_ms >= 0)
);

-- The Puzzles of a package the account has started. attempt_id is the latest attempt started from
-- the package; once that attempt is completed, its result is kept in first_result and never
-- changes again until the package is restarted. A Puzzle is done when first_result is set.
-- 'clean' is solved on the first try with no hint and no wrong move, 'helped' solved after a hint
-- or a wrong move, and 'failed' finished with Show solution.
CREATE TABLE training_openings_puzzle_progress (
    account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 32),
    variation_key TEXT NOT NULL CHECK (length(variation_key) BETWEEN 1 AND 120),
    phase TEXT NOT NULL CHECK (phase IN ('opening', 'middlegame', 'endgame')),
    puzzle_id INTEGER NOT NULL REFERENCES training_puzzle(id) ON DELETE RESTRICT,
    attempt_id INTEGER NOT NULL CHECK (attempt_id >= 1),
    first_result TEXT CHECK (first_result IS NULL OR first_result IN ('clean', 'helped', 'failed')),
    started_at_ms INTEGER NOT NULL CHECK (started_at_ms >= 0),
    finished_at_ms INTEGER CHECK (finished_at_ms IS NULL OR finished_at_ms >= 0),
    CHECK ((first_result IS NULL) = (finished_at_ms IS NULL)),
    PRIMARY KEY (account_id, variation_key, phase, puzzle_id)
) WITHOUT ROWID;
