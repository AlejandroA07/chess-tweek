package com.chesstweek.games.api;

import java.time.Instant;
import java.util.Collection;
import java.util.Map;

/** The newest stored analysis of each side of stored games, for library cards. */
@FunctionalInterface
public interface GameAnalysisSummaries {

    int MAX_GAMES = 50;

    /**
     * The newest version per side for each of the account's games that has one. Games with no
     * stored analysis are absent. At most {@link #MAX_GAMES} games are accepted.
     */
    Map<GameRef, Summary> latest(String accountId, Collection<GameRef> games);

    /**
     * Either side is null when that side has never been analyzed. {@code puzzlesSolved} is true once
     * every puzzle of the game was solved in one Test mode run ({@link SolvedGames}).
     */
    record Summary(Version myMoves, Version opponentMoves, boolean puzzlesSolved) {}

    /** {@code currentProfile} is false when a newer benchmark profile exists than the one used. */
    record Version(
            long id,
            Instant completedAt,
            boolean currentProfile,
            int moves,
            int inaccuracies,
            int mistakes,
            int blunders) {}
}
