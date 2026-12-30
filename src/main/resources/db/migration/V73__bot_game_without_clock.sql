-- Whether the owner plays a game with a clock (docs/specs/bot-games.md, "The timer"). Every earlier
-- game had one. Without it the minutes only remember what the timer was set to.
ALTER TABLE training_bot_game ADD COLUMN timed INTEGER NOT NULL DEFAULT 1 CHECK (timed IN (0, 1));
