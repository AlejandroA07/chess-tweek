package com.chesstweek.identity;

import java.util.Objects;
import java.util.function.Function;

import org.jspecify.annotations.Nullable;

public final class LichessSessionAuthorization {

    public enum Type {
        /** Lichess is connected: the account and its Lichess token. */
        CONNECTED,
        /**
         * The account is this copy's local profile, known without asking Lichess (platform upgrade
         * Part 2.1); there is no Lichess token, so a request that needs Lichess is not connected.
         */
        LOCAL,
        DISCONNECTED,
        RATE_LIMITED,
        UPSTREAM_UNAVAILABLE
    }

    private final Type type;
    private final String accountId;
    private final String lichessAccountId;
    private final String username;
    private final String accessToken;
    private final boolean clearCookie;
    private final Long retryAfterSeconds;
    private final @Nullable Integer puzzleRating;

    private LichessSessionAuthorization(
            Type type,
            String accountId,
            String lichessAccountId,
            String username,
            String accessToken,
            boolean clearCookie,
            Long retryAfterSeconds,
            @Nullable Integer puzzleRating) {
        this.type = type;
        this.accountId = accountId;
        this.lichessAccountId = lichessAccountId;
        this.username = username;
        this.accessToken = accessToken;
        this.clearCookie = clearCookie;
        this.retryAfterSeconds = retryAfterSeconds;
        this.puzzleRating = puzzleRating;
    }

    public static LichessSessionAuthorization connected(
            String accountId, String username, String accessToken) {
        return new LichessSessionAuthorization(
                Type.CONNECTED,
                Objects.requireNonNull(accountId),
                accountId,
                Objects.requireNonNull(username),
                Objects.requireNonNull(accessToken),
                false,
                null,
                null);
    }

    public static LichessSessionAuthorization local(String accountId) {
        return new LichessSessionAuthorization(Type.LOCAL, Objects.requireNonNull(accountId), null, null, null, false, null, null);
    }

    /** Whether the account is known, with or without Lichess. */
    public boolean knowsAccount() {
        return type == Type.CONNECTED || type == Type.LOCAL;
    }

    /**
     * The same Lichess connection, for the local profile's {@code accountId}. The Lichess account's
     * own ID is kept: the profile's ID need not be the same (owner decision 14).
     */
    public LichessSessionAuthorization forAccount(String accountId) {
        if (type != Type.CONNECTED) {
            throw new IllegalStateException("Lichess session is not connected");
        }
        return new LichessSessionAuthorization(
                Type.CONNECTED, Objects.requireNonNull(accountId), lichessAccountId, username, accessToken, false, null, puzzleRating);
    }

    /** The same Lichess connection with the player's Lichess puzzle rating, null when there is none. */
    public LichessSessionAuthorization withPuzzleRating(@Nullable Integer rating) {
        return new LichessSessionAuthorization(
                type, accountId, lichessAccountId, username, accessToken, clearCookie, retryAfterSeconds, rating);
    }

    public static LichessSessionAuthorization disconnected(boolean clearCookie) {
        return new LichessSessionAuthorization(
                Type.DISCONNECTED, null, null, null, null, clearCookie, null, null);
    }

    public static LichessSessionAuthorization rateLimited(Long retryAfterSeconds) {
        return new LichessSessionAuthorization(
                Type.RATE_LIMITED, null, null, null, null, false, retryAfterSeconds, null);
    }

    public static LichessSessionAuthorization unavailable() {
        return new LichessSessionAuthorization(
                Type.UPSTREAM_UNAVAILABLE, null, null, null, null, false, null, null);
    }

    public Type type() {
        return type;
    }

    public String accountId() {
        return accountId;
    }

    /**
     * The connected Lichess account's own ID, as Lichess names its players. It differs from
     * {@link #accountId()} when the data is the local profile's under another ID.
     */
    public String lichessAccountId() {
        return lichessAccountId;
    }

    public String username() {
        return username;
    }

    /** The connected player's Lichess puzzle rating, or null when there is none. */
    public @Nullable Integer puzzleRating() {
        return puzzleRating;
    }

    public boolean clearCookie() {
        return clearCookie;
    }

    public Long retryAfterSeconds() {
        return retryAfterSeconds;
    }

    public <T> T useAccessToken(Function<String, T> operation) {
        if (type != Type.CONNECTED) {
            throw new IllegalStateException("Lichess session is not connected");
        }
        return operation.apply(accessToken);
    }
}
