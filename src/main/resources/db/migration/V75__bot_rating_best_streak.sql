-- The longest run of wins at each rating (docs/specs/bot-games.md, "The records"). Earlier runs were
-- not kept, so it starts at what is still known: the present run, and five for a beaten rating.
ALTER TABLE training_bot_rating ADD COLUMN best_streak INTEGER NOT NULL DEFAULT 0 CHECK (best_streak >= 0);

UPDATE training_bot_rating SET best_streak = max(streak, CASE WHEN beaten_at_ms IS NULL THEN 0 ELSE 5 END);
