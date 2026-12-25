package com.chesstweek.games.application;

import java.time.Instant;
import java.util.List;
import java.util.Objects;

import com.chesstweek.games.api.CatalogGame;
import com.chesstweek.games.api.EngineProfile;
import com.chesstweek.games.api.GameAnalysis;
import com.chesstweek.games.api.GameRef;

public interface AnalysisVersionStore {

    /** Stores every version and all its moves in one transaction, or nothing. Returns their ids. */
    List<Long> saveAll(List<NewVersion> versions);

    /** One side's findings from one analysis, ready to be stored. */
    record NewVersion(
            String accountId,
            GameRef game,
            Side side,
            GameAnalysis.Perspective requestedPerspective,
            CatalogGame.Color analyzedColor,
            long profileId,
            Budget budget,
            int rulesVersion,
            GamePhases phases,
            List<TwoPassAnalysis.MoveFinding> findings,
            Instant startedAt,
            Instant completedAt) {

        public NewVersion {
            Objects.requireNonNull(accountId);
            Objects.requireNonNull(game);
            Objects.requireNonNull(side);
            Objects.requireNonNull(requestedPerspective);
            Objects.requireNonNull(analyzedColor);
            Objects.requireNonNull(budget);
            Objects.requireNonNull(phases);
            Objects.requireNonNull(startedAt);
            Objects.requireNonNull(completedAt);
            findings = List.copyOf(findings);
        }
    }

    /** The nodes each position was searched with in the quick and the deep pass. */
    record Budget(long quickNodes, long deepNodes) {

        /** A game's analysis gets one part in this many of the profile's budgets. */
        private static final int SHARE = 4;

        /**
         * A game's budgets. The profile's budgets, about 0.75 and 3 seconds, suit one position at a
         * time; a whole game of 40 moves would take over a minute. A quarter of each takes about 20 to
         * 30 seconds (docs/specs/game-test-mode.md, decision 4).
         */
        public static Budget forGame(EngineProfile profile) {
            return new Budget(Math.max(1, profile.quickNodes() / SHARE), Math.max(1, profile.deepNodes() / SHARE));
        }
    }

    enum Side {
        OWNER,
        OPPONENT
    }
}
