package com.chesstweek.identity;

final class SessionSealingException extends RuntimeException {
    private static final long serialVersionUID = 1L;


    SessionSealingException(Throwable cause) {
        super("Session sealing failed", cause);
    }
}
