-- The owner's answers to the review questions at their own moves, and the causes they tapped
-- (docs/specs/game-test-mode.md, decisions 7 and 10). They belong to the game and go with it. A
-- move without any answer or cause has no row.
CREATE TABLE game_review_move_note (
    account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 32),
    source TEXT NOT NULL CHECK (source IN ('lichess', 'chesscom')),
    game_id TEXT NOT NULL,
    ply INTEGER NOT NULL CHECK (ply BETWEEN 1 AND 1200),
    why_played TEXT NOT NULL CHECK (length(why_played) <= 2000),
    why_bad TEXT NOT NULL CHECK (length(why_bad) <= 2000),
    why_better TEXT NOT NULL CHECK (length(why_better) <= 2000),
    takeaway TEXT NOT NULL CHECK (length(takeaway) <= 2000),
    updated_at_ms INTEGER NOT NULL CHECK (updated_at_ms >= 0),
    PRIMARY KEY (account_id, source, game_id, ply),
    FOREIGN KEY (account_id, source, game_id)
        REFERENCES game_review_game (account_id, source, game_id) ON DELETE CASCADE
) WITHOUT ROWID;

CREATE TABLE game_review_move_cause (
    account_id TEXT NOT NULL,
    source TEXT NOT NULL,
    game_id TEXT NOT NULL,
    ply INTEGER NOT NULL,
    cause TEXT NOT NULL CHECK (cause IN (
        'missed_tactic', 'miscalculated', 'missed_threat', 'time_pressure', 'wrong_plan'
    )),
    PRIMARY KEY (account_id, source, game_id, ply, cause),
    FOREIGN KEY (account_id, source, game_id, ply)
        REFERENCES game_review_move_note (account_id, source, game_id, ply) ON DELETE CASCADE
) WITHOUT ROWID;
