-- Every Lichess tactic can have families (docs/specs/pattern-families.md, decision 15, 2026-12-26).
--
-- As in V55, V58 and V59, the four family tables are made again with every row kept, and only the
-- motifs they accept change. The list holds every motif, advanced theme and named mate of Lichess, so
-- the parts of issue #265 after the named mates need no other migration. The fingerprints need the
-- chess rules, so the application fills them at its next start.
CREATE TABLE training_puzzle_family_fingerprint_new (
    motif TEXT NOT NULL CHECK (motif IN (
        'fork', 'pin', 'skewer', 'discoveredAttack', 'anastasiaMate', 'arabianMate',
        'backRankMate', 'balestraMate', 'blindSwineMate', 'bodenMate', 'cornerMate',
        'doubleBishopMate', 'dovetailMate', 'epauletteMate', 'hookMate', 'killBoxMate',
        'morphysMate', 'operaMate', 'pillsburysMate', 'smotheredMate', 'swallowstailMate',
        'triangleMate', 'vukovicMate', 'advancedPawn', 'attackingF2F7', 'capturingDefender',
        'doubleCheck', 'exposedKing', 'hangingPiece', 'kingsideAttack', 'queensideAttack',
        'sacrifice', 'trappedPiece', 'attraction', 'clearance', 'collinearMove', 'defensiveMove',
        'deflection', 'discoveredCheck', 'interference', 'intermezzo', 'quietMove', 'xRayAttack',
        'zugzwang')),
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
    motif TEXT NOT NULL CHECK (motif IN (
        'fork', 'pin', 'skewer', 'discoveredAttack', 'anastasiaMate', 'arabianMate',
        'backRankMate', 'balestraMate', 'blindSwineMate', 'bodenMate', 'cornerMate',
        'doubleBishopMate', 'dovetailMate', 'epauletteMate', 'hookMate', 'killBoxMate',
        'morphysMate', 'operaMate', 'pillsburysMate', 'smotheredMate', 'swallowstailMate',
        'triangleMate', 'vukovicMate', 'advancedPawn', 'attackingF2F7', 'capturingDefender',
        'doubleCheck', 'exposedKing', 'hangingPiece', 'kingsideAttack', 'queensideAttack',
        'sacrifice', 'trappedPiece', 'attraction', 'clearance', 'collinearMove', 'defensiveMove',
        'deflection', 'discoveredCheck', 'interference', 'intermezzo', 'quietMove', 'xRayAttack',
        'zugzwang')),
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
    motif TEXT NOT NULL CHECK (motif IN (
        'fork', 'pin', 'skewer', 'discoveredAttack', 'anastasiaMate', 'arabianMate',
        'backRankMate', 'balestraMate', 'blindSwineMate', 'bodenMate', 'cornerMate',
        'doubleBishopMate', 'dovetailMate', 'epauletteMate', 'hookMate', 'killBoxMate',
        'morphysMate', 'operaMate', 'pillsburysMate', 'smotheredMate', 'swallowstailMate',
        'triangleMate', 'vukovicMate', 'advancedPawn', 'attackingF2F7', 'capturingDefender',
        'doubleCheck', 'exposedKing', 'hangingPiece', 'kingsideAttack', 'queensideAttack',
        'sacrifice', 'trappedPiece', 'attraction', 'clearance', 'collinearMove', 'defensiveMove',
        'deflection', 'discoveredCheck', 'interference', 'intermezzo', 'quietMove', 'xRayAttack',
        'zugzwang')),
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
    motif TEXT NOT NULL CHECK (motif IN (
        'fork', 'pin', 'skewer', 'discoveredAttack', 'anastasiaMate', 'arabianMate',
        'backRankMate', 'balestraMate', 'blindSwineMate', 'bodenMate', 'cornerMate',
        'doubleBishopMate', 'dovetailMate', 'epauletteMate', 'hookMate', 'killBoxMate',
        'morphysMate', 'operaMate', 'pillsburysMate', 'smotheredMate', 'swallowstailMate',
        'triangleMate', 'vukovicMate', 'advancedPawn', 'attackingF2F7', 'capturingDefender',
        'doubleCheck', 'exposedKing', 'hangingPiece', 'kingsideAttack', 'queensideAttack',
        'sacrifice', 'trappedPiece', 'attraction', 'clearance', 'collinearMove', 'defensiveMove',
        'deflection', 'discoveredCheck', 'interference', 'intermezzo', 'quietMove', 'xRayAttack',
        'zugzwang')),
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
