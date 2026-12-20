package com.chesstweek.games.infrastructure;

import java.util.Optional;

import com.chesstweek.games.api.GameAnalysis;
import com.chesstweek.games.api.GameRef;

/** The automatic job slot of the game analysis service. */
interface AutomaticJobs {

    GameAnalysis.StartResult startAutomatic(String accountId, GameRef game);

    Optional<GameAnalysis.Job> currentAutomatic(String accountId);

    void cancelAutomatic(String accountId);
}
