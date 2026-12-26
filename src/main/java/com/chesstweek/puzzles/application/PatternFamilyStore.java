package com.chesstweek.puzzles.application;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import com.chesstweek.puzzles.api.PatternFamilies.Band;
import com.chesstweek.puzzles.api.PatternFamilies.Progress;
import com.chesstweek.puzzles.api.PatternFamilies;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;

/**
 * Pattern-family fingerprints, packages, and each account's place (migration V43). Fingerprints are
 * written inside every import and, when missing, at startup; the packages are rebuilt from them and
 * the pattern index ({@code training_puzzle_ladder_member}),
 * so a package holds only current Puzzles that pass the library's filter, of the motif's Theme. Requests only seek
 * the member primary key and read stored package sizes.
 */
public interface PatternFamilyStore {

    /**
     * The motif's Puzzles in the pattern index within the bands' rating range that have no fingerprint of
     * {@code rulesVersion}, by Puzzle ID.
     */
    List<Long> pendingFingerprints(String motif, int rulesVersion);

    /**
     * The motif's stored Puzzles that will be in the pattern index within the bands' rating range once
     * {@code filter} is the library's, and that have no fingerprint of {@code rulesVersion}, by Puzzle ID.
     */
    List<Long> pendingFingerprints(String motif, int rulesVersion, PuzzleLibraryFilter filter);

    /** The positions and solutions of the given Puzzles; unknown IDs are left out. */
    List<PuzzleMoves> puzzles(List<Long> puzzleIds);

    /** Stores fingerprints, replacing any earlier fingerprint of the same Puzzles. */
    void saveFingerprints(String motif, int rulesVersion, List<Fingerprint> fingerprints);

    /**
     * Rebuilds the motif's packages from its Puzzles in the pattern index and their fingerprints of
     * {@code rulesVersion}, grouped into the motif's families and the groups inside them, keeping only
     * packages of at least {@link PatternFamilies#MIN_PACKAGE_SIZE}.
     */
    void rebuildPackages(String motif, int rulesVersion);

    /**
     * Whether the motif's packages need a rebuild without any new fingerprint: no family's package is
     * stored, or no group's, though the fingerprints give one that is large enough to show.
     */
    boolean packagesStale(String motif);

    /** Every shown package of the motif's families, without the groups inside them. */
    List<PackageRow> packages(String motif);

    /** Every shown package of the groups inside one family; empty for a group or an unknown family. */
    List<PackageRow> groupPackages(String motif, String familyKey);

    /** The sizes of one family's shown packages, in band order; empty for an unknown family. */
    Map<Band, Integer> packageSizes(String motif, String familyKey);

    /** The account's place in every package of one family it has started. */
    Map<Band, Progress> progress(String accountId, String motif, String familyKey);

    /**
     * Finds the package's first Puzzle after the account's place that is still current and not
     * Mastered for the account, and moves the place there. Empty when none remains; the place is
     * then unchanged.
     */
    Optional<Advance> advance(
            String accountId, String motif, String familyKey, Band band, long nowMillis);

    /** Forgets the account's place in one package. */
    void restart(String accountId, String motif, String familyKey, Band band);

    /** One Puzzle's position and solution, for fingerprinting. */
    record PuzzleMoves(long puzzleId, String positionFen, List<String> solution) {}

    /** One computed fingerprint; {@code familyKey} is null when the Puzzle shows no pattern. */
    record Fingerprint(long puzzleId, String familyKey, int pieces, int plies) {}

    /** A shown package of a family. */
    record PackageRow(String familyKey, Band band, int puzzles) {}

    record Advance(long puzzleId, Progress progress) {}
}
