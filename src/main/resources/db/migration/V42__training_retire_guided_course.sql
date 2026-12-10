-- Thinking Guide Part 4 (owner decision, 2026-12-10; docs/planning/15-thinking-guide.md, decision 4):
-- the Grandmaster Thinking Method's lessons were removed, so their progress tables go. The 12
-- exercises' Lichess Puzzles stay in the Puzzle Library with their exercise references, and their
-- attempts stay in the Training Lists (training_puzzle_attempt rows with entry 'method').
DROP TABLE training_course_exercise_attempt;
DROP TABLE training_course_exercise_progress;
DROP TABLE training_course_lesson_progress;
