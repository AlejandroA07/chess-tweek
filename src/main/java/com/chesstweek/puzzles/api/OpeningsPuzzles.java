package com.chesstweek.puzzles.api;

import java.util.List;
import java.util.Objects;
import java.util.Optional;

import com.chesstweek.puzzles.api.VariationPuzzles.Phase;

/**
 * Openings Puzzles (docs/specs/openings-puzzles.md, owner decisions 2026-12-10): Lichess
 * library Puzzles from the owner's two openings, the London System as White and the Caro-Kann
 * Defense as Black, split by variation into an Opening and a Middlegame package ({@link Phase},
 * shared with the Study this variation packages, whose rows and progress stay separate).
 * A package holds the Puzzles in the library's rating range (docs/specs/puzzle-library-filter.md),
 * or rated {@value #LOW_RATING} to below {@value #HIGH_RATING} while it holds every rating, that pass the
 * guided-course quality gates and have the owner's side to move, easiest first. Each Puzzle counts as
 * done once its first attempt in the package is finished, whatever the result; attempts are ordinary
 * Puzzle attempts, so they count in the Training Lists. Mastered Puzzles are not skipped.
 */
public interface OpeningsPuzzles {

    /** The range while the library holds every rating; the upper bound is exclusive. */
    int LOW_RATING = 1600;
    int HIGH_RATING = 2000;

    /**
     * The version of the index rules (catalogue, gates, side to move). Raising it, like changing the
     * rating range, rebuilds the index on the next start.
     */
    int INDEX_RULES_VERSION = 1;

    /**
     * The five London System cards (owner decision 5), as the Lichess opening tags they hold, in the
     * order they are shown. {@code London_System} is the family tag, so it also holds the family's
     * {@code Other_variations} and {@code Poisoned_Pawn_Variation}.
     */
    List<String> LONDON_TAGS = List.of(
            "Queens_Pawn_Game_London_System",
            "Queens_Pawn_Game_Accelerated_London_System",
            "Indian_Defense_London_System",
            "Indian_Defense_Accelerated_London_System",
            "London_System");

    /** The Caro-Kann family tag; every Caro-Kann variation tag starts with it and an underscore. */
    String CARO_KANN_FAMILY = "Caro-Kann_Defense";

    /**
     * The Lichess tag of the Caro-Kann lines without a variation of their own: the "Other Caro-Kann
     * lines" card, listed last. Every other Caro-Kann variation tag with Puzzles is a card of its own,
     * however few Puzzles it has (owner decision, 2026-12-10).
     */
    String CARO_KANN_OTHER = "Caro-Kann_Defense_Other_variations";

    /** Both openings, their variations, and each package's size and progress. */
    Overview overview(String accountId);

    /** Whether the index is being rebuilt after startup, so its sizes are not yet the current ones. */
    boolean preparing();

    /** One variation with its starting line, or empty when the catalogue has no such variation. */
    Optional<VariationDetail> variation(String accountId, String key);

    /** Starts the package's first unfinished Puzzle. */
    Next next(String accountId, String key, Phase phase);

    /** Forgets which of the package's Puzzles are done; false when there is no such variation. */
    boolean restart(String accountId, String key, Phase phase);

    /**
     * The catalogue in one line, stored with the index so a change to the London tags or the
     * Caro-Kann family rebuilds it on the next start.
     */
    String CATALOGUE = String.join(",", LONDON_TAGS) + "|" + CARO_KANN_FAMILY + "_*|" + CARO_KANN_OTHER;

    /** Whether text can be a variation key (a Lichess opening tag); the index decides whether it is one. */
    static boolean validKey(String key) {
        return VariationPuzzles.Source.validKey(key);
    }

    /**
     * The opening a variation key belongs to: a London tag, or any Caro-Kann variation tag. The
     * index rebuild applies the same rule in SQL.
     */
    static Optional<Opening> openingOf(String key) {
        if (!validKey(key)) {
            return Optional.empty();
        }
        if (LONDON_TAGS.contains(key)) {
            return Optional.of(Opening.LONDON);
        }
        return key.startsWith(CARO_KANN_FAMILY + "_") ? Optional.of(Opening.CARO_KANN) : Optional.empty();
    }

    enum Side {
        WHITE("white"),
        BLACK("black");

        private final String key;

        Side(String key) {
            this.key = key;
        }

        public String key() {
            return key;
        }
    }

    enum Opening {
        LONDON("london", "London System", Side.WHITE),
        CARO_KANN("caro-kann", "Caro-Kann Defense", Side.BLACK);

        private final String key;
        private final String displayName;
        private final Side side;

        Opening(String key, String displayName, Side side) {
            this.key = key;
            this.displayName = displayName;
            this.side = side;
        }

        public String key() {
            return key;
        }

        public String displayName() {
            return displayName;
        }

        /** The side the owner plays, which is the side to move in every Puzzle of the opening. */
        public Side side() {
            return side;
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
