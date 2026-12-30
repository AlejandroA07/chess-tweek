-- One win is a run of one (docs/specs/bot-games.md, "The page"). V75 left ratings with earlier wins
-- but no present run at zero.
UPDATE training_bot_rating SET best_streak = 1 WHERE best_streak = 0 AND wins > 0;
