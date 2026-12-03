-- Stage 10B Part 3a: Thinking Practice, Guided Game. An untimed game against local Stockfish at a
-- chosen rating, with the routine before every owner move. Games are discarded by default; a
-- saved game is kept to continue later. Nothing here is a catalog game: Guided Games count in no
-- game statistics and create no Own Puzzles.
CREATE TABLE training_guided_game (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 32),
    owner_side TEXT NOT NULL CHECK (owner_side IN ('white', 'black')),
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1320 AND 3190),
    saved INTEGER NOT NULL CHECK (saved IN (0, 1)),
    title TEXT CHECK (title IS NULL OR length(title) BETWEEN 1 AND 120),
    phase TEXT NOT NULL CHECK (phase IN ('owner_to_move', 'review', 'engine_to_move', 'finished')),
    result TEXT CHECK (result IS NULL OR result IN ('white_wins', 'black_wins', 'draw', 'stopped')),
    ending TEXT CHECK (ending IS NULL OR ending IN (
        'checkmate', 'stalemate', 'insufficient_material', 'threefold_repetition',
        'fifty_move_rule', 'move_limit', 'stopped')),
    started_at_ms INTEGER NOT NULL CHECK (started_at_ms >= 0),
    saved_at_ms INTEGER CHECK (saved_at_ms IS NULL OR saved_at_ms >= 0),
    CHECK ((phase = 'finished') = (result IS NOT NULL)),
    CHECK ((result IS NULL) = (ending IS NULL)),
    CHECK ((result = 'stopped') = (ending = 'stopped')),
    CHECK ((saved = 1) = (saved_at_ms IS NOT NULL)),
    CHECK (saved = 1 OR title IS NULL)
);

CREATE INDEX training_guided_game_account
    ON training_guided_game (account_id, saved, saved_at_ms DESC, id DESC);

-- The moves played, in order; owner moves are the kept attempts.
CREATE TABLE training_guided_game_move (
    game_id INTEGER NOT NULL REFERENCES training_guided_game (id) ON DELETE CASCADE,
    ply INTEGER NOT NULL CHECK (ply BETWEEN 0 AND 599),
    move_uci TEXT NOT NULL CHECK (
        length(move_uci) BETWEEN 4 AND 5 AND move_uci NOT GLOB '*[^a-h1-8qrbn]*'),
    by_owner INTEGER NOT NULL CHECK (by_owner IN (0, 1)),
    PRIMARY KEY (game_id, ply)
) WITHOUT ROWID;

-- Every committed owner move with Stockfish's review: under review, kept, or retried.
CREATE TABLE training_guided_game_attempt (
    game_id INTEGER NOT NULL REFERENCES training_guided_game (id) ON DELETE CASCADE,
    ply INTEGER NOT NULL CHECK (ply BETWEEN 0 AND 599),
    attempt_no INTEGER NOT NULL CHECK (attempt_no BETWEEN 0 AND 49),
    move_uci TEXT NOT NULL CHECK (
        length(move_uci) BETWEEN 4 AND 5 AND move_uci NOT GLOB '*[^a-h1-8qrbn]*'),
    help_level TEXT NOT NULL CHECK (help_level IN ('full', 'cues', 'none')),
    state TEXT NOT NULL CHECK (state IN ('pending', 'kept', 'retried')),
    label TEXT NOT NULL CHECK (label IN ('none', 'inaccuracy', 'mistake', 'blunder')),
    mate_event TEXT NOT NULL CHECK (mate_event IN ('none', 'missed_mate', 'allowed_mate')),
    loss_tenths INTEGER NOT NULL CHECK (loss_tenths BETWEEN 0 AND 1000),
    white_expected_before INTEGER NOT NULL CHECK (white_expected_before BETWEEN 0 AND 2000),
    white_expected_after INTEGER NOT NULL CHECK (white_expected_after BETWEEN 0 AND 2000),
    -- Space-separated UCI; the answer line is empty when the owner's move ended the game.
    best_line TEXT NOT NULL CHECK (length(best_line) BETWEEN 4 AND 60),
    answer_line TEXT NOT NULL CHECK (length(answer_line) <= 60),
    committed_at_ms INTEGER NOT NULL CHECK (committed_at_ms >= 0),
    PRIMARY KEY (game_id, ply, attempt_no)
) WITHOUT ROWID;

CREATE TABLE training_guided_game_answer (
    game_id INTEGER NOT NULL,
    ply INTEGER NOT NULL,
    attempt_no INTEGER NOT NULL,
    step TEXT NOT NULL CHECK (step IN ('read', 'choose', 'test', 'verify')),
    answer_text TEXT NOT NULL CHECK (length(answer_text) <= 1000),
    not_sure INTEGER NOT NULL CHECK (not_sure IN (0, 1)),
    CHECK (not_sure = 1 OR length(answer_text) >= 1),
    PRIMARY KEY (game_id, ply, attempt_no, step),
    FOREIGN KEY (game_id, ply, attempt_no)
        REFERENCES training_guided_game_attempt (game_id, ply, attempt_no) ON DELETE CASCADE
) WITHOUT ROWID;
