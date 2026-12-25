package com.chesstweek.puzzles.application;

import java.util.Map;
import java.util.Optional;

import com.chesstweek.puzzles.api.PuzzleLibraryFilter;
import com.chesstweek.puzzles.api.VariationPuzzles.Kind;
import com.chesstweek.puzzles.api.VariationPuzzles.Phase;
import com.chesstweek.puzzles.api.VariationPuzzles.Progress;

/** The variation-package index (migration V24) and each account's place in it. */
public interface VariationPuzzleStore {

    /** The rating range of every package, from the library's filter. */
    PuzzleLibraryFilter.Range ratings();

    /** The opening category with this tag, with its display name. */
    Optional<Category> category(Kind kind, String key);

    Map<Phase, Integer> sizes(int categoryId);

    Map<Phase, Progress> progress(String accountId, int categoryId);

    /**
     * Seeks the package's next Puzzle below the account's place (the highest rating first),
     * skipping Mastered and removed Puzzles, and moves the place there.
     */
    Optional<Advance> advance(String accountId, int categoryId, Phase phase, long nowMillis);

    void restart(String accountId, int categoryId, Phase phase);

    record Category(int id, String displayName) {}

    record Advance(long puzzleId, Progress progress) {}
}
