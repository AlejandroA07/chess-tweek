package com.chesstweek.games.api;

public interface GameCatalog {

    GameCatalogPage games(String accountId, GameCatalogQuery query);
}
