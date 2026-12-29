-- Whether the most common moves were shown at any point of a game (docs/specs/bot-games.md, "The most
-- common moves"). Such a game counts in no rating.
ALTER TABLE training_bot_game ADD COLUMN common_moves INTEGER NOT NULL DEFAULT 0 CHECK (common_moves IN (0, 1));
