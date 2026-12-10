-- Openings Puzzles review fixes (docs/dev/2026-12-10-openings-puzzles-index.md), after V39 had
-- already been applied to the owner's database: progress is read from the attempts started from
-- each package instead of one copied result per Puzzle, and the index state records the catalogue.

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

-- Keep the attempts the V39 progress rows already name; their results are read from them.
INSERT OR IGNORE INTO training_openings_puzzle_attempt (attempt_id, account_id, variation_key, phase, puzzle_id)
SELECT p.attempt_id, p.account_id, p.variation_key, p.phase, p.puzzle_id
FROM training_openings_puzzle_progress p
JOIN training_puzzle_attempt a ON a.id = p.attempt_id AND a.account_id = p.account_id;

DROP TABLE training_openings_puzzle_progress;

-- Seeks a Puzzle's package from attempt rows, which name the Puzzle but not its rating.
CREATE INDEX training_openings_puzzle_member_puzzle
    ON training_openings_puzzle_member (variation_key, phase, puzzle_id);

-- The index state now also records the catalogue (the London tags and the Caro-Kann family), so a
-- catalogue change rebuilds the index. The state is derived; with no row the next start rebuilds.
DROP TABLE training_openings_puzzle_index_state;

CREATE TABLE training_openings_puzzle_index_state (
    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
    rules_version INTEGER NOT NULL CHECK (rules_version >= 1),
    low_rating INTEGER NOT NULL,
    high_rating INTEGER NOT NULL,
    catalogue TEXT NOT NULL CHECK (length(catalogue) BETWEEN 1 AND 1000),
    built_at_ms INTEGER NOT NULL CHECK (built_at_ms >= 0)
);
