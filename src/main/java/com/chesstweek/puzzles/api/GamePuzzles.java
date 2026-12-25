package com.chesstweek.puzzles.api;

import java.util.List;
import java.util.Optional;

import org.jspecify.annotations.Nullable;

import com.chesstweek.games.api.GameRef;
import com.chesstweek.puzzles.api.PuzzleTraining.TrainingList;

/**
 * One game's Own Puzzles in the order of its moves, and Test mode, which goes through them from
 * first to last (docs/specs/game-test-mode.md, decisions 1, 5 and 8). Each puzzle is an ordinary
 * Own Puzzle attempt, answered through {@link OwnPuzzleTraining}, so the Training List rules apply
 * unchanged. Discarded puzzles are left out.
 */
public interface GamePuzzles {

    /**
     * The game's puzzles by move. A game analyzed before it had any gets them first, from its
     * stored My Moves analysis; empty when it has no such analysis or no labelled move.
     */
    List<GamePuzzle> prepare(String accountId, GameRef game);

    /** Starts a run over the game's puzzles, replacing the account's last one; empty without puzzles. */
    Optional<Run> startRun(String accountId, GameRef game);

    /**
     * The run's next unfinished puzzle, started again when it was left; or, once every puzzle is
     * finished, the run's result. A run with every puzzle solved and none revealed marks the game as
     * solved. Empty when the run is not the account's newest or its puzzles are gone.
     */
    Optional<RunStep> next(String accountId, long runId);

    /** {@code list} is null for a puzzle that is still New. */
    record GamePuzzle(OwnPuzzleTraining.OwnPuzzle puzzle, @Nullable TrainingList list) {}

    record Run(long runId, int total) {}

    /** {@code attempt} and {@code position} are of the next puzzle; {@code result} ends the run instead. */
    record RunStep(OwnPuzzleTraining.@Nullable Attempt attempt, int position, int total, @Nullable RunResult result) {}

    /** {@code solved} counts the puzzles whose solution was not revealed. */
    record RunResult(int solved, boolean passed) {}
}
