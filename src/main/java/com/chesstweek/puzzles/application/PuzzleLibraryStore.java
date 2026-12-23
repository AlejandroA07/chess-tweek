package com.chesstweek.puzzles.application;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.random.RandomGenerator;

import com.chesstweek.puzzles.api.PuzzleLibrary;
import com.chesstweek.puzzles.application.PuzzleImportBatch;

/** The storage operations its services use. */
public interface PuzzleLibraryStore {

    PuzzleLibrary.ImportResult persist(PuzzleImportBatch batch);

    Optional<PuzzleLibrary.Puzzle> puzzle(long puzzleId);

    Optional<PuzzleLibrary.Puzzle> puzzle(String provider, String externalId);

    /**
     * Picks a uniform point in the stored Puzzle ID range and seeks the first Puzzle at or after
     * it. Both bounds and the seek use the primary key; the corpus is never sorted or scanned.
     */
    Optional<PuzzleLibrary.Puzzle> randomPuzzle(RandomGenerator random);

    /** The same uniform seek within one category's Puzzle ID range on its member primary key. */
    Optional<PuzzleLibrary.Puzzle> randomPuzzle(
            PuzzleImportBatch.Kind kind, String key, RandomGenerator random);

    /**
     * A random current Puzzle rated {@code minRating} to {@code maxRating}: from a uniform point
     * in the Puzzle ID range, the first Puzzle in the range among the next
     * {@link #RATING_SCAN_ROWS} on the primary key. Each try reads a bounded number of rows; a
     * last try starts at the lowest ID so a small library is always searched from its start.
     */
    Optional<Long> randomPuzzleIdInRatings(int minRating, int maxRating, RandomGenerator random);

    /** Whether any Puzzle is current, so the library can be drawn from. */
    boolean hasCurrentPuzzle();

    Optional<PuzzleLibrary.Puzzle> exercisePuzzle(
            String methodKey, int contentVersion, String exerciseKey);

    List<PuzzleLibrary.CategoryEntry> categories();

    PuzzleLibrary.CatalogSummary summary();

    Map<String, String> themeNames();

    /**
     * Recounts the categories and rebuilds every index derived from the library, as an import does;
     * used after a restore, whose backup holds none of them (docs/specs/backup-restore.md).
     */
    void refreshIndexes();
}
