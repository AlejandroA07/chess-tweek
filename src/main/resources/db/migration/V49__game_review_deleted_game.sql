-- Deleted games (docs/specs/game-test-mode.md, decision 6). A deleted game's row moves here, so the
-- next retrieval skips it and Settings can put it back. Its analysis, notes and Own Puzzles are not
-- kept. The columns are those of game_review_game, whose checks apply again when a game returns.
CREATE TABLE game_review_deleted_game (
    account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 32),
    source TEXT NOT NULL CHECK (source IN ('lichess', 'chesscom')),
    game_id TEXT NOT NULL,
    played_at_ms INTEGER NOT NULL,
    last_move_at_ms INTEGER NOT NULL,
    status TEXT NOT NULL,
    owner_result TEXT NOT NULL,
    owner_color TEXT NOT NULL,
    owner_rating INTEGER,
    owner_rating_change INTEGER,
    opponent_kind TEXT NOT NULL,
    opponent_user_id TEXT,
    opponent_name TEXT NOT NULL,
    opponent_rating INTEGER,
    opponent_title TEXT,
    opponent_ai_level INTEGER,
    speed TEXT NOT NULL,
    rated INTEGER NOT NULL,
    variant TEXT NOT NULL,
    clock_initial_seconds INTEGER,
    clock_increment_seconds INTEGER,
    days_per_turn INTEGER,
    opening_eco TEXT,
    opening_name TEXT,
    opening_ply INTEGER,
    middlegame_ply INTEGER,
    endgame_ply INTEGER,
    moves_san TEXT NOT NULL,
    pgn TEXT,
    clocks_json TEXT NOT NULL,
    analysis_eligible INTEGER NOT NULL,
    retrieved_at_ms INTEGER NOT NULL,
    deleted_at_ms INTEGER NOT NULL CHECK (deleted_at_ms >= 0),
    PRIMARY KEY (account_id, source, game_id)
) WITHOUT ROWID;

CREATE INDEX game_review_deleted_game_newest
    ON game_review_deleted_game (account_id, deleted_at_ms DESC);
