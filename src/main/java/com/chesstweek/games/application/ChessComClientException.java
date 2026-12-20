package com.chesstweek.games.application;

public final class ChessComClientException extends RuntimeException {
    private static final long serialVersionUID = 1L;


    public enum Reason {
        PLAYER_NOT_FOUND,
        RATE_LIMITED,
        INVALID_RESPONSE,
        UNAVAILABLE
    }

    private final Reason reason;
    private final Long retryAfterSeconds;

    public ChessComClientException(Reason reason, Long retryAfterSeconds, Throwable cause) {
        super("chess.com request failed: " + reason, cause);
        this.reason = reason;
        this.retryAfterSeconds = retryAfterSeconds;
    }

    public Reason reason() {
        return reason;
    }

    public Long retryAfterSeconds() {
        return retryAfterSeconds;
    }
}
