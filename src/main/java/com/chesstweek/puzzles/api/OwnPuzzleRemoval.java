package com.chesstweek.puzzles.api;

import com.chesstweek.games.api.GameRef;

/**
 * Removes Own Puzzles for good, with their attempts, Training List places and session entries.
 * Every call is scoped to one account and runs in one transaction.
 */
public interface OwnPuzzleRemoval {

    /** Removes the Own Puzzles made from one game and returns how many there were. */
    int removeGame(String accountId, GameRef game);

    /** Removes every Own Puzzle of the account and returns how many there were. */
    int removeAll(String accountId);
}
