package com.chesstweek.puzzles.application;

import java.time.Duration;

import com.chesstweek.puzzles.api.Woodpecker;

/** The days of a cycle (docs/specs/woodpecker-method.md, "The cycles"). A day is 24 hours from the start. */
final class WoodpeckerRules {

    private static final long DAY_MILLIS = Duration.ofDays(1).toMillis();

    private WoodpeckerRules() {}

    /** The days a cycle took or has taken, at least one. */
    static int days(long startedAtMs, long endedAtMs) {
        long passed = Math.max(0, endedAtMs - startedAtMs);
        return (int) Math.max(1, Math.ceilDiv(passed, DAY_MILLIS));
    }

    /** Half the days of the cycle before, rounded up. */
    static int nextTargetDays(int days) {
        return Math.ceilDiv(days, 2);
    }

    /** The set is finished once it was solved in one day, or after the last cycle. */
    static boolean finishes(int cycle, int days) {
        return days == 1 || cycle >= Woodpecker.MAX_CYCLES;
    }

    static long firstCycleEnd(long startedAtMs) {
        return startedAtMs + Woodpecker.FIRST_CYCLE_DAYS * DAY_MILLIS;
    }
}
