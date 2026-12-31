package com.chesstweek.puzzles.application;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.function.ToIntFunction;
import java.util.random.RandomGenerator;

/**
 * Draws a set for Tactical recognition (owner decision, 2026-12-31): at random, first from Puzzles the
 * owner never had, then from those they had longest ago. Of twenty, three have few pieces, the next
 * eleven are fuller, and the last six are crowded with more moves to find. Where a part runs short,
 * the nearest others fill it, and a smaller set keeps the same proportions.
 */
public final class TacticSetPicker {

    /** At most this many pieces is a clear board, which shows the pattern itself. */
    private static final int FEW_PIECES = 12;
    private static final int CROWDED = 19;
    /** Three moves of the owner and two replies. */
    private static final int LONG_SOLUTION = 5;
    private static final int CLEAR_OF_TWENTY = 3;
    private static final int HARD_OF_TWENTY = 6;

    /** A Puzzle that can be drawn; {@code lastAttempt} is the owner's latest attempt on it, or 0 for none. */
    public record Candidate(long puzzleId, int pieces, int plies, long lastAttempt) {}

    private TacticSetPicker() {}

    /** At most {@code size} Puzzles in the order they are played. */
    public static List<Long> pick(List<Candidate> candidates, int size, RandomGenerator random) {
        List<Candidate> left = new ArrayList<>(candidates);
        int total = Math.min(size, left.size());
        int hard = Math.round(total * HARD_OF_TWENTY / 20f);
        int clear = Math.round(total * CLEAR_OF_TWENTY / 20f);
        // The rarest part chooses first.
        List<Candidate> last = take(left, hard, TacticSetPicker::hardTier, random);
        List<Candidate> first = take(left, clear, candidate -> candidate.pieces() <= FEW_PIECES ? 0 : 1, random);
        List<Candidate> middle = take(left, total - hard - clear,
                candidate -> candidate.pieces() > FEW_PIECES ? 0 : 1, random);
        first.sort(Comparator.comparingInt(Candidate::pieces));
        Collections.shuffle(middle, random);
        last.sort(Comparator.comparingInt(TacticSetPicker::hardTier).reversed().thenComparingInt(Candidate::plies));
        List<Long> picked = new ArrayList<>();
        for (List<Candidate> part : List.of(first, middle, last)) {
            part.forEach(candidate -> picked.add(candidate.puzzleId()));
        }
        return List.copyOf(picked);
    }

    /** 0 for a crowded board with a long solution; a long solution alone comes before a crowded board alone. */
    private static int hardTier(Candidate candidate) {
        boolean crowded = candidate.pieces() >= CROWDED;
        boolean prepared = candidate.plies() >= LONG_SOLUTION;
        return crowded && prepared ? 0 : prepared ? 1 : crowded ? 2 : 3;
    }

    /**
     * Moves {@code count} Puzzles out of {@code left}. They are shuffled for every part: the sort is stable, so
     * equals would otherwise keep the order of the part before, its best ones first.
     */
    private static List<Candidate> take(
            List<Candidate> left, int count, ToIntFunction<Candidate> tier, RandomGenerator random) {
        Collections.shuffle(left, random);
        left.sort(Comparator.comparingLong(Candidate::lastAttempt).thenComparingInt(tier));
        List<Candidate> part = left.subList(0, count);
        List<Candidate> taken = new ArrayList<>(part);
        part.clear();
        return taken;
    }
}
