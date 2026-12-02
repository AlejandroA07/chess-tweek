-- Stage 10B Part 1a: Thinking Practice, Guided Reasoning. Practice records stay apart from
-- guided-course progress and from both Puzzle Training Lists.

-- One response to a prediction or full-routine position. An attempt is committed once; starting a
-- new attempt on the same position abandons any open one.
CREATE TABLE training_thinking_attempt (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 32),
    content_version INTEGER NOT NULL CHECK (content_version BETWEEN 1 AND 1000),
    position_key TEXT NOT NULL CHECK (length(position_key) BETWEEN 1 AND 64),
    stage TEXT NOT NULL CHECK (stage IN ('prediction', 'full_routine')),
    help_level TEXT NOT NULL CHECK (help_level IN ('full', 'cues', 'none')),
    state TEXT NOT NULL CHECK (state IN ('open', 'committed', 'abandoned')),
    started_at_ms INTEGER NOT NULL CHECK (started_at_ms >= 0),
    committed_at_ms INTEGER CHECK (
        committed_at_ms IS NULL OR committed_at_ms >= started_at_ms
    ),
    move_uci TEXT CHECK (
        move_uci IS NULL OR (
            length(move_uci) BETWEEN 4 AND 5
            AND move_uci NOT GLOB '*[^a-h1-8qrbn]*'
        )
    ),
    move_result TEXT CHECK (
        move_result IS NULL OR move_result IN ('checked_answer', 'not_checked', 'not_sure')
    ),
    exercise_kind TEXT CHECK (
        exercise_kind IS NULL OR exercise_kind IN ('assisted', 'independent')
    ),
    reference_seen_before INTEGER CHECK (
        reference_seen_before IS NULL OR reference_seen_before IN (0, 1)
    ),
    CHECK ((state = 'committed') = (
        committed_at_ms IS NOT NULL
        AND move_result IS NOT NULL
        AND exercise_kind IS NOT NULL
        AND reference_seen_before IS NOT NULL
    )),
    -- A committed move is absent exactly when the player answered Not sure.
    CHECK (move_result IS NULL OR ((move_result = 'not_sure') = (move_uci IS NULL)))
);

CREATE INDEX training_thinking_attempt_account
    ON training_thinking_attempt (account_id, content_version, position_key, state, id);

-- The committed answer to each step, and the player's own later comparison with the reference.
CREATE TABLE training_thinking_answer (
    attempt_id INTEGER NOT NULL
        REFERENCES training_thinking_attempt (id) ON DELETE CASCADE,
    step TEXT NOT NULL CHECK (step IN ('read', 'choose', 'test', 'verify')),
    answer_text TEXT NOT NULL CHECK (length(answer_text) <= 1000),
    not_sure INTEGER NOT NULL CHECK (not_sure IN (0, 1)),
    self_assessment TEXT CHECK (
        self_assessment IS NULL OR self_assessment IN ('matched', 'partly', 'missed')
    ),
    CHECK (not_sure = 1 OR length(answer_text) >= 1),
    PRIMARY KEY (attempt_id, step)
) WITHOUT ROWID;

-- Worked examples have no response; reading one is still practice worth counting.
CREATE TABLE training_thinking_example_view (
    account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 32),
    content_version INTEGER NOT NULL CHECK (content_version BETWEEN 1 AND 1000),
    position_key TEXT NOT NULL CHECK (length(position_key) BETWEEN 1 AND 64),
    views INTEGER NOT NULL CHECK (views BETWEEN 1 AND 1000000),
    first_viewed_at_ms INTEGER NOT NULL CHECK (first_viewed_at_ms >= 0),
    last_viewed_at_ms INTEGER NOT NULL CHECK (last_viewed_at_ms >= first_viewed_at_ms),
    PRIMARY KEY (account_id, content_version, position_key)
) WITHOUT ROWID;
