-- Stage 10 Part 4c: the two puzzle packages of a variation (docs/planning/03-delivery-plan.md,
-- owner decisions 2026-11-27): Opening and Middlegame puzzles of an opening family or variation,
-- rated 1800-2199, with the guided-course quality gates, hardest first.
--
-- The index holds only qualifying members, keyed in rating order per opening category and phase,
-- so the next Puzzle is one primary-key seek. Like the pattern-ladder index it is derived data,
-- rebuilt after every import, never on a request; selection joins training_puzzle_current.
CREATE TABLE training_puzzle_variation_member (
    category_id INTEGER NOT NULL,
    phase TEXT NOT NULL CHECK (phase IN ('opening', 'middlegame')),
    rating INTEGER NOT NULL,
    puzzle_id INTEGER NOT NULL,
    PRIMARY KEY (category_id, phase, rating, puzzle_id)
) WITHOUT ROWID;

CREATE TABLE training_puzzle_variation_count (
    category_id INTEGER NOT NULL,
    phase TEXT NOT NULL CHECK (phase IN ('opening', 'middlegame')),
    puzzle_count INTEGER NOT NULL CHECK (puzzle_count >= 1),
    PRIMARY KEY (category_id, phase)
) WITHOUT ROWID;

-- Where the account stopped in one package: the last presented Puzzle's rating and ID (packages
-- run from the highest rating down), and its position in the package.
CREATE TABLE training_puzzle_variation_progress (
    account_id TEXT NOT NULL CHECK (length(account_id) BETWEEN 1 AND 32),
    category_id INTEGER NOT NULL REFERENCES training_puzzle_category(id) ON DELETE RESTRICT,
    phase TEXT NOT NULL CHECK (phase IN ('opening', 'middlegame')),
    last_rating INTEGER NOT NULL CHECK (last_rating BETWEEN 100 AND 4000),
    last_puzzle_id INTEGER NOT NULL CHECK (last_puzzle_id >= 1),
    presented INTEGER NOT NULL CHECK (presented >= 1),
    updated_at_ms INTEGER NOT NULL CHECK (updated_at_ms >= 0),
    PRIMARY KEY (account_id, category_id, phase)
) WITHOUT ROWID;

-- Driven from the Puzzles that pass the rating range and gates (a few hundred thousand), whose
-- opening tags are split from the current observation and matched to their categories through the
-- (kind, classification_key) index. Starting from the opening categories' members instead visits
-- every tagged Puzzle and took over three minutes on the full library; this takes seconds and gave
-- the identical index (measured on the owner's library, 2026-11-30).
WITH RECURSIVE
gated (puzzle_id, rating, tags) AS (
    SELECT puzzle_id, rating, source_opening_tags FROM training_puzzle_current
    WHERE rating >= 1800 AND rating < 2200
      AND rating_deviation <= 90 AND popularity >= 80 AND play_count >= 200
      AND source_opening_tags <> ''
),
phased (puzzle_id, rating, phase, tags) AS (
    SELECT g.puzzle_id, g.rating, phase.classification_key, g.tags
    FROM gated g
    JOIN training_puzzle_category phase
      ON phase.kind = 'theme' AND phase.classification_key IN ('opening', 'middlegame')
    JOIN training_puzzle_category_member pm ON pm.category_id = phase.id AND pm.puzzle_id = g.puzzle_id
),
split (puzzle_id, rating, phase, tag, rest) AS (
    SELECT puzzle_id, rating, phase, '', tags || ' ' FROM phased
    UNION ALL
    SELECT puzzle_id, rating, phase, substr(rest, 1, instr(rest, ' ') - 1), substr(rest, instr(rest, ' ') + 1)
    FROM split WHERE rest <> ''
)
INSERT OR IGNORE INTO training_puzzle_variation_member (category_id, phase, rating, puzzle_id)
SELECT opening.id, s.phase, s.rating, s.puzzle_id
FROM split s
JOIN training_puzzle_category opening
  ON opening.kind IN ('opening_family', 'opening_variation') AND opening.classification_key = s.tag
WHERE s.tag <> '';

INSERT INTO training_puzzle_variation_count (category_id, phase, puzzle_count)
SELECT category_id, phase, COUNT(*)
FROM training_puzzle_variation_member
GROUP BY category_id, phase;
