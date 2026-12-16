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
     * Makes {@code accountId} the profile's final account ID, unless it is already final; returns
     * the final ID.
     */
    String settle(String accountId, Instant at);
}
