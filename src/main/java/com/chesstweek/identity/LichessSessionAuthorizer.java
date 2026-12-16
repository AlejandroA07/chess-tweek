package com.chesstweek.identity;

/**
 * Who a request is for. {@link #authorize} answers for every request: once this copy's local
 * profile is settled it names the profile without asking Lichess ({@code LOCAL}, platform upgrade
 * Part 2.1). {@link #authorizeConnected} is for a request that needs Lichess itself, such as its
 * token: it answers {@code CONNECTED} only with a working Lichess session.
 */
@FunctionalInterface
public interface LichessSessionAuthorizer {

    LichessSessionAuthorization authorize(String sealedSession);

    default LichessSessionAuthorization authorizeConnected(String sealedSession) {
        return authorize(sealedSession);
    }
}
