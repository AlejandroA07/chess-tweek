-- Thinking Guide Part 2 (owner decisions, 2026-12-10; docs/planning/15-thinking-guide.md): a line
-- the owner finished in one card and kept, where the next card starts. The moves are the whole
-- game from the starting position in UCI, separated by spaces; the card's own moves start at
-- card_start_ply. The service plays every move and checks the card's end rule before a line is
-- kept. Keeping the same line from the same card twice keeps it once.
CREATE TABLE training_guide_line (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 32),
    card TEXT NOT NULL CHECK (card IN ('opening-readiness', 'active-middlegame', 'calculation-and-plans')),
    owner_side TEXT NOT NULL CHECK (owner_side IN ('white', 'black')),
    moves TEXT NOT NULL CHECK (length(moves) BETWEEN 4 AND 1200),
    card_start_ply INTEGER NOT NULL CHECK (card_start_ply >= 0),
    kept_at_ms INTEGER NOT NULL CHECK (kept_at_ms >= 0),
    UNIQUE (account_id, card, moves)
);

CREATE INDEX training_guide_line_account ON training_guide_line (account_id, card, kept_at_ms DESC, id DESC);
