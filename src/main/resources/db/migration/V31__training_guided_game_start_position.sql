-- Stage 10B Guided Game rework (owner decisions, 2026-12-04): a game may start where theory ended,
-- from one of the owner's reviewed games or an Openings variation. The start position is a FEN and
-- the opening moves played from it are the game's first rows in training_guided_game_move, marked
-- by their count here; they are neither the owner's attempts nor Stockfish's replies. Existing
-- games start from the standard position with no opening moves.
ALTER TABLE training_guided_game ADD COLUMN start_fen TEXT NOT NULL
    DEFAULT 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
    CHECK (length(start_fen) BETWEEN 20 AND 100);

ALTER TABLE training_guided_game ADD COLUMN opening_plies INTEGER NOT NULL DEFAULT 0
    CHECK (opening_plies BETWEEN 0 AND 200);
