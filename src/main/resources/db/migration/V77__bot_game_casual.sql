-- A game is rated or casual from the start (docs/specs/bot-games.md, "Rated and casual"). A game that
-- showed the most common moves counted nowhere, which is what a casual game is, so its mark becomes
-- the mode. A casual game has no clock.
ALTER TABLE training_bot_game RENAME COLUMN common_moves TO casual;

UPDATE training_bot_game SET timed = 0, owner_since_ms = NULL WHERE casual = 1 AND ending IS NULL;
