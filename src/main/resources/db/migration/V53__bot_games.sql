-- Bot games (docs/specs/bot-games.md): 'bot' becomes a third source of stored games, Practice
-- positions takes every rating a bot game takes, and the bot games themselves get their tables.
--
-- SQLite cannot alter a CHECK. These changes only widen a CHECK and leave every stored row valid
-- and unchanged on disk, so they follow SQLite's documented procedure for that case (sqlite.org,
-- "ALTER TABLE", section 7): the table's text is edited in the schema, inside the migration's
-- transaction. The tables created below change the schema version, so every connection reads the
-- schema again. Rebuilding the eleven tables would copy every game, analysis and Own Puzzle.
PRAGMA writable_schema = ON;

UPDATE sqlite_schema
SET sql = replace(sql, 'source IN (''lichess'', ''chesscom'')', 'source IN (''lichess'', ''chesscom'', ''bot'')')
WHERE type = 'table'
  AND name IN (
      'game_review_game', 'game_review_analysis_version', 'game_review_position_index_game',
      'game_review_game_position', 'game_review_favorite', 'game_review_deleted_game',
      'game_review_solved_game', 'game_review_move_note', 'training_own_puzzle', 'training_own_puzzle_run');

UPDATE sqlite_schema
SET sql = replace(sql, '(source = ''lichess'' AND length(game_id) BETWEEN 8 AND 32)',
    '(source = ''lichess'' AND length(game_id) BETWEEN 8 AND 32)
        OR (source = ''bot'' AND length(game_id) = 16 AND game_id NOT GLOB ''*[^a-z0-9]*'')')
WHERE type = 'table' AND name IN ('game_review_game', 'game_review_analysis_version');

-- 3200 stands for full strength.
UPDATE sqlite_schema
SET sql = replace(sql, 'rating BETWEEN 1320 AND 3190', 'rating BETWEEN 400 AND 3200')
WHERE type = 'table' AND name = 'training_guided_game';

PRAGMA writable_schema = RESET;

-- The account's game being played, or its last one, whose settings start the next.
CREATE TABLE training_bot_game (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 32),
    owner_side TEXT NOT NULL CHECK (owner_side IN ('white', 'black')),
    rating INTEGER NOT NULL CHECK (rating BETWEEN 400 AND 3200 AND rating % 50 = 0),
    minutes INTEGER NOT NULL CHECK (minutes BETWEEN 1 AND 180),
    -- The position in training_bot_game_opening of the opening the bot plays, if any.
    opening_position INTEGER CHECK (opening_position >= 0),
    ply INTEGER NOT NULL DEFAULT 0 CHECK (ply BETWEEN 0 AND 600),
    -- Space-separated UCI moves, and the mover's time left after each in hundredths of a second.
    moves_uci TEXT NOT NULL DEFAULT '' CHECK (length(moves_uci) <= 3600),
    clocks TEXT NOT NULL DEFAULT '' CHECK (length(clocks) <= 6000),
    owner_ms INTEGER NOT NULL CHECK (owner_ms >= 0),
    bot_ms INTEGER NOT NULL CHECK (bot_ms >= 0),
    -- When the owner's clock started running for this move; null while it stands still.
    owner_since_ms INTEGER CHECK (owner_since_ms >= 0),
    started_at_ms INTEGER NOT NULL CHECK (started_at_ms >= 0),
    finished_at_ms INTEGER CHECK (finished_at_ms >= started_at_ms),
    ending TEXT CHECK (ending IN (
        'checkmate', 'stalemate', 'insufficient_material', 'threefold_repetition',
        'fifty_move_rule', 'move_limit', 'resignation', 'timeout')),
    result TEXT CHECK (result IN ('win', 'draw', 'loss')),
    -- The finished game's ID in Games.
    stored_game_id TEXT CHECK (length(stored_game_id) = 16),
    CHECK ((ending IS NULL) = (result IS NULL)
        AND (ending IS NULL) = (finished_at_ms IS NULL)
        AND (ending IS NULL) = (stored_game_id IS NULL)),
    CHECK (ending IS NULL OR owner_since_ms IS NULL)
);

-- One game at a time.
CREATE UNIQUE INDEX training_bot_game_current ON training_bot_game (account_id) WHERE ending IS NULL;

-- The openings chosen for a game: a repertoire, or a name from the opening list.
CREATE TABLE training_bot_game_opening (
    game_id INTEGER NOT NULL REFERENCES training_bot_game (id) ON DELETE CASCADE,
    position INTEGER NOT NULL CHECK (position BETWEEN 0 AND 49),
    repertoire_id INTEGER CHECK (repertoire_id > 0),
    opening_name TEXT CHECK (length(opening_name) BETWEEN 1 AND 160),
    PRIMARY KEY (game_id, position),
    CHECK ((repertoire_id IS NULL) <> (opening_name IS NULL))
) WITHOUT ROWID;

-- Results and the current streak at each rating; five wins in a row beat it, for good.
CREATE TABLE training_bot_rating (
    account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 32),
    rating INTEGER NOT NULL CHECK (rating BETWEEN 400 AND 3200 AND rating % 50 = 0),
    wins INTEGER NOT NULL DEFAULT 0 CHECK (wins >= 0),
    draws INTEGER NOT NULL DEFAULT 0 CHECK (draws >= 0),
    losses INTEGER NOT NULL DEFAULT 0 CHECK (losses >= 0),
    streak INTEGER NOT NULL DEFAULT 0 CHECK (streak BETWEEN 0 AND wins),
    beaten_at_ms INTEGER CHECK (beaten_at_ms >= 0),
    PRIMARY KEY (account_id, rating)
) WITHOUT ROWID;
