package com.chesstweek.puzzles.api;

import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * Pattern families (Stage 9B, {@code docs/specs/pattern-families.md}): look-alike Puzzles back
 * to back. A Fork family is the fork Puzzles whose forking piece is the same; its key
 * is the piece as a word ({@code knight}, {@code queen}, {@code rook}, {@code bishop}, {@code pawn},
 * {@code king}; owner decision, 2026-12-14). A Pin family is the pinning piece and whether the pin
 * wins the pinned piece or holds it so it cannot take ({@code rook-wins}, {@code queen-holds};
 * decision 11, 2026-12-25). A Skewer family is the skewering piece and whether it goes through the
 * king or another piece ({@code rook-king}, {@code bishop-piece}; decision 12, 2026-12-26). A Discovered attack family is
 * the piece behind the one that moves, and whether it attacks or gives check ({@code queen-attack},
 * {@code rook-check}; decision 13, 2026-12-26). A named mate is one family ({@code smothered-mate};
 * decision 15, 2026-12-26), and so is each other motif ({@code hanging-piece}; decision 16,
 * 2026-12-26) and advanced Theme ({@code quiet-move}; decision 17, 2026-12-27).
 *
 * <p>Inside a family the owner chooses how alike the Puzzles are (decision 14, 2026-12-26): the whole family,
 * a group by target, or a group by exact moves. A group's key is the end of the fingerprint ({@code n-kq}) or
 * the whole of it, always with the {@code _} that ends the moves before the pattern ({@code qxc.kx_n-kq},
 * {@code _n-kq}). A group is played like a family: every method that takes a family key takes a group's key.
 *
 * <p>A package is a family or group within one
 * {@link Band}, shown only with at least {@link #MIN_PACKAGE_SIZE} Puzzles, and played from the
 * fewest pieces on the board, then the shorter solution, then the lower rating, skipping Mastered
 * Puzzles. Each package remembers where the account stopped. Attempts are ordinary Puzzle attempts.
 */
public interface PatternFamilies {

    /** The other Lichess motifs, each with one family (decision 16, 2026-12-26). */
    List<String> OTHER_MOTIFS = List.of(
            "advancedPawn", "attackingF2F7", "capturingDefender", "doubleCheck", "exposedKing", "hangingPiece",
            "kingsideAttack", "queensideAttack", "sacrifice", "trappedPiece");

    /** Lichess's advanced Themes, each with one family (decision 17, 2026-12-27). */
    List<String> ADVANCED_THEMES = List.of(
            "attraction", "clearance", "collinearMove", "defensiveMove", "deflection", "discoveredCheck",
            "interference", "intermezzo", "quietMove", "xRayAttack", "zugzwang");

    /** The Lichess Themes of the named mates, each a motif with one family (decision 15, 2026-12-26). */
    List<String> NAMED_MATES = List.of(
            "anastasiaMate", "arabianMate", "backRankMate", "balestraMate", "blindSwineMate", "bodenMate",
            "cornerMate", "doubleBishopMate", "dovetailMate", "epauletteMate", "hookMate", "killBoxMate",
            "morphysMate", "operaMate", "pillsburysMate", "smotheredMate", "swallowstailMate", "triangleMate",
            "vukovicMate");

    /** The motifs that are one family each, named by their Theme ({@link #themeFamily}). */
    List<String> ONE_FAMILY = Stream.of(OTHER_MOTIFS, ADVANCED_THEMES, NAMED_MATES).flatMap(List::stream).toList();

    /** The motifs with families, named by their Lichess Theme. */
    List<String> MOTIFS = Stream.concat(
            Stream.of("fork", "pin", "skewer", "discoveredAttack"), ONE_FAMILY.stream()).toList();

    /** The only family of a motif in {@link #ONE_FAMILY}: its Theme as a key, such as {@code smothered-mate}. */
    static String themeFamily(String theme) {
        // A key holds no digits.
        return theme.equals("attackingF2F7") ? "attacking-f-pawn" : theme.replaceAll("([A-Z])", "-$1").toLowerCase(Locale.ROOT);
    }

    /** The smallest package that is shown (owner decision, 2026-12-14). */
    int MIN_PACKAGE_SIZE = 10;

    /** The longest family key; migration V43 stores keys of 3 to this many characters. */
    int MAX_FAMILY_KEY_LENGTH = 400;

    /** The characters and length a family key can have, for checking keys at the boundary. */
    String FAMILY_KEY_PATTERN = "[a-z.=_-]{3," + MAX_FAMILY_KEY_LENGTH + "}";

    /** Every motif's families, in the order of {@link #MOTIFS}. */
    List<FamilyList> families();

    /** The motif's families with their shown packages, the largest first; empty for a motif without families. */
    Optional<FamilyList> families(String motif);

    /** One family's or group's shown packages with the account's place, or empty for an unknown one. */
    Optional<Family> family(String accountId, String motif, String familyKey);

    /** The groups inside one family with their shown packages, the largest first, or empty for an unknown family. */
    Optional<Groups> groups(String motif, String familyKey);

    /** Starts an attempt on the package's next Puzzle after where the account stopped. */
    Next next(String accountId, String motif, String familyKey, Band band);

    /** Forgets where the account stopped in a shown package; false for an unknown package. */
    boolean restart(String accountId, String motif, String familyKey, Band band);

    /**
     * A rating band, lower bound inclusive and upper bound exclusive. The bands follow the library's
     * rating range ({@link PuzzleLibraryFilter#bands}).
     */
    record Band(int low, int high) {

        private static final Pattern URL_FORM = Pattern.compile("([1-9][0-9]{2,3})-([1-9][0-9]{2,3})");

        /** The stable URL form. */
        public String key() {
            return low + "-" + high;
        }

        /** The band a URL form names; whether the library has it is for the caller to check. */
        public static Optional<Band> fromKey(String text) {
            Matcher match = URL_FORM.matcher(text == null ? "" : text);
            if (!match.matches()) {
                return Optional.empty();
            }
            Band band = new Band(Integer.parseInt(match.group(1)), Integer.parseInt(match.group(2)));
            int width = band.high() - band.low();
            return width > 0 && width <= PuzzleLibraryFilter.BAND_WIDTH
                            && band.low() % PuzzleLibraryFilter.RATING_STEP == 0
                            && band.high() % PuzzleLibraryFilter.RATING_STEP == 0
                    ? Optional.of(band) : Optional.empty();
        }
    }

    record FamilyList(String motif, List<FamilySummary> families) {}

    /** A family, the Puzzles in its shown packages, and each shown package's size, by band. */
    record FamilySummary(String key, int puzzles, List<BandSize> packages) {}

    record BandSize(Band band, int puzzles) {}

    /** {@code targetGroups} and {@code exactGroups} count the groups inside a family; both are 0 for a group. */
    record Family(String motif, String key, List<PackageEntry> packages, int targetGroups, int exactGroups) {}

    /** A family's groups by target and by exact moves. */
    record Groups(String motif, String key, List<FamilySummary> targets, List<FamilySummary> exact) {}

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
