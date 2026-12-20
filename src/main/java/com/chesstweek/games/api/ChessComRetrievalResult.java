package com.chesstweek.games.api;

public record ChessComRetrievalResult(
        Status status,
        int received,
        int rejected,
        int created,
        int updated,
        int unchanged,
        Long retryAfterSeconds,
        // A new-games retrieval stopped at its limit; running it again continues from there.
        boolean moreAvailable) {

    public ChessComRetrievalResult(
            Status status, int received, int rejected, int created, int updated, int unchanged,
            Long retryAfterSeconds) {
        this(status, received, rejected, created, updated, unchanged, retryAfterSeconds, false);
    }

    public ChessComRetrievalResult {
        if (received < 0 || rejected < 0 || created < 0 || updated < 0 || unchanged < 0
                || created + updated + unchanged != received) {
            throw new IllegalArgumentException("Invalid chess.com retrieval counts");
        }
    }

    public enum Status {
        SUCCESS,
        USERNAME_MISSING,
        PLAYER_NOT_FOUND,
        RATE_LIMITED,
        INVALID_RESPONSE,
        UPSTREAM_UNAVAILABLE,
        STORAGE_UNAVAILABLE,
        BUSY,
        /** New games are found after the newest stored chess.com game, and none is stored yet. */
        NO_STORED_GAMES
    }

    public static ChessComRetrievalResult success(GameCatalogWriteResult written, int rejected) {
        return success(written, rejected, false);
    }

    public static ChessComRetrievalResult success(
            GameCatalogWriteResult written, int rejected, boolean moreAvailable) {
        return new ChessComRetrievalResult(
                Status.SUCCESS, written.total(), rejected, written.created(), written.updated(),
                written.unchanged(), null, moreAvailable);
    }

    public static ChessComRetrievalResult failed(Status status, Long retryAfterSeconds) {
        return new ChessComRetrievalResult(status, 0, 0, 0, 0, 0, retryAfterSeconds);
    }
}
