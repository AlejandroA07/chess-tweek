-- Favorite games (owner request, 2026-12-04): games the owner stars in Games or in Guided Game, to
-- keep and to play from in Guided Game. A favorite goes with its stored game.
CREATE TABLE game_review_favorite (
    account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 32),
    source TEXT NOT NULL CHECK (source IN ('lichess', 'chesscom')),
    game_id TEXT NOT NULL,
    starred_at_ms INTEGER NOT NULL CHECK (starred_at_ms >= 0),
    PRIMARY KEY (account_id, source, game_id),
    FOREIGN KEY (account_id, source, game_id)
        REFERENCES game_review_game (account_id, source, game_id) ON DELETE CASCADE
) WITHOUT ROWID;

CREATE INDEX game_review_favorite_newest ON game_review_favorite (account_id, starred_at_ms DESC);
