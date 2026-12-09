-- Guided Game, owner decisions of 2026-12-09 (one screen): in Manual, the owner chooses the
-- opponent's reply. Such a move is the opponent's, but chosen by the owner, not by rank or Stockfish.
ALTER TABLE training_guided_game_move ADD COLUMN reply_manual INTEGER NOT NULL DEFAULT 0
    CHECK (reply_manual IN (0, 1) AND (reply_manual = 0 OR (by_owner = 0 AND reply_rank IS NULL)));
