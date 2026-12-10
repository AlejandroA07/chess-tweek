-- Openings Puzzles Part 3 (docs/planning/14-openings-puzzles.md, owner decision 8): Puzzle Loop is
-- replaced by Openings Puzzles, so its positions, collection state, exercises, decisions, and
-- answers (migrations V28 and V29) are deleted. Children first; their indexes go with them.
DROP TABLE training_loop_answer;
DROP TABLE training_loop_decision;
DROP TABLE training_loop_exercise;
DROP TABLE training_loop_collection;
DROP TABLE training_loop_game_position;
