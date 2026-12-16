package com.chesstweek.accounts.application;

import java.util.Optional;

import com.chesstweek.accounts.api.Profile;

/** Where the one local profile is kept. */
public interface ProfileStore {

    Optional<Profile> find();

    /** Stores {@code profile} unless one exists; returns whether it was stored. */
    boolean insertIfAbsent(Profile profile);
}
