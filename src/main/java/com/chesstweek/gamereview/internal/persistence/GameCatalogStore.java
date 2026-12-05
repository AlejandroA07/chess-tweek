package com.chesstweek.gamereview.internal.persistence;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import com.chesstweek.gamereview.CatalogGame;
import com.chesstweek.gamereview.GameCatalogWriteResult;
import com.chesstweek.gamereview.GameRef;

public interface GameCatalogStore {

    GameCatalogWriteResult save(String accountId, List<CatalogGame> games, Instant retrievedAt);

    /** When the account's most recently finished stored game from the site ended, if it has any. */
    Optional<Instant> latestEndedAt(String accountId, GameRef.Source source);
}
