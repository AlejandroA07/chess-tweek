-- Openings Puzzles Part 3 (docs/specs/openings-puzzles.md, owner decision 8): Puzzle Loop is
-- retired, so its data from V28 and V29 is deleted. Openings Puzzles replaced it and keeps its own
-- tables; Own Puzzles, Guided Reasoning, and Guided Game never read these.
DROP TABLE training_loop_answer;
DROP TABLE training_loop_decision;
DROP TABLE training_loop_exercise;
DROP TABLE training_loop_collection;
DROP TABLE training_loop_game_position;
