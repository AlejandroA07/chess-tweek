package com.chesstweek.games.application;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import com.chesstweek.games.api.CatalogGame;
import com.chesstweek.games.api.GameCatalogWriteResult;
import com.chesstweek.games.api.GameRef;

public interface GameCatalogStore {

    /** Stores the games, except those the owner deleted, which are skipped and not counted. */
    GameCatalogWriteResult save(String accountId, List<CatalogGame> games, Instant retrievedAt);

    /** When the account's most recently finished game from the site ended, deleted ones included, if any. */
    Optional<Instant> latestEndedAt(String accountId, GameRef.Source source);
}
