-- Pattern ladders and the Thinking Guide were removed (owner decisions, 2026-12-24; issues #231 and
-- #232), so their stored data goes: each account's place in a ladder package, the fast ladder runs,
-- the ladder band counts, and the Thinking Guide's kept lines. The quality-gated pattern index,
-- training_puzzle_ladder_member, stays: Fork families build their packages from it.
DROP TABLE training_puzzle_fast_ladder_item;
DROP TABLE training_puzzle_fast_ladder;
DROP TABLE training_puzzle_ladder_progress;
DROP TABLE training_puzzle_ladder_band;
DROP TABLE training_guide_line;
