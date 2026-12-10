package com.chesstweek.gamereview.internal.engine;

import java.util.Optional;

import com.chesstweek.gamereview.GameAnalysis;
import com.chesstweek.gamereview.GameRef;

/** The automatic job slot of the game analysis service. */
interface AutomaticJobs {

    GameAnalysis.StartResult startAutomatic(String accountId, GameRef game);

    Optional<GameAnalysis.Job> currentAutomatic(String accountId);

    void cancelAutomatic(String accountId);
}
