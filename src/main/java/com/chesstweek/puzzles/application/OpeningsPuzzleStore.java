package com.chesstweek.puzzles.application;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import com.chesstweek.openings.api.Repertoires.Color;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;
import com.chesstweek.puzzles.api.OpeningsPuzzles;
import com.chesstweek.puzzles.api.VariationPuzzles.Phase;

/**
 * The Openings Puzzles index (migrations V39 and V69) and each account's attempts started from its
 * packages. The index is derived data: {@link #rebuild} runs after every Puzzle import and at
 * startup when the stored index state differs from {@link OpeningsPuzzles}' rules; requests only
 * read it. Progress is read from the linked attempts, so no read writes.
 */
public interface OpeningsPuzzleStore {

    /** The rating range of every package, from the library's filter. */
    PuzzleLibraryFilter.Range ratings();

    /** Whether the stored index was built with the current rules and rating range. */
    boolean current();

    /** Whether the library holds more than the given number of current Puzzles; reads at most that many plus one. */
    boolean libraryLargerThan(int puzzles);

    /**
     * Rebuilds every package: each opening and variation tag of the library, for each side to move,
     * rated in range, passing the library's quality limits, and carrying the Opening or Middlegame
     * Theme. No package is capped.
     */
    void rebuild();

    /** The package sizes of the given lines; a package not listed is empty. */
    Map<Line, Map<Phase, Integer>> sizes(Set<Line> lines);

    /** The result of every done Puzzle of the account, over Puzzles still in their package. */
    List<FirstResult> firstResults(String accountId);

    /** Done and solved-clean counts per variation and package. */
    Map<Line, Map<Phase, Done>> done(String accountId);

    /**
     * The package's first Puzzle after {@code after} (rating, then Puzzle ID; null for the start)
     * that the account has not done and that is still in the library.
     */
    Optional<Member> firstUndone(String accountId, Line line, Phase phase, Member after);

    /** The Puzzle's place in its package, from 1. */
    int position(Line line, Phase phase, Member member);

    /** Links an attempt the account just started to the package it was started from. */
    void started(String accountId, String key, Phase phase, long puzzleId, long attemptId);

    /** Forgets the package's results for the line's side; the other side keeps its own. */
    void restart(String accountId, Line line, Phase phase);

    /** An opening or variation tag, with the side to move in its Puzzles. */
    record Line(String key, Color side) {}

    record Done(int done, int solvedClean) {}

    record Member(int rating, long puzzleId) {}

    /** {@code result} is clean, helped, or failed. */
    record FirstResult(Line line, Phase phase, long puzzleId, String result) {

        public boolean clean() {
            return "clean".equals(result);
        }
    }
}
