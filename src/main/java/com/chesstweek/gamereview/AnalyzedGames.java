package com.chesstweek.gamereview;

import java.util.List;

/** The stored games whose owner moves have a stored analysis, across accounts, for collecting from them. */
@FunctionalInterface
public interface AnalyzedGames {

    /** Every account's games with a My Moves analysis, oldest analysis first. */
    List<AnalyzedGame> withMyMoves();

    record AnalyzedGame(String accountId, GameRef game) {}
}
