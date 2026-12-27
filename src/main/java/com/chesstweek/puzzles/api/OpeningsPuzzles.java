package com.chesstweek.puzzles.api;

import java.util.List;
import java.util.Objects;
import java.util.Optional;

import com.chesstweek.openings.api.Repertoires.Color;
import com.chesstweek.puzzles.api.VariationPuzzles.Phase;

/**
 * Openings Puzzles (docs/specs/openings-puzzles.md): Lichess library Puzzles from the openings on the
 * owner's My Openings cards, for the whole opening and for each variation saved on its card, split
 * into an Opening and a Middlegame package ({@link Phase}, shared with the Study this variation
 * packages, whose rows and progress stay separate).
 * A package holds the Puzzles in the library's rating range (docs/specs/puzzle-library-filter.md)
 * that have the owner's side to move, easiest first. Each Puzzle counts as
 * done once its first attempt in the package is finished, whatever the result; attempts are ordinary
 * Puzzle attempts, so they count in the Training Lists. Mastered Puzzles are not skipped.
 */
public interface OpeningsPuzzles {

    /**
     * The version of the index rules (gates, side to move). Raising it, like changing the
     * rating range, rebuilds the index on the next start.
     */
    int INDEX_RULES_VERSION = 3;

    /** The openings on the owner's cards, their variations, and each package's size and progress. */
    Overview overview(String accountId);

    /** Whether the index is being rebuilt after startup, so its sizes are not yet the current ones. */
    boolean preparing();

    /**
     * The whole opening, when {@code key} is the opening's own, or one variation of its card, with its
     * starting line. Empty when the owner's cards do not have it.
     */
    Optional<VariationDetail> variation(String accountId, String opening, String key);

    /** Starts the package's first unfinished Puzzle. */
    Next next(String accountId, String opening, String key, Phase phase);

    /** Forgets which of the package's Puzzles are done; false when the cards do not have the variation. */
    boolean restart(String accountId, String opening, String key, Phase phase);

    /** Whether text can be a variation key (a Lichess opening tag); the cards decide whether it is one. */
    static boolean validKey(String key) {
        return VariationPuzzles.Source.validKey(key);
    }

    /** An opening of the owner's cards. {@code side} is the owner's, to move in every one of its Puzzles. */
    record Opening(String key, String name, Color side) {

        public Opening {
            Objects.requireNonNull(key);
            Objects.requireNonNull(name);
            Objects.requireNonNull(side);
        }
    }

    /**
     * One package: its size, how many of its Puzzles are done, and how many of those were solved
     * clean (first try, no hint, no wrong move).
     */
    record PackageEntry(Phase phase, int puzzles, int done, int solvedClean) {

        public PackageEntry {
            Objects.requireNonNull(phase);
        }

        /** Done Puzzles over the package size, rounded down; 0 for an empty package. */
        public int percentDone() {
            return percent(done, puzzles);
        }

        /** Puzzles solved clean over the package size, rounded down; 0 for an empty package. */
        public int percentSolvedClean() {
            return percent(solvedClean, puzzles);
        }
    }

    record Variation(String key, String name, List<PackageEntry> packages) {

        public Variation {
            Objects.requireNonNull(key);
            Objects.requireNonNull(name);
            packages = List.copyOf(packages);
        }

        public int puzzles() {
            return packages.stream().mapToInt(PackageEntry::puzzles).sum();
        }

        /** The average of the non-empty packages' percentages, rounded down; 0 when all are empty. */
        public int percentDone() {
            List<PackageEntry> played = packages.stream().filter(entry -> entry.puzzles() > 0).toList();
            return played.isEmpty() ? 0
                    : played.stream().mapToInt(PackageEntry::percentDone).sum() / played.size();
        }
    }

    /** The first variation is the whole opening. */
    record OpeningEntry(Opening opening, List<Variation> variations) {

        public OpeningEntry {
            Objects.requireNonNull(opening);
            variations = List.copyOf(variations);
        }

        /** Done Puzzles over all the opening's packages, rounded down. */
        public int percentDone() {
            int done = 0;
            int puzzles = 0;
            for (Variation variation : variations) {
                for (PackageEntry entry : variation.packages()) {
                    done += entry.done();
                    puzzles += entry.puzzles();
                }
            }
            return percent(done, puzzles);
        }
    }

    /** {@code low} is inclusive and {@code high} exclusive. */
    record Overview(int low, int high, List<OpeningEntry> openings) {

        public Overview {
            openings = List.copyOf(openings);
        }
    }

    /** A variation with the moves (UCI) from the starting position to the position that names it. */
    record VariationDetail(
            Opening opening, PuzzleLibraryFilter.Range ratings, Variation variation, List<String> startingLine) {

        public VariationDetail {
            Objects.requireNonNull(opening);
            Objects.requireNonNull(ratings);
            Objects.requireNonNull(variation);
            startingLine = List.copyOf(startingLine);
        }
    }

    enum NextOutcome {
        STARTED,
        /** Every Puzzle of the package is done. */
        COMPLETE,
        NOT_FOUND
    }

    /** {@code position} is the started Puzzle's place in the package, from 1. */
    record Next(NextOutcome outcome, PuzzleTraining.Attempt attempt, int position, PackageEntry entry) {}

    private static int percent(int part, int whole) {
        return whole <= 0 ? 0 : (int) Math.min(100, (long) part * 100 / whole);
    }
}
