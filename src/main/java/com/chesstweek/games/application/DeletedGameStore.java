package com.chesstweek.games.application;

import java.time.Instant;

import com.chesstweek.games.api.GameDeletion.DeletedPage;
import com.chesstweek.games.api.GameRef;

/** Moves games between the catalog and the deleted games. Every call is scoped to one account. */
public interface DeletedGameStore {

    /**
     * Runs {@code related}, then removes the game with its analyses and keeps its row among the
     * deleted games, in one transaction. False, without running {@code related}, when the account
     * has no such game.
     */
    boolean delete(String accountId, GameRef game, Instant deletedAt, Runnable related);

    DeletedPage page(String accountId, int offset, int limit);

    boolean contains(String accountId, GameRef game);

    /** Puts a deleted game back in one transaction; false when it is not a deleted game. */
    boolean restore(String accountId, GameRef game);
}
