package com.chesstweek.games.api;

import java.time.Instant;

@FunctionalInterface
public interface GameRetrieval {

    /**
     * Gets a batch of the owner's finished Lichess games and stores them under {@code accountId}.
     * The owner is the player whose Lichess ID is {@code lichessAccountId}; the two IDs differ when
     * the local profile's data is kept under its own ID (owner decision 14).
     */
    GameRetrievalResult retrieve(
            String accessToken,
            String accountId,
            String lichessAccountId,
            String username,
            int count,
            Instant before);
}
