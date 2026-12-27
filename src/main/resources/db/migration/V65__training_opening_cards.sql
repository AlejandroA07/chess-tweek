-- My Openings (docs/specs/my-openings.md): a card for each opening the owner adds, and the
-- variations saved on it. Keys and names are those of the Lichess opening categories; the name is
-- kept so a card still shows when the Puzzle library has no Puzzles for it. A variation can belong
-- to another opening than its card's. Nothing is added for the owner.
CREATE TABLE training_opening_card (
    account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 32),
    opening_key TEXT NOT NULL CHECK (length(opening_key) BETWEEN 1 AND 120),
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 300),
    position INTEGER NOT NULL CHECK (position >= 0),
    PRIMARY KEY (account_id, opening_key)
) WITHOUT ROWID;

CREATE TABLE training_opening_card_variation (
    account_id TEXT NOT NULL,
    opening_key TEXT NOT NULL,
    variation_key TEXT NOT NULL CHECK (length(variation_key) BETWEEN 1 AND 120),
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 300),
    position INTEGER NOT NULL CHECK (position >= 0),
    PRIMARY KEY (account_id, opening_key, variation_key),
    FOREIGN KEY (account_id, opening_key)
        REFERENCES training_opening_card (account_id, opening_key) ON DELETE CASCADE
) WITHOUT ROWID;
