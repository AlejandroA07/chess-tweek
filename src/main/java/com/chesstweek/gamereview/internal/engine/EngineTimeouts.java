package com.chesstweek.gamereview.internal.engine;

import java.time.Duration;

/** How long a one-position engine task waits for its settings and for its search. */
final class EngineTimeouts {

    static final Duration SETTINGS = Duration.ofSeconds(15);
    static final Duration SEARCH = Duration.ofSeconds(60);

    private EngineTimeouts() {}
}
