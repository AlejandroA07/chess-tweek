-- The local profile (platform upgrade Part 2.1): who uses this copy, created on first start.
-- One row at most; the id is internal and fits the account-ID pattern the stores check.
CREATE TABLE accounts_profile (
    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
    id TEXT NOT NULL UNIQUE CHECK (length(id) BETWEEN 1 AND 32),
    display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 40),
    created_at_ms INTEGER NOT NULL
);
