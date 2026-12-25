package com.chesstweek.puzzles.application;

import java.util.List;
import java.util.Optional;
import java.util.function.Supplier;

import com.chesstweek.games.api.GameRef;

/** Test mode runs over one game's Own Puzzles. Every call is scoped to one account. */
public interface GameRunStore {

    <T> T inTransaction(Supplier<T> work);

    /** Whether the game has any Own Puzzle, discarded ones included. */
    boolean hasPuzzles(String accountId, GameRef game);

    /** The game's Own Puzzles that are not discarded, in move order. */
    List<Long> puzzles(String accountId, GameRef game);

    /** Replaces the account's runs with a new one over {@code puzzles}, in their order. */
    long start(String accountId, GameRef game, List<Long> puzzles, long nowMillis);

    /** The game a run goes through. */
    Optional<GameRef> game(String accountId, long runId);

    /** The run's puzzles in order, without those discarded since it started. */
    List<Item> items(String accountId, long runId);

    /** Records the attempt a run's puzzle is answered with. */
    void attach(long runId, long puzzleId, long attemptId);

    /** {@code completed} and {@code revealed} are of the puzzle's attempt in this run. */
    record Item(long puzzleId, boolean completed, boolean revealed) {}
}
