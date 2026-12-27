-- Openings Puzzles and Woodpecker's Opening set follow the owner's opening cards
-- (docs/specs/my-openings.md, owner decision of 2026-12-27).

-- The side the owner plays in the opening. NULL: the owner has not chosen, and the app takes the side
-- that makes the opening's last move.
ALTER TABLE training_opening_card ADD COLUMN side TEXT CHECK (side IN ('white', 'black'));

-- The index of Openings Puzzles holds every opening and variation of the library, so a new card has its
-- Puzzles at once. white is 1 when White is to move. The index is derived, and the first start builds it.
DROP TABLE training_openings_puzzle_member;
CREATE TABLE training_openings_puzzle_member (
    variation_key TEXT NOT NULL CHECK (length(variation_key) BETWEEN 1 AND 120),
    white INTEGER NOT NULL CHECK (white IN (0, 1)),
    phase TEXT NOT NULL CHECK (phase IN ('opening', 'middlegame')),
    rating INTEGER NOT NULL,
    puzzle_id INTEGER NOT NULL,
    PRIMARY KEY (variation_key, white, phase, rating, puzzle_id)
) WITHOUT ROWID;

DROP TABLE training_openings_puzzle_count;
CREATE TABLE training_openings_puzzle_count (
    variation_key TEXT NOT NULL CHECK (length(variation_key) BETWEEN 1 AND 120),
    white INTEGER NOT NULL CHECK (white IN (0, 1)),
    phase TEXT NOT NULL CHECK (phase IN ('opening', 'middlegame')),
    puzzle_count INTEGER NOT NULL CHECK (puzzle_count >= 1),
    PRIMARY KEY (variation_key, white, phase)
) WITHOUT ROWID;

DROP TABLE training_openings_puzzle_index_state;
CREATE TABLE training_openings_puzzle_index_state (
    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
    rules_version INTEGER NOT NULL CHECK (rules_version >= 1),
    low_rating INTEGER NOT NULL,
    high_rating INTEGER NOT NULL,
    built_at_ms INTEGER NOT NULL CHECK (built_at_ms >= 0)
);

-- A Woodpecker Puzzle is picked for an opening's name, no longer for a key of the two built-in ones.
UPDATE training_woodpecker_puzzle SET picked_for = 'London System' WHERE picked_for = 'london';
UPDATE training_woodpecker_puzzle SET picked_for = 'Caro-Kann Defense' WHERE picked_for = 'caro-kann';

-- The results and fixed moves of the repertoire trainer that my-repertoires.md, rule 10, replaced.
DROP TABLE training_repertoire_session_retry;
DROP TABLE training_repertoire_answer;
DROP TABLE training_repertoire_session;
DROP TABLE training_repertoire_progress;
ALTER TABLE training_repertoire DROP COLUMN fixed_moves;
