package com.chesstweek.openings.application;

/** Why a study or Wikibooks request failed. Messages never contain an upstream body. */
public final class SourceClientException extends RuntimeException {
    private static final long serialVersionUID = 1L;

    public enum Reason {
        NOT_FOUND,
        /** Lichess refused the export, as it does when the author does not allow sharing. */
        REFUSED,
        RATE_LIMITED,
        INVALID_RESPONSE,
        UNAVAILABLE
    }

    private final Reason reason;
    private final Long retryAfterSeconds;

    public SourceClientException(Reason reason, Long retryAfterSeconds, Throwable cause) {
        super("Study source request failed: " + reason, cause);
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
