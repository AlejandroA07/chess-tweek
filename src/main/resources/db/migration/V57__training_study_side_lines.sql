-- The side lines of saved Lichess studies (docs/specs/study-side-lines.md).
--
-- A side line belongs to a chapter and leaves another line of it, its parent: the main line (0) or
-- a side line with a lower index. branch_ply counts the moves from the chapter's start to the
-- position it leaves; moves_json holds only its own moves, with their comments. Every position from
-- the one it leaves to its end is indexed, apart from the main line's positions, which stay as they
-- were. Replacing or deleting a study deletes these rows in the same transaction.
CREATE TABLE training_study_side_line (
    account_id TEXT NOT NULL,
    study_id TEXT NOT NULL,
    chapter_index INTEGER NOT NULL CHECK (chapter_index BETWEEN 0 AND 63),
    line_index INTEGER NOT NULL CHECK (line_index BETWEEN 1 AND 5000),
    parent_index INTEGER NOT NULL CHECK (parent_index BETWEEN 0 AND line_index - 1),
    branch_ply INTEGER NOT NULL CHECK (branch_ply BETWEEN 0 AND 399),
    moves_json TEXT NOT NULL CHECK (length(moves_json) BETWEEN 2 AND 2000000),
    PRIMARY KEY (account_id, study_id, chapter_index, line_index)
) WITHOUT ROWID;

CREATE TABLE training_study_side_position (
    account_id TEXT NOT NULL,
    position_key TEXT NOT NULL CHECK (length(position_key) BETWEEN 20 AND 100),
    study_id TEXT NOT NULL,
    chapter_index INTEGER NOT NULL,
    line_index INTEGER NOT NULL,
    ply INTEGER NOT NULL CHECK (ply BETWEEN 0 AND 400),
    PRIMARY KEY (account_id, position_key, study_id, chapter_index, line_index)
) WITHOUT ROWID;

CREATE INDEX training_study_side_position_by_study
    ON training_study_side_position (account_id, study_id);

-- NULL for a study saved before side lines were kept: it gains them when it is downloaded again.
ALTER TABLE training_study ADD COLUMN side_line_count INTEGER
    CHECK (side_line_count IS NULL OR side_line_count >= 0);
-- The side lines beyond the limit of one study, which were not kept and are reported to the owner.
ALTER TABLE training_study ADD COLUMN side_lines_left_out INTEGER NOT NULL DEFAULT 0
    CHECK (side_lines_left_out >= 0);
