-- A rating for one feature (docs/specs/player-rating.md, decision 1, 2026-12-26).
--
-- rating is the one the owner set for the feature, NULL while it follows the app's rating. low_rating
-- (inclusive) and high_rating (exclusive) are the range its packages were built with, NULL for the
-- library's own range; they differ from the rating's range until the library has been stored for it.
-- The features repeat com.chesstweek.puzzles.api.PuzzleFeature.
CREATE TABLE training_feature_rating (
    feature TEXT PRIMARY KEY CHECK (feature IN (
        'tactic_patterns', 'openings_puzzles', 'variation_puzzles', 'puzzles')),
    rating INTEGER CHECK (rating BETWEEN 400 AND 3200),
    low_rating INTEGER CHECK (low_rating BETWEEN 100 AND 3900),
    high_rating INTEGER CHECK (high_rating BETWEEN 200 AND 4000),
    CHECK ((low_rating IS NULL) = (high_rating IS NULL)),
    CHECK (low_rating IS NULL OR low_rating < high_rating)
) WITHOUT ROWID;
INSERT INTO training_feature_rating (feature)
VALUES ('tactic_patterns'), ('openings_puzzles'), ('variation_puzzles'), ('puzzles');

-- The ranges stored for those features besides the library's own, such as '1100-1400 1700-2000'.
ALTER TABLE training_puzzle_library_filter ADD COLUMN extra_ranges TEXT NOT NULL DEFAULT '';
ALTER TABLE training_puzzle_corpus_import ADD COLUMN filter_extra_ranges TEXT NOT NULL DEFAULT '';
