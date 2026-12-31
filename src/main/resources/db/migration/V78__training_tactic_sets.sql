-- Tactical recognition (docs/specs/tactical-recognition.md, owner decisions of 2026-12-31): each tactic
-- has up to two choices of its own and is played in random sets of at most 20, in place of the families,
-- their groups and one long ordered package.
--
-- The members and sizes are derived data: the first start after this migration rebuilds them from the
-- kept fingerprints. A place in an ordered package has no meaning in a set, so the places go. Attempts and
-- Training Lists are untouched.
DROP TABLE training_puzzle_family_progress;
DROP TABLE training_puzzle_family_package;
DROP TABLE training_puzzle_family_member;

-- These tactics left the page: several pieces share the work, or the piece is always the same.
DELETE FROM training_puzzle_family_fingerprint WHERE motif NOT IN (
    'fork', 'pin', 'skewer', 'discoveredAttack', 'doubleCheck', 'sacrifice', 'attraction', 'deflection',
    'capturingDefender', 'interference', 'clearance', 'hangingPiece', 'trappedPiece', 'intermezzo',
    'quietMove', 'defensiveMove', 'xRayAttack', 'collinearMove', 'attackingF2F7');

-- The choices of each stored pattern, from TacticChoices; second_choice is '' for a tactic with one choice.
CREATE TABLE training_tactic_pattern (
    motif TEXT NOT NULL CHECK (length(motif) BETWEEN 3 AND 20),
    family_key TEXT NOT NULL CHECK (length(family_key) BETWEEN 3 AND 400),
    first_choice TEXT NOT NULL CHECK (length(first_choice) BETWEEN 1 AND 20),
    second_choice TEXT NOT NULL CHECK (length(second_choice) <= 20),
    PRIMARY KEY (motif, family_key)
) WITHOUT ROWID;

-- Every tactic's Puzzles in the feature's ratings, by choice. band is the lower rating bound.
CREATE TABLE training_tactic_member (
    motif TEXT NOT NULL CHECK (length(motif) BETWEEN 3 AND 20),
    band INTEGER NOT NULL CHECK (band BETWEEN 100 AND 3900),
    first_choice TEXT NOT NULL,
    second_choice TEXT NOT NULL,
    puzzle_id INTEGER NOT NULL CHECK (puzzle_id >= 1),
    pieces INTEGER NOT NULL CHECK (pieces BETWEEN 2 AND 32),
    plies INTEGER NOT NULL CHECK (plies >= 1),
    PRIMARY KEY (motif, band, first_choice, second_choice, puzzle_id)
) WITHOUT ROWID;

-- The members counted, so no request counts them.
CREATE TABLE training_tactic_size (
    motif TEXT NOT NULL,
    band INTEGER NOT NULL,
    first_choice TEXT NOT NULL,
    second_choice TEXT NOT NULL,
    puzzle_count INTEGER NOT NULL CHECK (puzzle_count >= 1),
    PRIMARY KEY (motif, band, first_choice, second_choice)
) WITHOUT ROWID;

-- The account's present set for each choice; '' is mixed.
CREATE TABLE training_tactic_set (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 32),
    motif TEXT NOT NULL CHECK (length(motif) BETWEEN 3 AND 20),
    first_choice TEXT NOT NULL CHECK (length(first_choice) <= 20),
    second_choice TEXT NOT NULL CHECK (length(second_choice) <= 20),
    band INTEGER NOT NULL CHECK (band BETWEEN 100 AND 3900),
    number INTEGER NOT NULL CHECK (number >= 1),
    created_at_ms INTEGER NOT NULL CHECK (created_at_ms >= 0),
    UNIQUE (account_id, motif, first_choice, second_choice, band)
);

-- attempt_id is the attempt that started the Puzzle, and NULL until then.
CREATE TABLE training_tactic_set_item (
    set_id INTEGER NOT NULL REFERENCES training_tactic_set (id) ON DELETE CASCADE,
    position INTEGER NOT NULL CHECK (position BETWEEN 1 AND 20),
    puzzle_id INTEGER NOT NULL CHECK (puzzle_id >= 1),
    attempt_id INTEGER CHECK (attempt_id >= 1),
    PRIMARY KEY (set_id, position)
) WITHOUT ROWID;
