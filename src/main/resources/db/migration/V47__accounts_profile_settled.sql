-- When the profile's account ID became final (platform upgrade Part 2.1): either its own random ID,
-- or the ID of the Lichess account the copy's existing data is stored under, adopted so that data
-- stays where it is. Until then requests are still identified through Lichess.
ALTER TABLE accounts_profile ADD COLUMN settled_at_ms INTEGER;
-- The Lichess account the profile belongs to: the one whose data it adopted, or the first one
-- connected. Another Lichess account's data stays under its own ID, never mixed in (decision 14).
ALTER TABLE accounts_profile ADD COLUMN lichess_account_id TEXT CHECK (length(lichess_account_id) BETWEEN 1 AND 32);
