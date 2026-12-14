package com.chesstweek.training.internal.studies;

/** Why a study or Wikibooks request failed. Messages never contain an upstream body. */
final class SourceClientException extends RuntimeException {
    private static final long serialVersionUID = 1L;


    enum Reason {
        NOT_FOUND,
        /** Lichess refused the export, as it does when the author does not allow sharing. */
        REFUSED,
        RATE_LIMITED,
        INVALID_RESPONSE,
        UNAVAILABLE
    }

    private final Reason reason;
    private final Long retryAfterSeconds;

    SourceClientException(Reason reason, Long retryAfterSeconds, Throwable cause) {
        super("Study source request failed: " + reason, cause);
        this.reason = reason;
        this.retryAfterSeconds = retryAfterSeconds;
    }

    Reason reason() {
        return reason;
    }

    Long retryAfterSeconds() {
        return retryAfterSeconds;
    }
}
