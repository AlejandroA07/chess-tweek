package com.chesstweek.identity;

final class LichessRevocationException extends RuntimeException {
    private static final long serialVersionUID = 1L;


    LichessRevocationException(Throwable cause) {
        super("Lichess token revocation failed", cause);
    }
}
