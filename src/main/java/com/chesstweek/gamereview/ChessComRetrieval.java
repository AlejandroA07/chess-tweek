package com.chesstweek.gamereview;

import java.time.Instant;

/** Manual retrieval of the account's newest finished chess.com games into the catalog. */
public interface ChessComRetrieval {

    int MAX_GAMES = 50;

    /** The most games one new-games retrieval stores; the next retrieval continues from there. */
    int MAX_NEW_GAMES = 200;

    /**
     * Stores up to {@code count} (1 to {@link #MAX_GAMES}) of the newest finished games of the
     * account's chess.com username that ended before {@code before}, or the newest overall when
     * {@code before} is null.
     */
    ChessComRetrievalResult retrieve(String accountId, int count, Instant before);

    /**
     * Stores the account's chess.com games that ended since its newest stored chess.com game,
     * oldest first, from the month before its month, up to {@link #MAX_NEW_GAMES} games and two
     * years of months per call. Reports
     * {@code NO_STORED_GAMES} when no chess.com game is stored yet, and {@code moreAvailable} when
     * it stopped at a limit.
     */
    ChessComRetrievalResult retrieveNew(String accountId);
}
