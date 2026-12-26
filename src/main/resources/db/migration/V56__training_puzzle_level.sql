-- The library's automatic level (docs/specs/puzzle-library-filter.md, decision 8, 2026-12-26).
--
-- The Lichess puzzle rating the library follows: the best one seen and the last one read, both NULL
-- until Lichess gave one. A library whose filter was already chosen keeps it until the owner turns
-- the automatic level on.
CREATE TABLE training_puzzle_level (
    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
    automatic INTEGER NOT NULL CHECK (automatic IN (0, 1)),
    best_rating INTEGER CHECK (best_rating BETWEEN 0 AND 5000),
    current_rating INTEGER CHECK (current_rating BETWEEN 0 AND 5000),
    checked_at_ms INTEGER CHECK (checked_at_ms >= 0),
    CHECK ((best_rating IS NULL) = (current_rating IS NULL)),
    CHECK ((best_rating IS NULL) = (checked_at_ms IS NULL)),
    CHECK (best_rating >= current_rating)
);
INSERT INTO training_puzzle_level (singleton, automatic)
SELECT 1, NOT EXISTS (SELECT 1 FROM training_puzzle_library_filter);
