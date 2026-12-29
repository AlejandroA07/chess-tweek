-- "Study this variation", the old openings Explorer and the saved playthroughs are gone (owner
-- decisions of 2026-12-27 and 2026-12-28, docs/specs/explorer.md, "What goes"). The attempts at a
-- variation's Puzzles stay in training_puzzle_attempt, so the Training Lists do not change.
DROP TABLE game_saved_playthrough;
DROP TABLE training_puzzle_variation_progress;
DROP TABLE training_puzzle_variation_member;
DROP TABLE training_puzzle_variation_count;

-- Downloaded Masters games, which only Study this variation showed.
DROP TABLE training_masters_game;

-- The index behind the old Explorer's My games list. The games themselves stay.
DROP TRIGGER game_review_position_index_stale;
DROP TABLE game_review_game_position;
DROP TABLE game_review_position_index_game;

-- The variation puzzles' own rating goes with them. SQLite changes a CHECK only by building the
-- table again (migration V70). A range that was stored only for it stays until the owner removes
-- unused Puzzles.
CREATE TABLE training_feature_rating_new (
    feature TEXT PRIMARY KEY CHECK (feature IN ('tactic_patterns', 'puzzles', 'woodpecker')),
    rating INTEGER CHECK (rating BETWEEN 400 AND 3200),
    low_rating INTEGER CHECK (low_rating BETWEEN 100 AND 3900),
    high_rating INTEGER CHECK (high_rating BETWEEN 200 AND 4000),
    CHECK ((low_rating IS NULL) = (high_rating IS NULL)),
    CHECK (low_rating IS NULL OR low_rating < high_rating)
) WITHOUT ROWID;
INSERT INTO training_feature_rating_new (feature, rating, low_rating, high_rating)
SELECT feature, rating, low_rating, high_rating FROM training_feature_rating
WHERE feature <> 'variation_puzzles';
DROP TABLE training_feature_rating;
ALTER TABLE training_feature_rating_new RENAME TO training_feature_rating;
