package com.chesstweek.puzzles.application;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import com.chesstweek.puzzles.api.PuzzleLibraryFilter;
import com.chesstweek.puzzles.api.OpeningsPuzzles;
import com.chesstweek.puzzles.api.VariationPuzzles.Phase;

/**
 * The Openings Puzzles index (migration V39) and each account's attempts started from its
 * packages. The index is derived data: {@link #rebuild} runs after every Puzzle import and at
 * startup when the stored index state differs from {@link OpeningsPuzzles}' rules; requests only
 * read it. Progress is read from the linked attempts, so no read writes.
 */
public interface OpeningsPuzzleStore {

    /** The rating range of every package, from the library's filter. */
    PuzzleLibraryFilter.Range ratings();

    /** Whether the stored index was built with the current rules, rating range, and catalogue. */
    boolean current();

    /** Whether the library holds more than the given number of current Puzzles; reads at most that many plus one. */
    boolean libraryLargerThan(int puzzles);

    /**
     * Rebuilds every package: the London System tags with White to move and the Caro-Kann
     * variation tags with Black to move (the rule of {@link OpeningsPuzzles#openingOf}), rated in
     * range, passing the guided-course quality gates, and carrying the Opening or Middlegame Theme.
     * Each tag is its own variation, however few Puzzles it has, and no package is capped.
     */
    void rebuild();

    /** Every variation key in the index with its package sizes; a package not listed is empty. */
    Map<String, Map<Phase, Integer>> sizes();

    /** The result of every done Puzzle of the account, over Puzzles still in their package. */
    List<FirstResult> firstResults(String accountId);

    /** Done and solved-clean counts per variation and package. */
    Map<String, Map<Phase, Done>> done(String accountId);

    /**
     * The package's first Puzzle after {@code after} (rating, then Puzzle ID; null for the start)
     * that the account has not done and that is still in the library.
     */
    Optional<Member> firstUndone(String accountId, String key, Phase phase, Member after);

    /** The Puzzle's place in its package, from 1. */
    int position(String key, Phase phase, Member member);

    /** Links an attempt the account just started to the package it was started from. */
    void started(String accountId, String key, Phase phase, long puzzleId, long attemptId);

    void restart(String accountId, String key, Phase phase);

    /** The display name the library gives an opening tag, if it knows the tag. */
    Optional<String> libraryName(String key);

    record Done(int done, int solvedClean) {}

    record Member(int rating, long puzzleId) {}

    /** {@code result} is clean, helped, or failed. */
    record FirstResult(String variationKey, Phase phase, long puzzleId, String result) {

        public boolean clean() {
            return "clean".equals(result);
        }
    }
}
