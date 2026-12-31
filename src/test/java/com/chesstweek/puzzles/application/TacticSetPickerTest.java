package com.chesstweek.puzzles.application;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;

import org.junit.jupiter.api.Test;

import com.chesstweek.puzzles.api.Tactics.Order;
import com.chesstweek.puzzles.application.TacticSetPicker.Candidate;

import static org.assertj.core.api.Assertions.assertThat;

class TacticSetPickerTest {

    private final List<Candidate> candidates = new ArrayList<>();

    @Test
    void threeClearBoardsThenElevenFullerOnesThenSixCrowdedWithMoreMoves() {
        add(1, 50, 12, 3, 0);
        add(101, 50, 18, 3, 0);
        add(201, 50, 25, 5, 0);
        for (int seed = 0; seed < 20; seed++) {
            List<Long> set = pick(20, seed);
            assertThat(set).hasSize(20).doesNotHaveDuplicates();
            assertThat(set.subList(0, 3)).allMatch(id -> id < 101);
            assertThat(set.subList(3, 14)).allMatch(id -> id >= 101 && id < 201);
            assertThat(set.subList(14, 20)).allMatch(id -> id >= 201);
        }
        assertThat(pick(20, 1)).isNotEqualTo(pick(20, 2));
    }

    @Test
    void crowdedBoardsInTheMiddleAreAnyOfThemAndNotTheHardestOnes() {
        add(1, 100, 12, 3, 0);
        add(101, 100, 20, 3, 0);
        add(201, 100, 25, 5, 0);
        // No board has 13 to 18 pieces, and half of the fuller ones are hard: over many sets, about half of the middle is too.
        int hard = 0;
        for (int seed = 0; seed < 100; seed++) {
            hard += (int) pick(20, seed).subList(3, 14).stream().filter(id -> id >= 201).count();
        }
        assertThat(hard).isBetween(440, 660);
    }

    @Test
    void thePiecesRiseThroughASet() {
        for (int pieces = 5; pieces <= 30; pieces++) {
            add(pieces * 100L, 10, pieces, 5, 0);
        }
        assertThat(pick(20, 4).stream().map(id -> id / 100).toList()).isSorted();
    }

    @Test
    void byRatingTheEasiestComesFirstAndAtRandomNothingIsSorted() {
        add(1, 200, 14, 3, 0);
        List<Long> rising = TacticSetPicker.pick(candidates, Order.RATING, 20, new Random(1));
        assertThat(rising).hasSize(20).doesNotHaveDuplicates();
        assertThat(rising.stream().map(id -> id * 37 % 50).toList()).isSorted();
        assertThat(TacticSetPicker.pick(candidates, Order.RATING, 20, new Random(2))).isNotEqualTo(rising);

        // Puzzles had before fill a set, and at random they are not all at its end.
        candidates.clear();
        add(1, 10, 14, 3, 0);
        add(101, 30, 14, 3, 7);
        List<Long> any = TacticSetPicker.pick(candidates, Order.RANDOM, 20, new Random(1));
        assertThat(any).hasSize(20).containsAll(ids(1, 10, 1, 0));
        assertThat(any.subList(0, 10)).anyMatch(id -> id >= 101);
    }

    @Test
    void theOtherPartsFillOneThatRunsShort() {
        // No clear board, and only two hard ones, which stay at the end.
        add(1, 40, 16, 3, 0);
        add(101, 2, 22, 7, 0);
        List<Long> set = pick(20, 1);
        assertThat(set).hasSize(20).doesNotHaveDuplicates();
        assertThat(set.subList(18, 20)).containsExactlyInAnyOrder(101L, 102L);

        // Only clear boards still make a full set.
        candidates.clear();
        add(1, 30, 6, 3, 0);
        assertThat(pick(20, 1)).hasSize(20).doesNotHaveDuplicates();
    }

    @Test
    void puzzlesNotHadYetComeFirstThenThoseHadLongestAgo() {
        add(1, 15, 14, 3, 0);
        add(101, 5, 14, 3, 7);
        add(201, 30, 14, 3, 9);
        assertThat(new HashSet<>(pick(20, 3))).isEqualTo(Set.copyOf(ids(1, 15, 101, 5)));
    }

    @Test
    void aSmallGroupIsOneSetInTheSameProportions() {
        assertThat(pick(20, 1)).isEmpty();
        add(1, 1, 14, 3, 0);
        assertThat(pick(20, 1)).containsExactly(1L);
        candidates.clear();
        add(1, 5, 8, 3, 0);
        add(101, 7, 24, 5, 0);
        List<Long> set = pick(20, 1);
        assertThat(set).hasSize(12).doesNotHaveDuplicates();
        // Two clear boards at the start, four hard ones at the end.
        assertThat(set.subList(0, 2)).allMatch(id -> id < 101);
        assertThat(set.subList(8, 12)).allMatch(id -> id >= 101);
    }

    private List<Long> pick(int size, long seed) {
        return TacticSetPicker.pick(candidates, Order.PIECES, size, new Random(seed));
    }

    private void add(long first, int count, int pieces, int plies, long lastAttempt) {
        for (long id = first; id < first + count; id++) {
            candidates.add(new Candidate(id, pieces, plies, 1500 + (int) (id * 37 % 50), lastAttempt));
        }
    }

    private static List<Long> ids(long first, int count, long second, int more) {
        List<Long> ids = new ArrayList<>();
        for (long id = first; id < first + count; id++) {
            ids.add(id);
        }
        for (long id = second; id < second + more; id++) {
            ids.add(id);
        }
        return ids;
    }
}
