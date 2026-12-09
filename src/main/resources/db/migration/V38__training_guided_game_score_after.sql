-- Guided Game, owner request of 2026-12-10: the evaluation bar beside the board. Stockfish's score
-- after each owner move, from White's side, from the search that judged it: centipawns or moves to
-- mate, never both. Both are empty when the move ended the game, and for moves kept before this change.
ALTER TABLE training_guided_game_attempt ADD COLUMN score_after_cp INTEGER;

ALTER TABLE training_guided_game_attempt ADD COLUMN score_after_mate INTEGER
    CHECK (score_after_mate IS NULL OR score_after_cp IS NULL);
