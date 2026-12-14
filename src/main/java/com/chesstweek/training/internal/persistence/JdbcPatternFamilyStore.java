package com.chesstweek.training.internal.persistence;

import java.util.Collections;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import com.chesstweek.training.PatternFamilies;
import com.chesstweek.training.PatternFamilies.Band;
import com.chesstweek.training.PatternFamilies.Progress;

/**
 * Pattern-family fingerprints, packages, and each account's place (migration V43). Fingerprints are
 * written inside every import and, when missing, at startup; the packages are rebuilt from them and
 * the pattern ladder index,
 * so a package holds only current, quality-gated Puzzles of the motif's Theme. Requests only seek
 * the member primary key and read stored package sizes.
 */
@Repository
public class JdbcPatternFamilyStore {

    /** The rating range covered by the bands. */
    private static final int LOW = Band.FROM_1500.low();
    private static final int HIGH = Band.FROM_2100.high();
    private static final int BAND_WIDTH = 200;

    /**
     * A family is the forking piece (owner decision, 2026-12-14): the piece letter after the moves
     * before the fork in a fingerprint, as a word. The fingerprint keeps the full pattern, so a finer
     * family can later be derived here without fingerprinting again. In the fingerprint table
     * {@code family_key} is that full pattern; in the member, package, and progress tables (named in
     * migration V43, before families were by piece) it is the family, one of {@link #FAMILIES}.
     */
    private static final String FAMILY = """
            CASE substr(f.family_key, instr(f.family_key, '_') + 1, 1)
                WHEN 'p' THEN 'pawn' WHEN 'n' THEN 'knight' WHEN 'b' THEN 'bishop'
                WHEN 'r' THEN 'rook' WHEN 'q' THEN 'queen' WHEN 'k' THEN 'king'
            END""";

    /** Every Fork family, in the order of {@link #FAMILY}. */
    static final List<String> FAMILIES = List.of("pawn", "knight", "bishop", "rook", "queen", "king");
    private static final String FAMILY_PLACEHOLDERS = String.join(", ", Collections.nCopies(FAMILIES.size(), "?"));

    private final JdbcTemplate jdbc;

    JdbcPatternFamilyStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** One Puzzle's position and solution, for fingerprinting. */
    public record PuzzleMoves(long puzzleId, String positionFen, List<String> solution) {}

    /** One computed fingerprint; {@code familyKey} is null when the Puzzle shows no pattern. */
    public record Fingerprint(long puzzleId, String familyKey, int pieces, int plies) {}

    /** A shown package of a family. */
    public record PackageRow(String familyKey, Band band, int puzzles) {}

    public record Advance(long puzzleId, Progress progress) {}

    /**
     * The motif's ladder Puzzles within the bands' rating range that have no fingerprint of
     * {@code rulesVersion}, by Puzzle ID.
     */
    public List<Long> pendingFingerprints(String motif, int rulesVersion) {
        return jdbc.queryForList("""
                SELECT l.puzzle_id
                FROM training_puzzle_category category
                JOIN training_puzzle_ladder_member l ON l.category_id = category.id
                LEFT JOIN training_puzzle_family_fingerprint f
                  ON f.motif = ? AND f.puzzle_id = l.puzzle_id
                WHERE category.kind = 'theme' AND category.classification_key = ?
                  AND l.rating >= ? AND l.rating < ?
                  AND (f.puzzle_id IS NULL OR f.rules_version <> ?)
                ORDER BY l.puzzle_id
                """, Long.class, motif, motif, LOW, HIGH, rulesVersion);
    }

    /** The positions and solutions of the given Puzzles; unknown IDs are left out. */
    public List<PuzzleMoves> puzzles(List<Long> puzzleIds) {
        if (puzzleIds.isEmpty()) {
            return List.of();
        }
        String placeholders = String.join(", ", Collections.nCopies(puzzleIds.size(), "?"));
        return jdbc.query("""
                SELECT id, position_fen, solution_uci FROM training_puzzle WHERE id IN (%s)
                """.formatted(placeholders),
                (row, number) -> new PuzzleMoves(
                        row.getLong(1), row.getString(2), List.of(row.getString(3).split(" "))),
                puzzleIds.toArray());
    }

    /** Stores fingerprints, replacing any earlier fingerprint of the same Puzzles. */
    @Transactional
    public void saveFingerprints(String motif, int rulesVersion, List<Fingerprint> fingerprints) {
        jdbc.batchUpdate("""
                INSERT INTO training_puzzle_family_fingerprint (
                    motif, puzzle_id, rules_version, family_key, pieces, plies
                ) VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT (motif, puzzle_id) DO UPDATE SET
                    rules_version = excluded.rules_version,
                    family_key = excluded.family_key,
                    pieces = excluded.pieces,
                    plies = excluded.plies
                """, fingerprints, fingerprints.size(), (statement, fingerprint) -> {
                    statement.setString(1, motif);
                    statement.setLong(2, fingerprint.puzzleId());
                    statement.setInt(3, rulesVersion);
                    statement.setString(4, fingerprint.familyKey());
                    statement.setInt(5, fingerprint.pieces());
                    statement.setInt(6, fingerprint.plies());
                });
    }

    /**
     * Rebuilds the motif's packages from its ladder Puzzles and their fingerprints of
     * {@code rulesVersion}, one family per forking piece, keeping only packages of at least
     * {@link PatternFamilies#MIN_PACKAGE_SIZE}.
     */
    @Transactional
    public void rebuildPackages(String motif, int rulesVersion) {
        jdbc.update("DELETE FROM training_puzzle_family_package WHERE motif = ?", motif);
        jdbc.update("DELETE FROM training_puzzle_family_member WHERE motif = ?", motif);
        jdbc.update("""
                INSERT INTO training_puzzle_family_member (
                    motif, family_key, band, pieces, plies, rating, puzzle_id
                )
                SELECT ?, family, band, pieces, plies, rating, puzzle_id FROM (
                    SELECT %1$s AS family, (l.rating - ?) / ? * ? + ? AS band, f.pieces, f.plies,
                           l.rating, l.puzzle_id,
                           COUNT(*) OVER (PARTITION BY %1$s, (l.rating - ?) / ?) AS size
                    FROM training_puzzle_category category
                    JOIN training_puzzle_ladder_member l ON l.category_id = category.id
                    JOIN training_puzzle_family_fingerprint f
                      ON f.motif = ? AND f.puzzle_id = l.puzzle_id AND f.rules_version = ?
                    WHERE category.kind = 'theme' AND category.classification_key = ?
                      AND l.rating >= ? AND l.rating < ?
                      AND f.family_key IS NOT NULL)
                WHERE size >= ?
                """.formatted(FAMILY), motif, LOW, BAND_WIDTH, BAND_WIDTH, LOW, LOW, BAND_WIDTH, motif, rulesVersion,
                motif, LOW, HIGH, PatternFamilies.MIN_PACKAGE_SIZE);
        jdbc.update("""
                INSERT INTO training_puzzle_family_package (motif, family_key, band, puzzle_count)
                SELECT motif, family_key, band, COUNT(*)
                FROM training_puzzle_family_member
                WHERE motif = ?
                GROUP BY family_key, band
                """, motif);
        // A place in a family that is no longer one (an exact pattern from before) can never be used.
        jdbc.update("""
                DELETE FROM training_puzzle_family_progress
                WHERE motif = ? AND family_key NOT IN (%s)
                """.formatted(FAMILY_PLACEHOLDERS), withFamilies(motif));
    }

    /**
     * Whether the motif's packages need a rebuild without any new fingerprint: a stored family is
     * not one of {@link #FAMILIES}, or fingerprints with a pattern exist but no package was built.
     */
    public boolean packagesStale(String motif) {
        Boolean stale = jdbc.queryForObject("""
                SELECT EXISTS (
                           SELECT 1 FROM training_puzzle_family_package
                           WHERE motif = ? AND family_key NOT IN (%s))
                    OR (NOT EXISTS (SELECT 1 FROM training_puzzle_family_package WHERE motif = ?)
                        AND EXISTS (
                            SELECT 1 FROM training_puzzle_family_fingerprint
                            WHERE motif = ? AND family_key IS NOT NULL))
                """.formatted(FAMILY_PLACEHOLDERS), Boolean.class, withFamilies(motif, motif, motif));
        return Boolean.TRUE.equals(stale);
    }

    /** The first argument, then every family, then the rest, for a query with one family list. */
    private static Object[] withFamilies(String first, Object... rest) {
        List<Object> arguments = new java.util.ArrayList<>();
        arguments.add(first);
        arguments.addAll(FAMILIES);
        arguments.addAll(List.of(rest));
        return arguments.toArray();
    }

    /** Every shown package of the motif. */
    public List<PackageRow> packages(String motif) {
        return jdbc.query("""
                SELECT family_key, band, puzzle_count FROM training_puzzle_family_package
                WHERE motif = ?
                """, (row, number) -> new PackageRow(
                        row.getString(1), Band.fromLow(row.getInt(2)).orElseThrow(), row.getInt(3)),
                motif);
    }

    /** The sizes of one family's shown packages, in band order; empty for an unknown family. */
    public Map<Band, Integer> packageSizes(String motif, String familyKey) {
        Map<Band, Integer> sizes = new EnumMap<>(Band.class);
        jdbc.query("""
                SELECT band, puzzle_count FROM training_puzzle_family_package
                WHERE motif = ? AND family_key = ?
                """, row -> {
                    sizes.put(Band.fromLow(row.getInt(1)).orElseThrow(), row.getInt(2));
                }, motif, familyKey);
        return sizes;
    }

    /** The account's place in every package of one family it has started. */
    public Map<Band, Progress> progress(String accountId, String motif, String familyKey) {
        Map<Band, Progress> progress = new EnumMap<>(Band.class);
        jdbc.query("""
                SELECT band, presented, last_rating FROM training_puzzle_family_progress
                WHERE account_id = ? AND motif = ? AND family_key = ?
                """, row -> {
                    progress.put(Band.fromLow(row.getInt(1)).orElseThrow(),
                            new Progress(row.getInt(2), row.getInt(3)));
                }, accountId, motif, familyKey);
        return progress;
    }

    /**
     * Finds the package's first Puzzle after the account's place that is still current and not
     * Mastered for the account, and moves the place there. Empty when none remains; the place is
     * then unchanged.
     */
    @Transactional
    public Optional<Advance> advance(
            String accountId, String motif, String familyKey, Band band, long nowMillis) {
        Place place = jdbc.query("""
                SELECT last_pieces, last_plies, last_rating, last_puzzle_id, presented
                FROM training_puzzle_family_progress
                WHERE account_id = ? AND motif = ? AND family_key = ? AND band = ?
                """, (row, number) -> new Place(
                        row.getInt(1), row.getInt(2), row.getInt(3), row.getLong(4), row.getInt(5)),
                accountId, motif, familyKey, band.low()).stream().findFirst()
                .orElse(new Place(0, 0, 0, 0, 0));
        List<Place> found = jdbc.query("""
                SELECT m.pieces, m.plies, m.rating, m.puzzle_id
                FROM training_puzzle_family_member m
                WHERE m.motif = ? AND m.family_key = ? AND m.band = ?
                  AND (m.pieces, m.plies, m.rating, m.puzzle_id) > (?, ?, ?, ?)
                  AND EXISTS (
                      SELECT 1 FROM training_puzzle_current c WHERE c.puzzle_id = m.puzzle_id)
                  AND NOT EXISTS (
                      SELECT 1 FROM training_puzzle_performance s
                      WHERE s.account_id = ? AND s.puzzle_id = m.puzzle_id
                        AND s.list = 'mastered')
                ORDER BY m.pieces, m.plies, m.rating, m.puzzle_id LIMIT 1
                """, (row, number) -> new Place(
                        row.getInt(1), row.getInt(2), row.getInt(3), row.getLong(4), 0),
                motif, familyKey, band.low(), place.pieces(), place.plies(), place.rating(),
                place.puzzleId(), accountId);
        if (found.isEmpty()) {
            return Optional.empty();
        }
        Place next = found.getFirst();
        // The place counts any Mastered or removed Puzzles skipped since the last one, so it stays
        // the served Puzzle's position in the package.
        Integer passed = jdbc.queryForObject("""
                SELECT COUNT(*) FROM training_puzzle_family_member
                WHERE motif = ? AND family_key = ? AND band = ?
                  AND (pieces, plies, rating, puzzle_id) > (?, ?, ?, ?)
                  AND (pieces, plies, rating, puzzle_id) <= (?, ?, ?, ?)
                """, Integer.class, motif, familyKey, band.low(), place.pieces(), place.plies(),
                place.rating(), place.puzzleId(), next.pieces(), next.plies(), next.rating(),
                next.puzzleId());
        int presented = place.presented() + (passed == null ? 1 : passed);
        jdbc.update("""
                INSERT INTO training_puzzle_family_progress (
                    account_id, motif, family_key, band, last_pieces, last_plies, last_rating,
                    last_puzzle_id, presented, updated_at_ms
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (account_id, motif, family_key, band) DO UPDATE SET
                    last_pieces = excluded.last_pieces,
                    last_plies = excluded.last_plies,
                    last_rating = excluded.last_rating,
                    last_puzzle_id = excluded.last_puzzle_id,
                    presented = excluded.presented,
                    updated_at_ms = excluded.updated_at_ms
                """, accountId, motif, familyKey, band.low(), next.pieces(), next.plies(),
                next.rating(), next.puzzleId(), presented, nowMillis);
        return Optional.of(new Advance(next.puzzleId(), new Progress(presented, next.rating())));
    }

    /** Forgets the account's place in one package. */
    public void restart(String accountId, String motif, String familyKey, Band band) {
        jdbc.update("""
                DELETE FROM training_puzzle_family_progress
                WHERE account_id = ? AND motif = ? AND family_key = ? AND band = ?
                """, accountId, motif, familyKey, band.low());
    }

    private record Place(int pieces, int plies, int rating, long puzzleId, int presented) {}
}
