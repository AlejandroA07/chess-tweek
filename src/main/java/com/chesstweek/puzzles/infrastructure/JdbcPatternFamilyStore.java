package com.chesstweek.puzzles.infrastructure;

import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import com.chesstweek.puzzles.api.PuzzleFeature;
import com.chesstweek.puzzles.api.PatternFamilies.Band;
import com.chesstweek.puzzles.api.PatternFamilies.Progress;
import com.chesstweek.puzzles.api.PatternFamilies;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;
import com.chesstweek.puzzles.application.PatternFamilyStore;

/**
 * Pattern-family fingerprints, packages, and each account's place (migration V43). Fingerprints are
 * written inside every import and, when missing, at startup; the packages are rebuilt from them and
 * the pattern index ({@code training_puzzle_ladder_member}),
 * so a package holds only current Puzzles that pass the library's filter, of the motif's Theme. Requests only seek
 * the member primary key and read stored package sizes.
 */
@Repository
public class JdbcPatternFamilyStore implements PatternFamilyStore {

    private static final int BAND_WIDTH = PuzzleLibraryFilter.BAND_WIDTH;

    /** The piece letter after the moves before the pattern in a fingerprint, as a word. */
    private static final String PIECE = """
            CASE substr(f.family_key, instr(f.family_key, '_') + 1, 1)
                WHEN 'p' THEN 'pawn' WHEN 'n' THEN 'knight' WHEN 'b' THEN 'bishop'
                WHEN 'r' THEN 'rook' WHEN 'q' THEN 'queen' WHEN 'k' THEN 'king'
            END""";

    /**
     * How a motif's fingerprints are grouped: the family as an SQL expression, and every family it
     * can give. In the fingerprint table {@code family_key} is the full pattern; in the member, package,
     * and progress tables (named in migration V43, before families were by piece) it is the family, or a
     * group inside it ({@link #TARGET_GROUP}, {@link #EXACT_GROUP}). The family expression gives the same
     * family for a group's key as for the fingerprints in it.
     */
    private record Grouping(String family, List<String> families) {

        String placeholders() {
            return String.join(", ", Collections.nCopies(families.size(), "?"));
        }
    }

    /**
     * A Fork family is the forking piece (owner decision, 2026-12-14). A Pin family is the pinning
     * piece and what the pin does, the fingerprint's last letter: it wins the pinned piece ({@code w})
     * or holds it so it cannot take ({@code h}; decision 11, 2026-12-25). A Skewer family is the skewering
     * piece and whether the piece in front, the fingerprint's third letter from the end, is the king
     * (decision 12, 2026-12-26). A Discovered attack family is the line's piece and whether the
     * fingerprint ends as an attack ({@code a}) or as a check or double check (decision 13, 2026-12-26).
     */
    private static final Map<String, Grouping> GROUPINGS = groupings(Map.of(
            "fork", new Grouping(PIECE, List.of("pawn", "knight", "bishop", "rook", "queen", "king")),
            "pin", new Grouping(
                    "(" + PIECE + " || CASE substr(f.family_key, -1) WHEN 'w' THEN '-wins' ELSE '-holds' END)",
                    List.of("bishop-wins", "bishop-holds", "rook-wins", "rook-holds", "queen-wins", "queen-holds")),
            "skewer", new Grouping(
                    "(" + PIECE + " || CASE substr(f.family_key, -3, 1) WHEN 'k' THEN '-king' ELSE '-piece' END)",
                    List.of("bishop-king", "bishop-piece", "rook-king", "rook-piece", "queen-king", "queen-piece")),
            "discoveredAttack", new Grouping(
                    "(" + PIECE + " || CASE substr(f.family_key, -1) WHEN 'a' THEN '-attack' ELSE '-check' END)",
                    List.of("bishop-attack", "bishop-check", "rook-attack", "rook-check", "queen-attack", "queen-check"))));

    /** Adds the motifs that are one family each, whatever the fingerprint (decisions 15 and 16). */
    private static Map<String, Grouping> groupings(Map<String, Grouping> byPiece) {
        Map<String, Grouping> groupings = new HashMap<>(byPiece);
        for (String theme : PatternFamilies.ONE_FAMILY) {
            String family = PatternFamilies.themeFamily(theme);
            groupings.put(theme, new Grouping("'" + family + "'", List.of(family)));
        }
        return Map.copyOf(groupings);
    }

    /** A group by target (decision 14, 2026-12-26): the pattern without the moves before it. */
    private static final String TARGET_GROUP = "substr(f.family_key, instr(f.family_key, '_') + 1)";

    /** A group by exact moves: the whole fingerprint, with the {@code _} also when no move comes before. */
    private static final String EXACT_GROUP =
            "(CASE instr(f.family_key, '_') WHEN 0 THEN '_' ELSE '' END || f.family_key)";

    private final JdbcTemplate jdbc;

    JdbcPatternFamilyStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public List<Long> pendingFingerprints(String motif, int rulesVersion) {
        List<Band> bands = bands();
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
                """, Long.class, motif, motif, bands.getFirst().low(), bands.getLast().high(), rulesVersion);
    }

    @Override
    public List<Long> pendingFingerprints(String motif, int rulesVersion, PuzzleLibraryFilter filter) {
        List<Band> bands = PuzzleLibraryFilter.bands(
                FeatureRanges.after(jdbc, filter).get(PuzzleFeature.TACTIC_PATTERNS));
        return jdbc.queryForList("""
                SELECT m.puzzle_id
                FROM training_puzzle_category category
                JOIN training_puzzle_category_member m ON m.category_id = category.id
                JOIN training_puzzle_current c ON c.puzzle_id = m.puzzle_id
                LEFT JOIN training_puzzle_family_fingerprint f
                  ON f.motif = ? AND f.puzzle_id = m.puzzle_id
                WHERE category.kind = 'theme' AND category.classification_key = ?
                  AND c.rating >= ? AND c.rating < ?
                  AND c.rating_deviation <= ? AND c.popularity >= ? AND c.play_count >= ?
                  AND (f.puzzle_id IS NULL OR f.rules_version <> ?)
                ORDER BY m.puzzle_id
                """, Long.class, motif, motif, bands.getFirst().low(), bands.getLast().high(),
                filter.maxDeviation(), filter.minPopularity(), filter.minPlays(), rulesVersion);
    }

    @Override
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

    @Transactional
    @Override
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

    @Transactional
    @Override
    public void rebuildPackages(String motif, int rulesVersion) {
        List<Band> bands = bands();
        int low = bands.getFirst().low();
        int high = bands.getLast().high();
        jdbc.update("DELETE FROM training_puzzle_family_package WHERE motif = ?", motif);
        jdbc.update("DELETE FROM training_puzzle_family_member WHERE motif = ?", motif);
        for (String key : List.of(GROUPINGS.get(motif).family(), TARGET_GROUP, EXACT_GROUP)) {
            insertMembers(motif, rulesVersion, key, low, high);
        }
        jdbc.update("""
                INSERT INTO training_puzzle_family_package (motif, family_key, band, puzzle_count)
                SELECT motif, family_key, band, COUNT(*)
                FROM training_puzzle_family_member
                WHERE motif = ?
                GROUP BY family_key, band
                """, motif);
        // A place under a key that no family or group of the motif can have can never be used.
        jdbc.update("""
                DELETE FROM training_puzzle_family_progress AS f
                WHERE f.motif = ? AND f.family_key NOT IN (%1$s) AND COALESCE(%2$s, '') NOT IN (%1$s)
                """.formatted(GROUPINGS.get(motif).placeholders(), GROUPINGS.get(motif).family()),
                withFamilies(motif, GROUPINGS.get(motif).families().toArray()));
    }

    /** Adds the packages of one way to group the motif's fingerprints, given as an SQL expression. */
    private void insertMembers(String motif, int rulesVersion, String key, int low, int high) {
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
                """.formatted(key), motif, low, BAND_WIDTH, BAND_WIDTH, low, low, BAND_WIDTH, motif, rulesVersion,
                motif, low, high, PatternFamilies.MIN_PACKAGE_SIZE);
    }

    @Override
    public boolean packagesStale(String motif) {
        Grouping grouping = GROUPINGS.get(motif);
        return missing(motif, "IN", grouping.family()) || missing(motif, "NOT IN", TARGET_GROUP);
    }

    /**
     * Whether no package of a level is stored, though the fingerprints give one. A group by exact moves
     * is never larger than its group by target, so the target level answers for both.
     */
    private boolean missing(String motif, String level, String key) {
        Boolean stored = jdbc.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM training_puzzle_family_package WHERE motif = ? AND family_key %s (%s))
                """.formatted(level, GROUPINGS.get(motif).placeholders()), Boolean.class, withFamilies(motif));
        if (Boolean.TRUE.equals(stored)) {
            return false;
        }
        List<Band> bands = bands();
        int low = bands.getFirst().low();
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS (
                    SELECT 1
                    FROM training_puzzle_category category
                    JOIN training_puzzle_ladder_member l ON l.category_id = category.id
                    JOIN training_puzzle_family_fingerprint f ON f.motif = ? AND f.puzzle_id = l.puzzle_id
                    WHERE category.kind = 'theme' AND category.classification_key = ?
                      AND l.rating >= ? AND l.rating < ? AND f.family_key IS NOT NULL
                    GROUP BY %s, (l.rating - ?) / ?
                    HAVING COUNT(*) >= ?)
                """.formatted(key), Boolean.class, motif, motif, low, bands.getLast().high(), low, BAND_WIDTH,
                PatternFamilies.MIN_PACKAGE_SIZE));
    }

    /** The rating bands of the feature's range, lowest first; there is always at least one. */
    private List<Band> bands() {
        return PuzzleLibraryFilter.bands(FeatureRanges.current(jdbc, PuzzleFeature.TACTIC_PATTERNS));
    }

    private Map<Integer, Band> bandsByLow() {
        Map<Integer, Band> bands = new HashMap<>();
        for (Band band : bands()) {
            bands.put(band.low(), band);
        }
        return bands;
    }

    /** The motif, then each of its families, then the rest, for a query with one family list. */
    private static Object[] withFamilies(String motif, Object... rest) {
        List<Object> arguments = new java.util.ArrayList<>();
        arguments.add(motif);
        arguments.addAll(GROUPINGS.get(motif).families());
        arguments.addAll(List.of(rest));
        return arguments.toArray();
    }

    @Override
    public List<PackageRow> packages(String motif) {
        Map<Integer, Band> bands = bandsByLow();
        return jdbc.query("""
                SELECT family_key, band, puzzle_count FROM training_puzzle_family_package
                WHERE motif = ? AND family_key IN (%s)
                """.formatted(GROUPINGS.get(motif).placeholders()), (row, number) -> new PackageRow(
                        row.getString(1), bands.get(row.getInt(2)), row.getInt(3)),
                withFamilies(motif)).stream().filter(row -> row.band() != null).toList();
    }

    @Override
    public List<PackageRow> groupPackages(String motif, String familyKey) {
        Map<Integer, Band> bands = bandsByLow();
        return jdbc.query("""
                SELECT f.family_key, f.band, f.puzzle_count FROM training_puzzle_family_package f
                WHERE f.motif = ? AND f.family_key NOT IN (%s) AND %s = ?
                """.formatted(GROUPINGS.get(motif).placeholders(), GROUPINGS.get(motif).family()),
                (row, number) -> new PackageRow(
                        row.getString(1), bands.get(row.getInt(2)), row.getInt(3)),
                withFamilies(motif, familyKey)).stream().filter(row -> row.band() != null).toList();
    }

    @Override
    public Map<Band, Integer> packageSizes(String motif, String familyKey) {
        Map<Integer, Band> bands = bandsByLow();
        Map<Band, Integer> sizes = new LinkedHashMap<>();
        jdbc.query("""
                SELECT band, puzzle_count FROM training_puzzle_family_package
                WHERE motif = ? AND family_key = ?
                ORDER BY band
                """, row -> {
                    Band band = bands.get(row.getInt(1));
                    if (band != null) {
                        sizes.put(band, row.getInt(2));
                    }
                }, motif, familyKey);
        return sizes;
    }

    @Override
    public Map<Band, Progress> progress(String accountId, String motif, String familyKey) {
        Map<Integer, Band> bands = bandsByLow();
        Map<Band, Progress> progress = new HashMap<>();
        jdbc.query("""
                SELECT band, presented, last_rating FROM training_puzzle_family_progress
                WHERE account_id = ? AND motif = ? AND family_key = ?
                """, row -> {
                    Band band = bands.get(row.getInt(1));
                    if (band != null) {
                        progress.put(band, new Progress(row.getInt(2), row.getInt(3)));
                    }
                }, accountId, motif, familyKey);
        return progress;
    }

    @Transactional
    @Override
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

    @Override
    public void restart(String accountId, String motif, String familyKey, Band band) {
        jdbc.update("""
                DELETE FROM training_puzzle_family_progress
                WHERE account_id = ? AND motif = ? AND family_key = ? AND band = ?
                """, accountId, motif, familyKey, band.low());
    }

    private record Place(int pieces, int plies, int rating, long puzzleId, int presented) {}
}
