-- Openings Puzzles left Training (owner decision of 2026-12-27, docs/specs/openings-puzzles.md). Its
-- index and the record of which Puzzle was started from which package go; the attempts themselves stay
-- in training_puzzle_attempt, so the Training Lists do not change.
DROP TABLE training_openings_puzzle_attempt;
DROP TABLE training_openings_puzzle_member;
DROP TABLE training_openings_puzzle_count;
DROP TABLE training_openings_puzzle_index_state;

-- The feature's own rating goes with it. SQLite changes a CHECK only by building the table again
-- (migration V62). A range that was stored only for it stays until the owner removes unused Puzzles.
CREATE TABLE training_feature_rating_new (
    feature TEXT PRIMARY KEY CHECK (feature IN (
        'tactic_patterns', 'variation_puzzles', 'puzzles', 'woodpecker')),
    rating INTEGER CHECK (rating BETWEEN 400 AND 3200),
    low_rating INTEGER CHECK (low_rating BETWEEN 100 AND 3900),
    high_rating INTEGER CHECK (high_rating BETWEEN 200 AND 4000),
    CHECK ((low_rating IS NULL) = (high_rating IS NULL)),
    CHECK (low_rating IS NULL OR low_rating < high_rating)
) WITHOUT ROWID;
INSERT INTO training_feature_rating_new (feature, rating, low_rating, high_rating)
SELECT feature, rating, low_rating, high_rating FROM training_feature_rating
WHERE feature <> 'openings_puzzles';
DROP TABLE training_feature_rating;
ALTER TABLE training_feature_rating_new RENAME TO training_feature_rating;
