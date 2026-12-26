-- The two large family tables no longer compare every row with the list of tactics
-- (docs/specs/pattern-families.md, decision 17, 2026-12-27).
--
-- SQLite goes through the list of V63 for each row it writes. With a full library that took 5 of the 8
-- seconds in which an import rebuilds the packages, while no other write can happen. Only the application
-- writes these tables, from its own list of tactics, and the two small tables keep the check. Every row is kept.
CREATE TABLE training_puzzle_family_fingerprint_new (
    motif TEXT NOT NULL CHECK (length(motif) BETWEEN 3 AND 20),
    puzzle_id INTEGER NOT NULL CHECK (puzzle_id >= 1),
    rules_version INTEGER NOT NULL CHECK (rules_version >= 0),
    family_key TEXT CHECK (family_key IS NULL OR length(family_key) BETWEEN 3 AND 400),
    pieces INTEGER NOT NULL CHECK (pieces BETWEEN 2 AND 32),
    plies INTEGER NOT NULL CHECK (plies >= 1),
    PRIMARY KEY (motif, puzzle_id)
) WITHOUT ROWID;
INSERT INTO training_puzzle_family_fingerprint_new SELECT * FROM training_puzzle_family_fingerprint;
DROP TABLE training_puzzle_family_fingerprint;
ALTER TABLE training_puzzle_family_fingerprint_new RENAME TO training_puzzle_family_fingerprint;

CREATE TABLE training_puzzle_family_member_new (
    motif TEXT NOT NULL CHECK (length(motif) BETWEEN 3 AND 20),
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
