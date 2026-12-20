package com.chesstweek.games.api;

import java.time.Instant;

@FunctionalInterface
public interface GameRetrieval {

    GameRetrievalResult retrieve(
            String accessToken,
            String accountId,
            String username,
            int count,
            Instant before);
}
