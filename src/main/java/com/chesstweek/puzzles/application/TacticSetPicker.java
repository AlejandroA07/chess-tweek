package com.chesstweek.puzzles.application;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.function.ToIntFunction;
import java.util.random.RandomGenerator;
import java.util.stream.Stream;

import com.chesstweek.puzzles.api.Tactics.Order;

/**
 * Draws a set for Tactical recognition (owner decisions, 2026-12-31): always at random, first from Puzzles
 * the owner never had, then from those they had longest ago. {@link Order} says how it is played.
 *
 * <p>By pieces, a set of twenty has three clear boards, then eleven fuller ones, then six crowded ones with
 * more moves to find. Where a part runs short, the nearest others fill it, and a smaller set keeps the
 * same proportions.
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
    public record Candidate(long puzzleId, int pieces, int plies, int rating, long lastAttempt) {}

    private TacticSetPicker() {}

    /** At most {@code size} Puzzles in the order they are played. */
    public static List<Long> pick(List<Candidate> candidates, Order order, int size, RandomGenerator random) {
        List<Candidate> left = new ArrayList<>(candidates);
        int total = Math.min(size, left.size());
        List<Candidate> picked = switch (order) {
            case PIECES -> byPieces(left, total, random);
            case RATING -> take(left, total, candidate -> 0, random).stream()
                    .sorted(Comparator.comparingInt(Candidate::rating)).toList();
            case RANDOM -> {
                List<Candidate> any = take(left, total, candidate -> 0, random);
                // Those had before are drawn last, but not played last.
                Collections.shuffle(any, random);
                yield any;
            }
        };
        return picked.stream().map(Candidate::puzzleId).toList();
    }

    private static List<Candidate> byPieces(List<Candidate> left, int total, RandomGenerator random) {
        int hard = Math.round(total * HARD_OF_TWENTY / 20f);
        int clear = Math.round(total * CLEAR_OF_TWENTY / 20f);
        // The rarest part chooses first.
        List<Candidate> last = take(left, hard, TacticSetPicker::hardTier, random);
        List<Candidate> first = take(left, clear, candidate -> candidate.pieces() <= FEW_PIECES ? 0 : 1, random);
        List<Candidate> middle = take(left, total - hard - clear, candidate ->
                candidate.pieces() <= FEW_PIECES ? 2 : candidate.pieces() < CROWDED ? 0 : 1, random);
        first.sort(Comparator.comparingInt(Candidate::pieces));
        middle.sort(Comparator.comparingInt(Candidate::pieces));
        last.sort(Comparator.comparingInt(TacticSetPicker::hardTier).reversed().thenComparingInt(Candidate::pieces));
        return Stream.of(first, middle, last).flatMap(List::stream).toList();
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
