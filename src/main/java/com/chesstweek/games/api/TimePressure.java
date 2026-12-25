package com.chesstweek.games.api;

import java.util.ArrayList;
import java.util.List;

/**
 * The owner's moves made with little time left (docs/specs/game-test-mode.md, decision 11): the
 * clock, when the owner's turn began, showed at most a tenth of the starting time, counted as at
 * least 10 seconds and at most two minutes. Games without clock times, correspondence included,
 * have none.
 */
public final class TimePressure {

    private static final int SHARE = 10;
    private static final int LEAST_SECONDS = 10;
    private static final int MOST_SECONDS = 120;
    private static final int CENTISECONDS = 100;

    private TimePressure() {}

    /** One of the owner's moves and the whole seconds left when its turn began. */
    public record LowClock(int ply, int secondsLeft) {}

    public static List<LowClock> of(CatalogGame game) {
        CatalogGame.TimeControl time = game.timeControl();
        if (time == null || time.initialSeconds() == null) {
            return List.of();
        }
        int limit = Math.clamp(time.initialSeconds() / SHARE, LEAST_SECONDS, MOST_SECONDS);
        List<LowClock> low = new ArrayList<>();
        // The clock after a move, in centiseconds, is the time its player begins the next one with.
        int first = game.ownerColor() == CatalogGame.Color.WHITE ? 3 : 4;
        for (int ply = first; ply <= game.clocks().size(); ply += 2) {
            int left = game.clocks().get(ply - 3);
            if (left <= limit * CENTISECONDS) {
                low.add(new LowClock(ply, left / CENTISECONDS));
            }
        }
        return List.copyOf(low);
    }
}
