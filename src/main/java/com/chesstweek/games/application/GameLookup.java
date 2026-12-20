package com.chesstweek.games.application;

import java.util.Optional;

import com.chesstweek.games.api.CatalogGame;
import com.chesstweek.games.api.GameRef;

@FunctionalInterface
public interface GameLookup {

    /** The account's stored game with this source and ID, if any. */
    Optional<CatalogGame> find(String accountId, GameRef game);
}
