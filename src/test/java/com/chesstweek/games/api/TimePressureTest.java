package com.chesstweek.games.api;

import java.time.Instant;
import java.util.List;

import org.junit.jupiter.api.Test;

import com.chesstweek.games.api.TimePressure.LowClock;

import static org.assertj.core.api.Assertions.assertThat;

class TimePressureTest {

    /** Remaining time after each ply, in centiseconds. */
    private static final List<Integer> CLOCKS = List.of(30_000, 30_000, 3_001, 2_900, 3_000, 900, 500, 100);

    @Test
    void flagsTheOwnersMovesBegunWithATenthOfTheStartingTimeOrLess() {
        // White began move 3 with 30.01 seconds and move 4 with 30.
        assertThat(TimePressure.of(game(CatalogGame.Color.WHITE, 300, CLOCKS))).containsExactly(new LowClock(7, 30));
        assertThat(TimePressure.of(game(CatalogGame.Color.BLACK, 300, CLOCKS)))
                .containsExactly(new LowClock(6, 29), new LowClock(8, 9));
    }

    @Test
    void theLimitStaysBetweenTenSecondsAndTwoMinutes() {
        assertThat(TimePressure.of(game(CatalogGame.Color.BLACK, 60, CLOCKS))).containsExactly(new LowClock(8, 9));
        List<Integer> classical = List.of(12_000, 12_001, 50_000, 50_000);
        assertThat(TimePressure.of(game(CatalogGame.Color.WHITE, 5_400, classical)))
                .containsExactly(new LowClock(3, 120));
        assertThat(TimePressure.of(game(CatalogGame.Color.BLACK, 5_400, classical))).isEmpty();
    }

    @Test
    void gamesWithoutClockTimesHaveNone() {
        assertThat(TimePressure.of(game(CatalogGame.Color.WHITE, 300, List.of()))).isEmpty();
        assertThat(TimePressure.of(game(CatalogGame.Color.WHITE, null, CLOCKS))).isEmpty();
    }

    private static CatalogGame game(CatalogGame.Color color, Integer initialSeconds, List<Integer> clocks) {
        Instant played = Instant.parse("2026-11-13T10:00:00Z");
        return new CatalogGame(
                GameRef.lichess("game0001"), played, played, CatalogGame.Status.RESIGN, CatalogGame.Result.WIN, color,
                1500, null, new CatalogGame.Opponent(CatalogGame.OpponentKind.USER, "rival", "Rival", 1480, null, null),
                CatalogGame.Speed.BLITZ, true, CatalogGame.Variant.STANDARD,
                new CatalogGame.TimeControl(initialSeconds, initialSeconds == null ? null : 0,
                        initialSeconds == null ? 3 : null),
                null, null, "e4 e5", null, clocks, true);
    }
}
