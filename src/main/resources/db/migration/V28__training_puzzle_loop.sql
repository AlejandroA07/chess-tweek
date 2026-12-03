-- Stage 10B Part 2a: Thinking Practice, Puzzle Loop. Practice records stay apart from both Puzzle
-- Training Lists, from guided-course progress, and from Guided Reasoning.

-- Positions from the owner's analyzed games, one per owner move: an error (an inaccuracy, mistake,
-- or blunder, the same moves Own Puzzles come from) or an ordinary move (no label, no tactic, no
-- mate event, past the opening). The source game, ply, and analysis version are copied as scoped
-- values; there is no foreign key into the game-review module's tables.
CREATE TABLE training_loop_game_position (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 32),
    game_source TEXT NOT NULL CHECK (game_source IN ('lichess', 'chesscom')),
    game_id TEXT NOT NULL CHECK (length(game_id) BETWEEN 1 AND 32),
    source_ply INTEGER NOT NULL CHECK (source_ply BETWEEN 2 AND 1200),
    analysis_version_id INTEGER NOT NULL CHECK (analysis_version_id >= 1),
    kind TEXT NOT NULL CHECK (kind IN ('own_error', 'ordinary')),
    label TEXT NOT NULL CHECK (label IN ('none', 'inaccuracy', 'mistake', 'blunder')),
    phase TEXT NOT NULL CHECK (phase IN ('opening', 'middlegame', 'endgame')),
    opening_name TEXT CHECK (opening_name IS NULL OR length(opening_name) BETWEEN 1 AND 160),
    -- The opponent's move into the position, and the position it was played from.
    previous_fen TEXT NOT NULL CHECK (length(previous_fen) BETWEEN 20 AND 100),
    previous_move_uci TEXT NOT NULL CHECK (length(previous_move_uci) BETWEEN 4 AND 5),
    position_fen TEXT NOT NULL CHECK (length(position_fen) BETWEEN 20 AND 100),
    -- Space-separated UCI: the moves accepted at the first decision, and the engine's best line.
    accepted_uci TEXT NOT NULL CHECK (length(accepted_uci) BETWEEN 4 AND 120),
    reference_uci TEXT NOT NULL CHECK (length(reference_uci) BETWEEN 4 AND 120),
    game_played_at_ms INTEGER NOT NULL CHECK (game_played_at_ms >= 0),
    created_at_ms INTEGER NOT NULL CHECK (created_at_ms >= 0),
    CHECK ((kind = 'ordinary') = (label = 'none')),
    -- Collection is idempotent: one position per account and source game move.
    UNIQUE (account_id, game_source, game_id, source_ply)
);

CREATE INDEX training_loop_game_position_kind
    ON training_loop_game_position (account_id, kind, id);

-- The selection-rules version the stored game positions were last collected with.
CREATE TABLE training_loop_collection (
    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
    rules_version INTEGER NOT NULL CHECK (rules_version BETWEEN 1 AND 1000)
);

-- One exercise: a position from one source, answered decision by decision. Starting a new
-- exercise abandons the account's open one; an abandoned exercise never counts as finished.
CREATE TABLE training_loop_exercise (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 32),
    source TEXT NOT NULL CHECK (source IN ('own_puzzle', 'ordinary', 'library')),
    -- training_loop_game_position.id for own_puzzle and ordinary, training_puzzle.id for library.
    item_id INTEGER NOT NULL CHECK (item_id >= 1),
    min_rating INTEGER NOT NULL CHECK (min_rating BETWEEN 400 AND 3300),
    max_rating INTEGER NOT NULL CHECK (max_rating BETWEEN 400 AND 3300 AND max_rating > min_rating),
    exercise_kind TEXT NOT NULL CHECK (exercise_kind IN ('independent', 'assisted')),
    try_again INTEGER NOT NULL CHECK (try_again IN (0, 1)),
    state TEXT NOT NULL CHECK (state IN ('open', 'finished', 'abandoned')),
    -- The next decision to answer; equals the number of committed decisions.
    next_decision INTEGER NOT NULL CHECK (next_decision BETWEEN 0 AND 64),
    started_at_ms INTEGER NOT NULL CHECK (started_at_ms >= 0),
    finished_at_ms INTEGER CHECK (finished_at_ms IS NULL OR finished_at_ms >= started_at_ms),
    CHECK ((state = 'finished') = (finished_at_ms IS NOT NULL)),
    CHECK (try_again = 0 OR exercise_kind = 'assisted')
);

CREATE INDEX training_loop_exercise_account
    ON training_loop_exercise (account_id, state, id);

CREATE INDEX training_loop_exercise_item
    ON training_loop_exercise (account_id, source, item_id, id);

-- One committed decision: the help used, the move, and whether it is a checked answer.
CREATE TABLE training_loop_decision (
    exercise_id INTEGER NOT NULL REFERENCES training_loop_exercise (id) ON DELETE CASCADE,
    decision_index INTEGER NOT NULL CHECK (decision_index BETWEEN 0 AND 63),
    help_level TEXT NOT NULL CHECK (help_level IN ('full', 'cues', 'none')),
    move_uci TEXT CHECK (
        move_uci IS NULL OR (
            length(move_uci) BETWEEN 4 AND 5
            AND move_uci NOT GLOB '*[^a-h1-8qrbn]*'
        )
    ),
    move_result TEXT NOT NULL CHECK (move_result IN ('checked_answer', 'not_checked', 'not_sure')),
    committed_at_ms INTEGER NOT NULL CHECK (committed_at_ms >= 0),
    -- A committed move is absent exactly when the player answered Not sure.
    CHECK ((move_result = 'not_sure') = (move_uci IS NULL)),
    PRIMARY KEY (exercise_id, decision_index)
) WITHOUT ROWID;

-- The committed answer to each step of a decision.
CREATE TABLE training_loop_answer (
    exercise_id INTEGER NOT NULL,
    decision_index INTEGER NOT NULL,
    step TEXT NOT NULL CHECK (step IN ('read', 'choose', 'test', 'verify')),
    answer_text TEXT NOT NULL CHECK (length(answer_text) <= 1000),
    not_sure INTEGER NOT NULL CHECK (not_sure IN (0, 1)),
    CHECK (not_sure = 1 OR length(answer_text) >= 1),
    PRIMARY KEY (exercise_id, decision_index, step),
    FOREIGN KEY (exercise_id, decision_index)
        REFERENCES training_loop_decision (exercise_id, decision_index) ON DELETE CASCADE
) WITHOUT ROWID;
