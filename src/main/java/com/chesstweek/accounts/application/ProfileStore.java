package com.chesstweek.accounts.application;

import java.time.Instant;
import java.util.Optional;

import com.chesstweek.accounts.api.Profile;

/** Where the one local profile is kept. */
public interface ProfileStore {

    Optional<Profile> find();

    /** Stores {@code profile} unless one exists; returns whether it was stored. */
    boolean insertIfAbsent(Profile profile);

    /** The profile's account ID once it is final, or empty before. */
    Optional<String> settledId();

    /**
     * Makes {@code accountId} the profile's final account ID, belonging to the Lichess account
     * {@code lichessAccountId} (null when none is known yet), unless it is already final; returns
     * the final ID.
     */
    String settle(String accountId, String lichessAccountId, Instant at);

    /** The Lichess account the profile belongs to, or empty before one is known. */
    Optional<String> lichessAccountId();

    /**
     * Makes {@code lichessAccountId} the profile's Lichess account unless it already has one;
     * returns the profile's Lichess account.
     */
    String linkLichess(String lichessAccountId);

    /** Makes {@code lichessAccountId} the profile's Lichess account, replacing any other. */
    void replaceLichess(String lichessAccountId);

    /** Renames the profile; returns whether there was one. */
    boolean rename(String displayName);
}
