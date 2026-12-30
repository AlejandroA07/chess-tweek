-- A game against Stockfish can end as a draw by agreement (docs/specs/bot-games.md, "Draw").
--
-- As in V53: this only widens a CHECK and leaves every stored row valid, so the table's text is
-- edited in the schema (sqlite.org, "ALTER TABLE", section 7). The table made and dropped below
-- changes the schema version, so every connection reads the schema again.
PRAGMA writable_schema = ON;

UPDATE sqlite_schema
SET sql = replace(sql, '''resignation'', ''timeout''', '''resignation'', ''timeout'', ''agreement''')
WHERE type = 'table' AND name = 'training_bot_game';

PRAGMA writable_schema = RESET;

CREATE TABLE training_bot_game_schema_change (id INTEGER PRIMARY KEY);
DROP TABLE training_bot_game_schema_change;
