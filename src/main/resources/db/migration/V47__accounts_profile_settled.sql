-- When the profile's account ID became final (platform upgrade Part 2.1): either its own random ID,
-- or the ID of the Lichess account the copy's existing data is stored under, adopted so that data
-- stays where it is. Until then requests are still identified through Lichess.
ALTER TABLE accounts_profile ADD COLUMN settled_at_ms INTEGER;
