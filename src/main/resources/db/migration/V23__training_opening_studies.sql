-- Stage 10 Part 4b: public Lichess studies the owner adds by link, and Wikibooks opening pages.
--
-- Study content is downloaded only when the owner adds or refreshes a study and is kept only here,
-- per account; it is never committed to the repository. Each chapter keeps its cleaned main line as
-- JSON, and every position the main line passes through is indexed so the chapters at a position
-- can be found. Deleting a study deletes its chapters and positions in the same transaction.
CREATE TABLE training_study (
    account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 32),
    study_id TEXT NOT NULL CHECK (length(study_id) = 8),
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
    author TEXT CHECK (author IS NULL OR length(author) BETWEEN 1 AND 100),
    chapter_count INTEGER NOT NULL CHECK (chapter_count BETWEEN 1 AND 64),
    added_at_ms INTEGER NOT NULL CHECK (added_at_ms >= 0),
    fetched_at_ms INTEGER NOT NULL CHECK (fetched_at_ms >= 0),
    PRIMARY KEY (account_id, study_id)
) WITHOUT ROWID;

CREATE TABLE training_study_chapter (
    account_id TEXT NOT NULL,
    study_id TEXT NOT NULL,
    chapter_index INTEGER NOT NULL CHECK (chapter_index BETWEEN 0 AND 63),
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
    url TEXT NOT NULL CHECK (length(url) BETWEEN 1 AND 100),
    start_fen TEXT NOT NULL CHECK (length(start_fen) BETWEEN 20 AND 100),
    intro TEXT CHECK (intro IS NULL OR length(intro) <= 4000),
    moves_json TEXT NOT NULL CHECK (length(moves_json) BETWEEN 2 AND 2000000),
    PRIMARY KEY (account_id, study_id, chapter_index)
) WITHOUT ROWID;

CREATE TABLE training_study_position (
    account_id TEXT NOT NULL,
    position_key TEXT NOT NULL CHECK (length(position_key) BETWEEN 20 AND 100),
    study_id TEXT NOT NULL,
    chapter_index INTEGER NOT NULL,
    ply INTEGER NOT NULL CHECK (ply BETWEEN 0 AND 400),
    PRIMARY KEY (account_id, position_key, study_id, chapter_index, ply)
) WITHOUT ROWID;

CREATE INDEX training_study_position_by_study
    ON training_study_position (account_id, study_id);

-- The nearest Wikibooks page found for a line of moves from the start, or none (title NULL).
-- Wikibooks text is CC BY-SA 4.0 and is always shown with its link. Entries expire after 30 days
-- and are kept as a stale copy while Wikibooks cannot be reached; the oldest are dropped first.
CREATE TABLE training_wikibooks_page (
    line_key TEXT NOT NULL PRIMARY KEY CHECK (length(line_key) <= 600),
    title TEXT CHECK (title IS NULL OR length(title) BETWEEN 1 AND 600),
    plies INTEGER NOT NULL CHECK (plies BETWEEN 0 AND 40),
    page_text TEXT CHECK (page_text IS NULL OR length(page_text) <= 20000),
    fetched_at_ms INTEGER NOT NULL CHECK (fetched_at_ms >= 0)
) WITHOUT ROWID;

CREATE INDEX training_wikibooks_page_age ON training_wikibooks_page (fetched_at_ms, line_key);
