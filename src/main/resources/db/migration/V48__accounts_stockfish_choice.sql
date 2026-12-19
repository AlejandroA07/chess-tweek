-- The Stockfish file the owner chose in Settings (platform upgrade Part 3.2, owner decisions 23
-- and 24). One row at most; without it the app finds Stockfish on the PATH or Homebrew's places.
CREATE TABLE accounts_stockfish_choice (
    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
    path TEXT NOT NULL CHECK (length(path) BETWEEN 2 AND 1024 AND substr(path, 1, 1) = '/'),
    chosen_at_ms INTEGER NOT NULL CHECK (chosen_at_ms >= 0)
);
