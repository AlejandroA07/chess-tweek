-- The puzzle library filter (docs/specs/puzzle-library-filter.md, owner decisions 2026-12-25).
--
-- The filter the stored library was built with, and that a new snapshot uses again. No row means
-- none was ever chosen. low_rating is inclusive and high_rating exclusive; both are NULL for every
-- rating. The bounds repeat com.chesstweek.puzzles.api.PuzzleLibraryFilter.
CREATE TABLE training_puzzle_library_filter (
    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
    low_rating INTEGER CHECK (low_rating BETWEEN 100 AND 3900),
    high_rating INTEGER CHECK (high_rating BETWEEN 200 AND 4000),
    max_deviation INTEGER NOT NULL CHECK (max_deviation BETWEEN 0 AND 500),
    min_popularity INTEGER NOT NULL CHECK (min_popularity BETWEEN -100 AND 100),
    min_plays INTEGER NOT NULL CHECK (min_plays BETWEEN 0 AND 1000000),
    CHECK ((low_rating IS NULL) = (high_rating IS NULL)),
    CHECK (low_rating IS NULL OR low_rating < high_rating)
);

-- The filter of each import, and the records it left out. A NULL max_deviation means the owner has
-- not chosen yet: the import waits after its download.
ALTER TABLE training_puzzle_corpus_import ADD COLUMN filter_low_rating INTEGER;
ALTER TABLE training_puzzle_corpus_import ADD COLUMN filter_high_rating INTEGER;
ALTER TABLE training_puzzle_corpus_import ADD COLUMN filter_max_deviation INTEGER;
ALTER TABLE training_puzzle_corpus_import ADD COLUMN filter_min_popularity INTEGER;
ALTER TABLE training_puzzle_corpus_import ADD COLUMN filter_min_plays INTEGER;
ALTER TABLE training_puzzle_corpus_import ADD COLUMN filtered_records INTEGER NOT NULL DEFAULT 0
    CHECK (filtered_records >= 0);

-- Every import so far stored the whole snapshot.
UPDATE training_puzzle_corpus_import
SET filter_max_deviation = 500, filter_min_popularity = -100, filter_min_plays = 0;

INSERT INTO training_puzzle_library_filter (singleton, max_deviation, min_popularity, min_plays)
SELECT 1, 500, -100, 0
WHERE EXISTS (SELECT 1 FROM training_puzzle_corpus_import WHERE state = 'verified');

-- Removing Puzzles outside the filter checks this reference once per Puzzle.
CREATE INDEX training_openings_puzzle_attempt_puzzle ON training_openings_puzzle_attempt (puzzle_id);

-- The rating bands now follow the library's range, so a band can start at any multiple of 100.
-- SQLite cannot change a CHECK, so the tables are made again; the packages and places are kept.
CREATE TABLE training_puzzle_family_member_new (
    motif TEXT NOT NULL CHECK (motif IN ('fork')),
    family_key TEXT NOT NULL CHECK (length(family_key) BETWEEN 3 AND 400),
    band INTEGER NOT NULL CHECK (band BETWEEN 100 AND 3900),
    pieces INTEGER NOT NULL CHECK (pieces BETWEEN 2 AND 32),
    plies INTEGER NOT NULL CHECK (plies >= 1),
    rating INTEGER NOT NULL CHECK (rating BETWEEN 100 AND 4000),
    puzzle_id INTEGER NOT NULL CHECK (puzzle_id >= 1),
    PRIMARY KEY (motif, family_key, band, pieces, plies, rating, puzzle_id)
) WITHOUT ROWID;
INSERT INTO training_puzzle_family_member_new SELECT * FROM training_puzzle_family_member;
DROP TABLE training_puzzle_family_member;
ALTER TABLE training_puzzle_family_member_new RENAME TO training_puzzle_family_member;

CREATE TABLE training_puzzle_family_package_new (
    motif TEXT NOT NULL CHECK (motif IN ('fork')),
    family_key TEXT NOT NULL CHECK (length(family_key) BETWEEN 3 AND 400),
    band INTEGER NOT NULL CHECK (band BETWEEN 100 AND 3900),
    puzzle_count INTEGER NOT NULL CHECK (puzzle_count >= 10),
    PRIMARY KEY (motif, family_key, band)
) WITHOUT ROWID;
INSERT INTO training_puzzle_family_package_new SELECT * FROM training_puzzle_family_package;
DROP TABLE training_puzzle_family_package;
ALTER TABLE training_puzzle_family_package_new RENAME TO training_puzzle_family_package;

CREATE TABLE training_puzzle_family_progress_new (
    account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 32),
    motif TEXT NOT NULL CHECK (motif IN ('fork')),
    family_key TEXT NOT NULL CHECK (length(family_key) BETWEEN 3 AND 400),
    band INTEGER NOT NULL CHECK (band BETWEEN 100 AND 3900),
    last_pieces INTEGER NOT NULL CHECK (last_pieces BETWEEN 2 AND 32),
    last_plies INTEGER NOT NULL CHECK (last_plies >= 1),
    last_rating INTEGER NOT NULL CHECK (last_rating BETWEEN 100 AND 4000),
    last_puzzle_id INTEGER NOT NULL CHECK (last_puzzle_id >= 1),
    presented INTEGER NOT NULL CHECK (presented >= 1),
    updated_at_ms INTEGER NOT NULL CHECK (updated_at_ms >= 0),
    PRIMARY KEY (account_id, motif, family_key, band)
) WITHOUT ROWID;
INSERT INTO training_puzzle_family_progress_new SELECT * FROM training_puzzle_family_progress;
DROP TABLE training_puzzle_family_progress;
ALTER TABLE training_puzzle_family_progress_new RENAME TO training_puzzle_family_progress;
