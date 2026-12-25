package com.chesstweek.puzzles.api;

import java.text.Normalizer;
import java.util.List;
import java.util.Objects;
import java.util.Optional;

/**
 * The two puzzle packages of a variation (Stage 10 Part 4c, owner decisions 2026-11-27): Lichess
 * Puzzles tagged with the variation's opening and with the Opening or Middlegame Theme, rated
 * 1800-2199, with the guided-course quality gates, played hardest first; a package holds at most
 * its {@value #MAX_PUZZLES} hardest Puzzles. Each package remembers
 * where the owner stopped and skips Mastered Puzzles. Attempts are
 * ordinary Puzzle attempts, so they count in the Training Lists.
 */
public interface VariationPuzzles {

    /** The range while the library holds every rating; otherwise packages use the library's. */
    int LOW_RATING = 1800;
    /** The most Puzzles one package holds: its hardest ones (owner decision, 2026-11-30). */
    int MAX_PUZZLES = 1000;
    /** Exclusive. */
    int HIGH_RATING = 2200;

    /**
     * The packages for an opening name from the Lichess opening table, such as "Caro-Kann Defense:
     * Advance Variation, Short Variation": its variation's Puzzles ("Caro-Kann Defense: Advance
     * Variation") when there are any, otherwise its family's. Empty when the library has neither.
     */
    Optional<Packages> packages(String accountId, String openingName);

    /** Starts the package's next Puzzle below the account's place and moves the place there. */
    Next next(String accountId, Source source, Phase phase);

    /** Forgets the account's place, so the package starts again from its hardest Puzzle. */
    boolean restart(String accountId, Source source, Phase phase);

    /**
     * The Lichess Puzzle opening tag for an opening name: accents and other non-ASCII letters
     * dropped, spaces as underscores, and anything but letters, digits, underscores, and hyphens
     * removed, as Lichess writes the tags ("Caro-Kann Defense: Advance Variation" becomes
     * "Caro-Kann_Defense_Advance_Variation").
     */
    static String tagKey(String name) {
        String ascii = Normalizer.normalize(name, Normalizer.Form.NFD).replaceAll("[^\\x00-\\x7F]", "");
        return ascii.strip().replace(' ', '_').replaceAll("[^A-Za-z0-9_-]", "");
    }

    enum Phase {
        OPENING("opening"),
        MIDDLEGAME("middlegame");

        private final String key;

        Phase(String key) {
            this.key = key;
        }

        public String key() {
            return key;
        }

        public static Optional<Phase> fromKey(String key) {
            for (Phase phase : values()) {
                if (phase.key.equals(key)) {
                    return Optional.of(phase);
                }
            }
            return Optional.empty();
        }
    }

    enum Kind {
        FAMILY("opening_family"),
        VARIATION("opening_variation");

        private final String key;

        Kind(String key) {
            this.key = key;
        }

        public String key() {
            return key;
        }

        public static Optional<Kind> fromKey(String key) {
            for (Kind kind : values()) {
                if (kind.key.equals(key)) {
                    return Optional.of(kind);
                }
            }
            return Optional.empty();
        }
    }

    /** The opening category the packages are drawn from; {@code name} is its display name. */
    record Source(Kind kind, String key, String name) {

        public Source {
            Objects.requireNonNull(kind);
            Objects.requireNonNull(key);
        }

        /** Whether text can be a Lichess opening tag. */
        public static boolean validKey(String key) {
            return key != null && key.matches("[A-Za-z0-9_-]{1,120}");
        }
    }

    /** {@code progress} is null until the account starts the package. */
    record PackageEntry(Phase phase, int puzzles, Progress progress) {}

    /** How many Puzzles were presented since the package was (re)started, and the last rating. */
    record Progress(int presented, int lastRating) {}

    record Packages(Source source, PuzzleLibraryFilter.Range ratings, List<PackageEntry> packages) {

        public Packages {
            packages = List.copyOf(packages);
        }
    }

    enum NextOutcome {
        STARTED,
        /** No Puzzle remains below the account's place. */
        COMPLETE,
        NOT_FOUND
    }

    record Next(NextOutcome outcome, PuzzleTraining.Attempt attempt, Progress progress) {}
}
