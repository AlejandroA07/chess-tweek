-- Guided Game, owner request of 2026-12-09: Stockfish's two best moves before each owner move, shown
-- on request. The second comes from the same search as the first (MultiPV), so nothing is searched
-- again. It is the UCI line of Stockfish's second choice, space-separated, or empty when the search
-- gave one line only, and for every attempt kept before this change.
ALTER TABLE training_guided_game_attempt ADD COLUMN second_line TEXT NOT NULL DEFAULT '';
