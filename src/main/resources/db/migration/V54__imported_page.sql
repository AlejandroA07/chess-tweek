-- The Imported page (docs/specs/imported-page.md): 'import' becomes a fourth source of stored games,
-- so an imported game opens in the game view, and imports get their own tables.
--
-- As in V53, these changes only widen a CHECK and leave every stored row valid and unchanged, so
-- they edit the tables' text in the schema (sqlite.org, "ALTER TABLE", section 7). The tables
-- created below change the schema version, so every connection reads the schema again.
PRAGMA writable_schema = ON;

UPDATE sqlite_schema
SET sql = replace(sql, 'source IN (''lichess'', ''chesscom'', ''bot'')',
    'source IN (''lichess'', ''chesscom'', ''bot'', ''import'')')
WHERE type = 'table'
  AND name IN (
      'game_review_game', 'game_review_analysis_version', 'game_review_position_index_game',
      'game_review_game_position', 'game_review_favorite', 'game_review_deleted_game',
      'game_review_solved_game', 'game_review_move_note', 'training_own_puzzle', 'training_own_puzzle_run');

UPDATE sqlite_schema
SET sql = replace(sql, '(source = ''bot'' AND length(game_id) = 16', '(source IN (''bot'', ''import'') AND length(game_id) = 16')
WHERE type = 'table' AND name IN ('game_review_game', 'game_review_analysis_version');

PRAGMA writable_schema = RESET;

-- One import: what the owner pasted or opened at once, under the title they gave it.
CREATE TABLE training_import (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 32),
    title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 100),
    created_at_ms INTEGER NOT NULL CHECK (created_at_ms >= 0)
);

CREATE INDEX training_import_account ON training_import (account_id, id DESC);

-- The import's package: its positions in the order they were written.
CREATE TABLE training_import_position (
    import_id INTEGER NOT NULL REFERENCES training_import (id) ON DELETE CASCADE,
    number INTEGER NOT NULL CHECK (number BETWEEN 1 AND 2000),
    fen TEXT NOT NULL CHECK (length(fen) BETWEEN 20 AND 100),
    -- Space-separated UCI moves, the side to move first; null for a position that is only shown.
    solution_uci TEXT CHECK (length(solution_uci) BETWEEN 4 AND 7200),
    name TEXT CHECK (length(name) BETWEEN 1 AND 200),
    comment TEXT CHECK (length(comment) BETWEEN 1 AND 2000),
    -- How the owner last left it: solved, solution shown, or only looked at. Null when still to do.
    progress TEXT CHECK (progress IN ('solved', 'shown', 'seen')),
    PRIMARY KEY (import_id, number),
    CHECK (progress IS NULL OR (progress = 'seen') = (solution_uci IS NULL))
) WITHOUT ROWID;

-- The import's games: what the PGN said about each; the moves are in game_review_game.
CREATE TABLE training_import_game (
    import_id INTEGER NOT NULL REFERENCES training_import (id) ON DELETE CASCADE,
    number INTEGER NOT NULL CHECK (number BETWEEN 1 AND 2000),
    game_id TEXT NOT NULL UNIQUE CHECK (length(game_id) = 16 AND game_id NOT GLOB '*[^a-z0-9]*'),
    white TEXT NOT NULL CHECK (length(white) BETWEEN 1 AND 64),
    black TEXT NOT NULL CHECK (length(black) BETWEEN 1 AND 64),
    white_rating INTEGER CHECK (white_rating BETWEEN 0 AND 5000),
    black_rating INTEGER CHECK (black_rating BETWEEN 0 AND 5000),
    event TEXT CHECK (length(event) BETWEEN 1 AND 200),
    -- As the PGN wrote it, such as 1851.06.21 or 1851.
    played_on TEXT CHECK (length(played_on) BETWEEN 4 AND 10),
    result TEXT NOT NULL CHECK (result IN ('1-0', '0-1', '1/2-1/2', '*')),
    moves INTEGER NOT NULL CHECK (moves BETWEEN 1 AND 600),
    PRIMARY KEY (import_id, number)
) WITHOUT ROWID;
