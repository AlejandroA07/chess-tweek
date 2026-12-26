-- The Woodpecker mode (docs/specs/woodpecker-method.md, issue #236): fixed sets of Lichess Puzzles,
-- solved again in faster and faster cycles. Nothing here touches the Training Lists.

-- Woodpecker can have a rating of its own, so the list of features grows; SQLite changes a CHECK only
-- by building the table again (migration V61).
CREATE TABLE training_feature_rating_new (
    feature TEXT PRIMARY KEY CHECK (feature IN (
        'tactic_patterns', 'openings_puzzles', 'variation_puzzles', 'puzzles', 'woodpecker')),
    rating INTEGER CHECK (rating BETWEEN 400 AND 3200),
    low_rating INTEGER CHECK (low_rating BETWEEN 100 AND 3900),
    high_rating INTEGER CHECK (high_rating BETWEEN 200 AND 4000),
    CHECK ((low_rating IS NULL) = (high_rating IS NULL)),
    CHECK (low_rating IS NULL OR low_rating < high_rating)
) WITHOUT ROWID;
INSERT INTO training_feature_rating_new (feature, rating, low_rating, high_rating)
SELECT feature, rating, low_rating, high_rating FROM training_feature_rating;
INSERT INTO training_feature_rating_new (feature) VALUES ('woodpecker');
DROP TABLE training_feature_rating;
ALTER TABLE training_feature_rating_new RENAME TO training_feature_rating;

-- One set. own_rating is Woodpecker's own rating when it was made, NULL for the app's. A new set of the
-- same kind closes the earlier one, which keeps its results.
CREATE TABLE training_woodpecker_set (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 32),
    kind TEXT NOT NULL CHECK (kind IN ('mixed', 'middlegame', 'opening')),
    low_rating INTEGER NOT NULL,
    high_rating INTEGER NOT NULL,
    own_rating INTEGER,
    size INTEGER NOT NULL CHECK (size >= 1),
    created_at_ms INTEGER NOT NULL CHECK (created_at_ms >= 0),
    finished_at_ms INTEGER,
    closed_at_ms INTEGER,
    CHECK (low_rating < high_rating)
);
CREATE UNIQUE INDEX training_woodpecker_set_current
    ON training_woodpecker_set(account_id, kind) WHERE closed_at_ms IS NULL;

-- The Puzzles in the order they are solved in every cycle. picked_for is the theme, or the opening, the
-- Puzzle was picked for.
CREATE TABLE training_woodpecker_puzzle (
    set_id INTEGER NOT NULL REFERENCES training_woodpecker_set(id) ON DELETE RESTRICT,
    position INTEGER NOT NULL CHECK (position >= 1),
    puzzle_id INTEGER NOT NULL REFERENCES training_puzzle(id) ON DELETE RESTRICT,
    picked_for TEXT NOT NULL CHECK (length(picked_for) BETWEEN 1 AND 40),
    PRIMARY KEY (set_id, position),
    UNIQUE (set_id, puzzle_id)
) WITHOUT ROWID;
CREATE INDEX training_woodpecker_puzzle_reference ON training_woodpecker_puzzle(puzzle_id);

-- started_at_ms is NULL until the cycle's first Puzzle is opened. target_ms is half the solving time of
-- the cycle before, NULL for the first.
CREATE TABLE training_woodpecker_cycle (
    set_id INTEGER NOT NULL REFERENCES training_woodpecker_set(id) ON DELETE RESTRICT,
    number INTEGER NOT NULL CHECK (number BETWEEN 1 AND 7),
    target_days INTEGER NOT NULL CHECK (target_days >= 1),
    target_ms INTEGER CHECK (target_ms >= 0),
    started_at_ms INTEGER,
    finished_at_ms INTEGER,
    PRIMARY KEY (set_id, number),
    CHECK (finished_at_ms IS NULL OR started_at_ms <= finished_at_ms)
) WITHOUT ROWID;

CREATE TABLE training_woodpecker_result (
    set_id INTEGER NOT NULL,
    cycle INTEGER NOT NULL,
    position INTEGER NOT NULL,
    solved INTEGER NOT NULL CHECK (solved IN (0, 1)),
    points INTEGER NOT NULL CHECK (points >= 0),
    max_points INTEGER NOT NULL CHECK (max_points >= 1 AND points <= max_points),
    elapsed_ms INTEGER NOT NULL CHECK (elapsed_ms >= 0),
    finished_at_ms INTEGER NOT NULL,
    PRIMARY KEY (set_id, cycle, position),
    FOREIGN KEY (set_id, cycle) REFERENCES training_woodpecker_cycle(set_id, number) ON DELETE RESTRICT,
    FOREIGN KEY (set_id, position) REFERENCES training_woodpecker_puzzle(set_id, position) ON DELETE RESTRICT
) WITHOUT ROWID;

-- The Puzzle open now, at most one per set. The clock runs from running_since_ms, NULL while paused, on
-- top of elapsed_ms. Opening a Puzzle again replaces the row, so an old id is never answered.
CREATE TABLE training_woodpecker_attempt (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    set_id INTEGER NOT NULL UNIQUE REFERENCES training_woodpecker_set(id) ON DELETE RESTRICT,
    cycle INTEGER NOT NULL,
    position INTEGER NOT NULL,
    next_ply INTEGER NOT NULL DEFAULT 0 CHECK (next_ply >= 0),
    elapsed_ms INTEGER NOT NULL DEFAULT 0 CHECK (elapsed_ms >= 0),
    running_since_ms INTEGER
);
