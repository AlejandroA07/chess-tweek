package com.chesstweek.games.application;

public final class LichessGameClientException extends RuntimeException {
    private static final long serialVersionUID = 1L;


    public enum Reason {
        UNAUTHORIZED,
        RATE_LIMITED,
        INVALID_RESPONSE,
        UNAVAILABLE
    }

    private final Reason reason;
    private final Long retryAfterSeconds;

    public LichessGameClientException(Reason reason, Long retryAfterSeconds, Throwable cause) {
        super(cause);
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
