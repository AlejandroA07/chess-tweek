package com.chesstweek.openings.application;

import java.time.Duration;
import java.time.Instant;

import com.chesstweek.openings.application.RepertoireTrainerStore.Progress;

/**
 * The repertoire trainer's spaced repetition: when a position comes back after a first answer.
 * Moved from {@link RepertoireTrainerService}.
 */
final class RepertoireSpacing {

    /** Days until a position comes back, by its streak of right answers (index = streak). */
    private static final int[] INTERVAL_DAYS = {1, 1, 3, 7, 14, 30};

    private RepertoireSpacing() {
    }

    /** The progress of the position at {@code positionKey} after a first answer at {@code now}. */
    static Progress next(String positionKey, Progress old, boolean right, Instant now) {
        long today = Math.floorDiv(now.toEpochMilli(), Duration.ofDays(1).toMillis());
        Progress next;
        if (right) {
            // At most one step a day, so learning takes five different days.
            boolean newDay = old.lastRightDay() == null || old.lastRightDay() != today;
            int streak = newDay ? old.streak() + 1 : old.streak();
            int days = INTERVAL_DAYS[Math.min(streak, INTERVAL_DAYS.length - 1)];
            next = new Progress(positionKey, old.line(), streak, newDay ? Long.valueOf(today) : old.lastRightDay(),
                    now.plus(Duration.ofDays(days)), old.rightTotal() + 1, old.wrongTotal());
        } else {
            next = new Progress(positionKey, old.line(), 0, old.lastRightDay(),
                    now.plus(Duration.ofDays(1)), old.rightTotal(), old.wrongTotal() + 1);
        }
        return next;
    }
}
