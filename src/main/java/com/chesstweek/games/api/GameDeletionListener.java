package com.chesstweek.games.api;

/**
 * Hears about a game being deleted, inside the deletion's transaction, to remove what another
 * module made from it. A failure stops the deletion, so nothing is left half deleted.
 */
@FunctionalInterface
public interface GameDeletionListener {

    void deleting(String accountId, GameRef game);
}
