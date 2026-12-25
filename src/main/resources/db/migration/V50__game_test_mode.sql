-- Test mode (docs/specs/game-test-mode.md, decision 5): one run through a game's Own Puzzles, in
-- the order of the game's moves. An item is done once its attempt is completed; an attempt that was
-- left is started again. An account keeps only its newest run.
CREATE TABLE training_own_puzzle_run (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 32),
    game_source TEXT NOT NULL CHECK (game_source IN ('lichess', 'chesscom')),
    game_id TEXT NOT NULL CHECK (length(game_id) BETWEEN 1 AND 32),
    created_at_ms INTEGER NOT NULL CHECK (created_at_ms >= 0)
);

CREATE INDEX training_own_puzzle_run_account ON training_own_puzzle_run (account_id, id);

CREATE TABLE training_own_puzzle_run_item (
    run_id INTEGER NOT NULL REFERENCES training_own_puzzle_run (id) ON DELETE CASCADE,
    position INTEGER NOT NULL CHECK (position >= 1),
    puzzle_id INTEGER NOT NULL REFERENCES training_own_puzzle (id) ON DELETE CASCADE,
    attempt_id INTEGER REFERENCES training_own_puzzle_attempt (id) ON DELETE SET NULL,
    PRIMARY KEY (run_id, position),
    UNIQUE (run_id, puzzle_id)
) WITHOUT ROWID;

CREATE INDEX training_own_puzzle_run_item_puzzle ON training_own_puzzle_run_item (puzzle_id);
CREATE INDEX training_own_puzzle_run_item_attempt ON training_own_puzzle_run_item (attempt_id);

-- A game whose puzzles were all solved in one run carries a tag, which goes with the game.
CREATE TABLE game_review_solved_game (
    account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 32),
    source TEXT NOT NULL CHECK (source IN ('lichess', 'chesscom')),
    game_id TEXT NOT NULL,
    solved_at_ms INTEGER NOT NULL CHECK (solved_at_ms >= 0),
    PRIMARY KEY (account_id, source, game_id),
    FOREIGN KEY (account_id, source, game_id)
        REFERENCES game_review_game (account_id, source, game_id) ON DELETE CASCADE
) WITHOUT ROWID;

-- The node budgets an analysis ran with (decision 4). Analyses stored before this ran with their
-- profile's own budgets.
ALTER TABLE game_review_analysis_version ADD COLUMN quick_nodes INTEGER
    CHECK (quick_nodes IS NULL OR quick_nodes >= 1);
ALTER TABLE game_review_analysis_version ADD COLUMN deep_nodes INTEGER
    CHECK (deep_nodes IS NULL OR deep_nodes >= quick_nodes);
