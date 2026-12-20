package com.chesstweek.games.application;

import java.util.Optional;

import com.chesstweek.games.api.EngineProfile;

public interface EngineProfileStore {

    /** Stores a new immutable profile and returns it with its assigned id. */
    EngineProfile save(EngineProfile profile);

    Optional<EngineProfile> latest();
}
