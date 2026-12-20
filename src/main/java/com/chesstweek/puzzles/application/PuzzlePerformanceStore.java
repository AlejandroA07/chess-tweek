package com.chesstweek.puzzles.application;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Random;
import java.util.random.RandomGenerator;

import com.chesstweek.puzzles.api.PuzzleTraining;
import com.chesstweek.puzzles.application.PuzzleImportBatch;

/**
 * Account attempts and Training List state for normal Puzzles. Attempts, list state, and sessions
 * live in {@link #state()}; this store adds the normal-Puzzle selection. Selection seeks a uniform
 * point in the Puzzle ID range on a primary key and walks forward past excluded Puzzles; it never
 * sorts or scans the corpus, and the walk is bounded by the account's own excluded Puzzles.
 */
public interface PuzzlePerformanceStore {

    /** Attempts, Training List state, and Practice Sessions of normal Puzzles. */
    PerformanceState state();

    /** A Puzzle with no Training List state for the account, or empty when none remains. */
    Optional<Long> randomUnclassified(String accountId, RandomGenerator random);

    /** A Puzzle in one category that is not Mastered for the account. */
    Optional<Long> randomInCategory(
            String accountId, PuzzleImportBatch.Kind kind, String key, RandomGenerator random);

    /**
     * The account's Mastered Puzzle count in every category of their current observations, keyed
     * by category kind and key. Membership is derived from the stored tags exactly as the category
     * index derives it, so the walk is bounded by the account's Mastered Puzzles.
     */
    Map<PuzzleImportBatch.Kind, Map<String, Integer>> masteredCategoryCounts(String accountId);

    /**
     * Replaces the account's previous session with a new one over every Puzzle currently in
     * {@code list} (only those in the category, when {@code categoryKind} is given), shuffled.
     * Empty when no Puzzle qualifies. The Puzzles are read in the session's transaction.
     */
    Optional<PerformanceState.SessionRow> startSession(
            String accountId,
            PuzzleTraining.TrainingList list,
            PuzzleImportBatch.Kind categoryKind,
            String categoryKey,
            Random random,
            long nowMillis);
}
