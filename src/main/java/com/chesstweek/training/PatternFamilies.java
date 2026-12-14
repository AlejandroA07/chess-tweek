package com.chesstweek.training;

import java.util.List;
import java.util.Optional;

/**
 * Pattern families (Stage 9B, {@code docs/planning/17-pattern-families.md}): look-alike Puzzles back
 * to back. A family is the quality-gated Puzzles of one motif whose solution has the same moves
 * before the pattern and the same pattern, wherever it stands on the board; its key is documented
 * on {@code training.internal.families.ForkFingerprints}. A package is a family within one
 * {@link Band}, shown only with at least {@link #MIN_PACKAGE_SIZE} Puzzles, and played from the
 * fewest pieces on the board, then the shorter solution, then the lower rating, skipping Mastered
 * Puzzles. Each package remembers where the account stopped. Attempts are ordinary Puzzle attempts.
 */
public interface PatternFamilies {

    /** The motifs with families: Fork first (owner decision, 2026-12-14). */
    List<String> MOTIFS = List.of("fork");

    /** The smallest package that is shown (owner decision, 2026-12-14). */
    int MIN_PACKAGE_SIZE = 10;

    /** The longest family key; migration V43 stores keys of 3 to this many characters. */
    int MAX_FAMILY_KEY_LENGTH = 400;

    /** The characters and length a family key can have, for checking keys at the boundary. */
    String FAMILY_KEY_PATTERN = "[a-z.=_-]{3," + MAX_FAMILY_KEY_LENGTH + "}";

    /** The motif's families with their shown packages, the largest first; empty for a motif without families. */
    Optional<FamilyList> families(String motif);

    /** One family's shown packages with the account's place, or empty for an unknown family. */
    Optional<Family> family(String accountId, String motif, String familyKey);

    /** Starts an attempt on the package's next Puzzle after where the account stopped. */
    Next next(String accountId, String motif, String familyKey, Band band);

    /** Forgets where the account stopped in a shown package; false for an unknown package. */
    boolean restart(String accountId, String motif, String familyKey, Band band);

    /** The rating bands, lower bound inclusive and upper bound exclusive (owner decision, 2026-12-14). */
    enum Band {
        FROM_1500("1500-1700", 1500, 1700),
        FROM_1700("1700-1900", 1700, 1900),
        FROM_1900("1900-2100", 1900, 2100),
        FROM_2100("2100-2300", 2100, 2300);

        private final String key;
        private final int low;
        private final int high;

        Band(String key, int low, int high) {
            this.key = key;
            this.low = low;
            this.high = high;
        }

        /** The stable URL form. */
        public String key() {
            return key;
        }

        public int low() {
            return low;
        }

        public int high() {
            return high;
        }

        public static Optional<Band> fromKey(String key) {
            for (Band band : values()) {
                if (band.key.equals(key)) {
                    return Optional.of(band);
                }
            }
            return Optional.empty();
        }

        public static Optional<Band> fromLow(int low) {
            for (Band band : values()) {
                if (band.low == low) {
                    return Optional.of(band);
                }
            }
            return Optional.empty();
        }
    }

    record FamilyList(String motif, List<FamilySummary> families) {}

    /** A family, the Puzzles in its shown packages, and each shown package's size, by band. */
    record FamilySummary(String key, int puzzles, List<BandSize> packages) {}

    record BandSize(Band band, int puzzles) {}

    record Family(String motif, String key, List<PackageEntry> packages) {}

    /** {@code progress} is null until the account starts the package. */
    record PackageEntry(Band band, int puzzles, Progress progress) {}

    /** The position in the package of the last presented Puzzle, and its rating. */
    record Progress(int presented, int lastRating) {}

    enum NextOutcome {
        STARTED,
        /** No Puzzle remains after the account's place in the package. */
        COMPLETE,
        NOT_FOUND
    }

    record Next(NextOutcome outcome, PuzzleTraining.Attempt attempt, Progress progress) {}
}
