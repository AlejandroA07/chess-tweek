-- Guided Game, owner decisions of 2026-12-09: the opponent can play the most played Lichess
-- replies at 1400-1999 instead of Stockfish, chosen by rank or at random within a range of ranks,
-- with Stockfish taking over where no games are left. Every owner move is now kept at once with
-- Stockfish's review shown beside the board, and any earlier owner move can be taken back.

-- The opponent: Stockfish at the game's rating, or the most played replies, ranked from 1 (the
-- most played) to 12. A fixed rank has the same first and last rank.
ALTER TABLE training_guided_game ADD COLUMN opponent TEXT NOT NULL DEFAULT 'stockfish'
    CHECK (opponent IN ('stockfish', 'common_replies'));

ALTER TABLE training_guided_game ADD COLUMN reply_rank_from INTEGER
    CHECK (reply_rank_from IS NULL OR reply_rank_from BETWEEN 1 AND 12);

ALTER TABLE training_guided_game ADD COLUMN reply_rank_to INTEGER
    CHECK ((reply_rank_to IS NULL) = (opponent = 'stockfish')
        AND (reply_rank_to IS NULL) = (reply_rank_from IS NULL)
        AND (reply_rank_to IS NULL OR reply_rank_to BETWEEN reply_rank_from AND 12));

-- How a common reply was chosen: its rank among the moves listed for the position, how many were
-- listed, and how many games it was played in. All empty for owner, opening, and Stockfish moves.
ALTER TABLE training_guided_game_move ADD COLUMN reply_rank INTEGER
    CHECK (reply_rank IS NULL OR (by_owner = 0 AND reply_rank BETWEEN 1 AND 12));

ALTER TABLE training_guided_game_move ADD COLUMN reply_listed INTEGER
    CHECK ((reply_listed IS NULL) = (reply_rank IS NULL)
        AND (reply_listed IS NULL OR reply_listed BETWEEN reply_rank AND 12));

ALTER TABLE training_guided_game_move ADD COLUMN reply_games INTEGER
    CHECK ((reply_games IS NULL) = (reply_rank IS NULL) AND (reply_games IS NULL OR reply_games >= 1));

-- A move no longer waits for Keep or Retry. A saved game left waiting on one goes back to the
-- owner's move at that position, with the move recorded as tried.
UPDATE training_guided_game_attempt SET state = 'retried' WHERE state = 'pending';
UPDATE training_guided_game SET phase = 'owner_to_move' WHERE phase = 'review';
