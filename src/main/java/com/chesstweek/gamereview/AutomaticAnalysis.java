package com.chesstweek.gamereview;

import java.time.Instant;

/**
 * Unattended analysis of the owner's moves in every stored Chess.com game, newest first, one
 * game at a time. It runs gently: one engine thread at a lower priority, a rest between games,
 * and never while the owner is using the engine. Whether it is on is never stored, so it is off
 * whenever the application starts. A game that cannot be analyzed is skipped for the rest of
 * the run; a problem that would stop every game turns it off.
 */
public interface AutomaticAnalysis {

    StartOutcome start(String accountId);

    /** Turns the account's run off, asking a game in progress to stop; it stores nothing. */
    void stop(String accountId);

    Status status(String accountId);

    enum StartOutcome {
        STARTED,
        ALREADY_ON,
        /** Another account's run is on. */
        BUSY
    }

    enum State {
        OFF,
        ANALYZING,
        WAITING,
        /** Every game was analyzed or skipped, and the run turned itself off. */
        FINISHED,
        /** A problem that would stop every game turned the run off. */
        HALTED
    }

    enum WaitReason {
        /** Resting between games. */
        REST,
        /** The owner used the engine recently. */
        OWNER_USING_ENGINE
    }

    enum Problem {
        ENGINE_UNAVAILABLE,
        ENGINE_FAILED,
        NO_PROFILE,
        PROFILE_OUTDATED,
        STORAGE_FAILED
    }

    /**
     * {@code eligible} and {@code analyzed} count the account's Chess.com games that can be
     * analyzed and those with the owner's moves analyzed. {@code current} and its progress are
     * present while analyzing; {@code resumesAt} and {@code waitReason} while waiting;
     * {@code problem} once halted. {@code skipped} counts this run's games that could not be
     * analyzed.
     */
    record Status(
            State state,
            int eligible,
            int analyzed,
            int skipped,
            GameRef current,
            GameAnalysis.Pass pass,
            int judged,
            int total,
            WaitReason waitReason,
            Instant resumesAt,
            Problem problem) {}
}
