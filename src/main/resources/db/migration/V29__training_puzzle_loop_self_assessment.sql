-- Stage 10B Part 2b: the player's own comparison of each committed Puzzle Loop answer with the
-- reference line, as Guided Reasoning keeps it. It never changes the checked move result.
ALTER TABLE training_loop_answer ADD COLUMN self_assessment TEXT CHECK (
    self_assessment IS NULL OR self_assessment IN ('matched', 'partly', 'missed')
);
