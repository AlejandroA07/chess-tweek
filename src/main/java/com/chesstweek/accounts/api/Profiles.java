package com.chesstweek.accounts.api;

import java.util.Optional;

/** This copy's one local profile, created on first start. */
public interface Profiles {

    /** The profile, or empty before the first start has created it. */
    Optional<Profile> current();

    /** Creates the profile with {@code displayName}, which {@link #isValidName} must accept. */
    Creation create(String displayName);

    /** Renames the profile to {@code displayName}, which {@link #isValidName} must accept; empty without a profile. */
    Optional<Profile> rename(String displayName);

    /**
     * The Lichess account whose imports go into the profile (owner decision 14), or empty before
     * one is connected.
     */
    Optional<String> lichessAccount();

    /** Makes {@code lichessAccountId}, the connected Lichess account, the profile's from now on. */
    void useLichessAccount(String lichessAccountId);

    /** Whether {@code displayName} is a name a profile may have. */
    boolean isValidName(String displayName);

    sealed interface Creation permits Created, AlreadyExists {}

    record Created(Profile profile) implements Creation {}

    /** A copy has one profile; a second is never created. */
    record AlreadyExists(Profile profile) implements Creation {}
}
