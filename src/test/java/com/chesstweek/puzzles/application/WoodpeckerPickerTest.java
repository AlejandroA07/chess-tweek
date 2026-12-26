package com.chesstweek.puzzles.application;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.stream.Collectors;

import org.junit.jupiter.api.Test;

import com.chesstweek.puzzles.api.Woodpecker;
import com.chesstweek.puzzles.application.WoodpeckerPicker.Candidate;
import com.chesstweek.puzzles.application.WoodpeckerPicker.Picked;

import static org.assertj.core.api.Assertions.assertThat;

/** The balance and the days of docs/specs/woodpecker-method.md. */
class WoodpeckerPickerTest {

    private final List<Candidate> candidates = new ArrayList<>();

    @Test
    void theSharesMakeAWholeSet() {
        assertThat(WoodpeckerPicker.TACTICS).hasSize(25).doesNotHaveDuplicates();
        assertThat(WoodpeckerPicker.NAMED_MATES).hasSize(19).doesNotHaveDuplicates();
        assertThat(25 * WoodpeckerPicker.PER_TACTIC + 19 * WoodpeckerPicker.PER_NAMED_MATE
                + WoodpeckerPicker.OTHER_MATES).isEqualTo(Woodpecker.SET_SIZE);
    }

    @Test
    void everyThemeGetsItsShareAlthoughCommonThemesCoverTheRareOnes() {
        for (String theme : WoodpeckerPicker.TACTICS) {
            // Every Puzzle is a fork and a sacrifice too, so those could use up the others.
            add(30, theme, "fork", "sacrifice", "middlegame", "short");
        }
        add(100, "fork", "sacrifice");
        for (String mate : WoodpeckerPicker.NAMED_MATES) {
            add(6, mate, "mate", "mateIn2");
        }
        add(70, "mate", "mateIn1", "endgame");

        List<Picked> picked = pick(1);

        assertThat(picked).hasSize(500);
        assertThat(picked.stream().map(Picked::puzzleId)).doesNotHaveDuplicates();
        Map<String, Long> shares = shares(picked);
        WoodpeckerPicker.TACTICS.forEach(theme -> assertThat(shares).as(theme).containsEntry(theme, 14L));
        WoodpeckerPicker.NAMED_MATES.forEach(theme -> assertThat(shares).as(theme).containsEntry(theme, 5L));
        assertThat(shares).containsEntry(WoodpeckerPicker.OTHER_MATE, 55L);
        for (Picked puzzle : picked) {
            assertThat(candidates.get((int) puzzle.puzzleId()).themes()).contains(puzzle.pickedFor());
        }
        // The order is shuffled, not grouped by theme.
        assertThat(pick(2)).isNotEqualTo(picked);
    }

    @Test
    void aNamedMateIsNeverPickedAsAnotherMate() {
        add(10, "backRankMate", "mate", "mateIn1");
        add(10, "mate", "mateIn1");
        // Longer mates and Puzzles without any of the themes are left out.
        add(10, "mate", "mateIn5");
        add(10, "endgame", "crushing");

        assertThat(shares(pick(1))).isEqualTo(Map.of("backRankMate", 10L, "mate", 10L));
    }

    @Test
    void otherThemesFillThePlacesOfAShortOneInTurn() {
        add(3, "zugzwang");
        add(1_000, "fork");
        add(1_000, "pin");

        Map<String, Long> shares = shares(pick(1));

        assertThat(shares).containsEntry("zugzwang", 3L);
        assertThat(shares.get("fork") + shares.get("pin")).isEqualTo(497);
        assertThat(Math.abs(shares.get("fork") - shares.get("pin"))).isLessThanOrEqualTo(1);
    }

    @Test
    void theDaysHalveUntilOneDay() {
        List<Integer> targets = new ArrayList<>();
        for (int days = Woodpecker.FIRST_CYCLE_DAYS; days > 1; days = targets.getLast()) {
            targets.add(WoodpeckerRules.nextTargetDays(days));
        }
        assertThat(targets).containsExactly(14, 7, 4, 2, 1);

        long day = Duration.ofDays(1).toMillis();
        assertThat(WoodpeckerRules.days(0, 0)).isOne();
        assertThat(WoodpeckerRules.days(0, day)).isOne();
        assertThat(WoodpeckerRules.days(0, day + 1)).isEqualTo(2);
        assertThat(WoodpeckerRules.finishes(2, 1)).isTrue();
        assertThat(WoodpeckerRules.finishes(6, 2)).isFalse();
        assertThat(WoodpeckerRules.finishes(7, 2)).isTrue();
    }

    private void add(int count, String... themes) {
        for (int index = 0; index < count; index++) {
            candidates.add(new Candidate(candidates.size(), List.of(themes)));
        }
    }

    private List<Picked> pick(long seed) {
        return WoodpeckerPicker.balanced(candidates, new Random(seed));
    }

    private static Map<String, Long> shares(List<Picked> picked) {
        return picked.stream().collect(Collectors.groupingBy(Picked::pickedFor, Collectors.counting()));
    }
}
