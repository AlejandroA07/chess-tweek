-- Stage 10 Part 4c follow-up (owner decision, 2026-11-30): a variation package holds at most its
-- 1,000 hardest Puzzles, in the order the packages are played (highest rating, then the higher
-- Puzzle ID). The index rebuild after every import applies the same cap.
DELETE FROM training_puzzle_variation_member
WHERE (category_id, phase, rating, puzzle_id) IN (
    SELECT category_id, phase, rating, puzzle_id FROM (
        SELECT category_id, phase, rating, puzzle_id,
               ROW_NUMBER() OVER (
                   PARTITION BY category_id, phase
                   ORDER BY rating DESC, puzzle_id DESC) AS position
        FROM training_puzzle_variation_member)
    WHERE position > 1000);

DELETE FROM training_puzzle_variation_count;

INSERT INTO training_puzzle_variation_count (category_id, phase, puzzle_count)
SELECT category_id, phase, COUNT(*)
FROM training_puzzle_variation_member
GROUP BY category_id, phase;
