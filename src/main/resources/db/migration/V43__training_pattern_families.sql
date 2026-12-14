-- Stage 9B Part 1: fork families (docs/planning/17-pattern-families.md, owner decisions 2026-12-14).
--
-- A family is the Puzzles of one motif whose solution has the same moves before the pattern and
-- the same pattern, without squares (training.internal.families.ForkFingerprints). A package is a
-- family within one 200-point rating band from 1500 to 2299, shown only with at least 10 Puzzles.
--
-- Fingerprints need the chess rules, so they are computed in Java, not here: once at the first
-- start after this migration, before the web server accepts requests, and for new Puzzles inside
-- every import. Like the ladder index, these tables are derived data without foreign keys to the
-- Puzzle tables.

-- One motif's fingerprint of one Puzzle under one rules version. family_key is NULL when the
-- Puzzle shows no such pattern. A fingerprint of an older rules version is computed again.
CREATE TABLE training_puzzle_family_fingerprint (
    motif TEXT NOT NULL CHECK (motif IN ('fork')),
    puzzle_id INTEGER NOT NULL CHECK (puzzle_id >= 1),
    rules_version INTEGER NOT NULL CHECK (rules_version >= 0),
    family_key TEXT CHECK (family_key IS NULL OR length(family_key) BETWEEN 3 AND 400),
    pieces INTEGER NOT NULL CHECK (pieces BETWEEN 2 AND 32),
    plies INTEGER NOT NULL CHECK (plies >= 1),
    PRIMARY KEY (motif, puzzle_id)
) WITHOUT ROWID;

-- The quality-gated members of every shown package, keyed in the order a package is played:
-- fewest pieces on the board, then the shorter solution, then the lower rating, then Puzzle ID.
-- band is the package's lower rating bound. Rebuilt after every import and every fill.
CREATE TABLE training_puzzle_family_member (
    motif TEXT NOT NULL CHECK (motif IN ('fork')),
    family_key TEXT NOT NULL CHECK (length(family_key) BETWEEN 3 AND 400),
    band INTEGER NOT NULL CHECK (band IN (1500, 1700, 1900, 2100)),
    pieces INTEGER NOT NULL CHECK (pieces BETWEEN 2 AND 32),
    plies INTEGER NOT NULL CHECK (plies >= 1),
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1500 AND 2299),
    puzzle_id INTEGER NOT NULL CHECK (puzzle_id >= 1),
    PRIMARY KEY (motif, family_key, band, pieces, plies, rating, puzzle_id)
) WITHOUT ROWID;

-- The size of every shown package, so no request counts members.
CREATE TABLE training_puzzle_family_package (
    motif TEXT NOT NULL CHECK (motif IN ('fork')),
    family_key TEXT NOT NULL CHECK (length(family_key) BETWEEN 3 AND 400),
    band INTEGER NOT NULL CHECK (band IN (1500, 1700, 1900, 2100)),
    puzzle_count INTEGER NOT NULL CHECK (puzzle_count >= 10),
    PRIMARY KEY (motif, family_key, band)
) WITHOUT ROWID;

-- Where the account stopped in one package: the last presented Puzzle's place in the package
-- order, and how many Puzzles of the package that covers. The place is a position, not a
-- reference, so it stays valid when that Puzzle later leaves the package.
CREATE TABLE training_puzzle_family_progress (
    account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 32),
    motif TEXT NOT NULL CHECK (motif IN ('fork')),
    family_key TEXT NOT NULL CHECK (length(family_key) BETWEEN 3 AND 400),
    band INTEGER NOT NULL CHECK (band IN (1500, 1700, 1900, 2100)),
    last_pieces INTEGER NOT NULL CHECK (last_pieces BETWEEN 2 AND 32),
    last_plies INTEGER NOT NULL CHECK (last_plies >= 1),
    last_rating INTEGER NOT NULL CHECK (last_rating BETWEEN 1500 AND 2299),
    last_puzzle_id INTEGER NOT NULL CHECK (last_puzzle_id >= 1),
    presented INTEGER NOT NULL CHECK (presented >= 1),
    updated_at_ms INTEGER NOT NULL CHECK (updated_at_ms >= 0),
    PRIMARY KEY (account_id, motif, family_key, band)
) WITHOUT ROWID;
