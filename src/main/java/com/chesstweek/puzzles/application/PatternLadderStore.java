package com.chesstweek.puzzles.application;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.random.RandomGenerator;

import com.chesstweek.puzzles.api.PatternLadders.Pattern;
import com.chesstweek.puzzles.api.PatternLadders.Progress;
import com.chesstweek.puzzles.api.PatternLadders.RatingPackage;

/**
 * The pattern-ladder index (migration V17) and each account's place in it. The index is rebuilt
 * by {@link PuzzleCategoryIndex#refreshCounts()} after every import; requests only seek it on its
 * primary key and read stored band counts, so they never sort or count a category.
 */
public interface PatternLadderStore {

    /** A pattern Theme's category ID, or empty for any other key. */
    Optional<PatternCategory> pattern(String key);

    /**
     * Every pattern Theme with at least one ladder Puzzle, with its ladder size, ordered by group
     * name and display name; the interface arranges the groups in Themes page order.
     */
    List<Pattern> patterns();

    /** The number of ladder Puzzles in each rating package of one pattern. */
    Map<RatingPackage, Integer> packageSizes(int categoryId);

    /** The account's place in every package of one pattern it has started. */
    Map<RatingPackage, Progress> progress(String accountId, int categoryId);

    /**
     * Finds the package's first Puzzle after the account's place that is still current and not
     * Mastered for the account, and moves the place there. Empty when none remains; the place is
     * then unchanged.
     */
    Optional<Advance> advance(
            String accountId, int categoryId, RatingPackage ratingPackage, long nowMillis);

    /** Forgets the account's place in one package. */
    void restart(String accountId, int categoryId, RatingPackage ratingPackage);

    /**
     * Moves the account's place so that the package's next Puzzle is the one at {@code position}
     * in rating order; position 1 forgets the place. The caller checks the position against the
     * package size. Returns false when no Puzzle is stored at that position.
     */
    boolean jump(
            String accountId, int categoryId, RatingPackage ratingPackage, int position,
            long nowMillis);

    /** Every ladder pattern Theme by key, whether or not it has ladder Puzzles. */
    Map<String, PatternCategory> patternCategories();

    /**
     * A random current, non-Mastered ladder Puzzle of one pattern within {@code [low, high)} that
     * is not in {@code exclude}, or empty when there is none. A uniform offset over the stored
     * band counts picks a start on the index alone; the first eligible Puzzle at or after it wins,
     * wrapping to the start of the range. Selection never counts members, and only the walk from
     * the start checks Mastered and current state.
     */
    Optional<Long> randomInRange(
            String accountId, int categoryId, int low, int high, Set<Long> exclude,
            RandomGenerator random);

    /**
     * For each wanted other pattern (by Theme key), up to {@link #COMBINATION_CANDIDATES} random
     * current, non-Mastered ladder Puzzles of {@code categoryId} within {@code [low, high)} whose
     * Themes include it, by reservoir sampling over one pass of the range, in random order.
     * Puzzles in {@code exclude} are skipped.
     */
    Map<String, List<Long>> combinationsInRange(
            String accountId, int categoryId, int low, int high, Set<String> wanted,
            Set<Long> exclude, RandomGenerator random);

    /** Stores a new fast ladder run, replacing the account's previous runs. */
    long createFast(
            String accountId, int categoryId, List<FastItem> items, long nowMillis);

    /**
     * Marks the run's first unpresented item as presented and returns it with the run size;
     * {@link FastPresent#item()} is null when every item was presented, and the result is empty
     * when the run is not the account's.
     */
    Optional<FastPresent> presentNextFast(String accountId, long fastLadderId, long nowMillis);

    record PatternCategory(int categoryId, Pattern pattern) {}

    record Advance(long puzzleId, Progress progress) {}

    /**
     * One fast ladder item: a rating step has {@code ratingLow} and {@code ratingHigh}, a
     * combination step the other pattern's category. {@code position} is 0 before it is stored.
     */
    record FastItem(
            int position, long puzzleId, Integer ratingLow, Integer ratingHigh,
            Integer combinedCategoryId) {}

    /** The presented item (null when the run is complete) and the run size. */
    record FastPresent(FastItem item, int total) {}
}
