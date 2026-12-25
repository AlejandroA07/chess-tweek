package com.chesstweek.games.api;

/**
 * The games whose puzzles the owner solved in one Test mode run (docs/specs/game-test-mode.md,
 * decision 5). The mark stays until the game is deleted.
 */
public interface SolvedGames {

    /** Marks the account's stored game; marking again, or a game that is not stored, changes nothing. */
    void markSolved(String accountId, GameRef game);

    boolean isSolved(String accountId, GameRef game);
}
