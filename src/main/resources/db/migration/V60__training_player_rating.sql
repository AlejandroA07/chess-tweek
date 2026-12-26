-- The app's rating (docs/specs/player-rating.md, 2026-12-26).
--
-- The rating the owner set by hand, which overrides the Lichess puzzle rating and the default of
-- 1500; NULL until one is set. The bounds repeat com.chesstweek.puzzles.api.PuzzleLevel.
ALTER TABLE training_puzzle_level ADD COLUMN chosen_rating INTEGER
    CHECK (chosen_rating BETWEEN 400 AND 3200);
