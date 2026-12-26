package com.chesstweek.puzzles.infrastructure;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import com.chesstweek.puzzles.api.PatternFamilies;
import com.chesstweek.puzzles.api.PuzzleFeature;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter.Range;
import com.chesstweek.puzzles.application.LichessPuzzleRecords;
import com.chesstweek.puzzles.application.PuzzleCorpusStore;
import com.chesstweek.puzzles.infrastructure.CorpusChunkWriter.Member;

import static com.chesstweek.puzzles.infrastructure.CorpusChunkWriter.nullableLong;
import static com.chesstweek.puzzles.infrastructure.CorpusChunkWriter.split;

/**
 * Persistence for the full Lichess Puzzle corpus. Each source record is applied idempotently by
 * provider and external ID: new Puzzles are inserted once, existing Puzzles receive the new
 * observation, and immutable position or solution conflicts are rejected and reported.
 */
@Repository
public class JdbcPuzzleCorpusStore implements PuzzleCorpusStore {

    private static final String PROVIDER = LichessPuzzleRecords.PROVIDER;

    private final JdbcTemplate jdbc;
    private final PuzzleCategoryIndex categories;
    private final CorpusChunkWriter chunks;

    public JdbcPuzzleCorpusStore(JdbcTemplate jdbc, PuzzleCategoryIndex categories) {
        this.jdbc = jdbc;
        this.categories = categories;
        this.chunks = new CorpusChunkWriter(jdbc, categories);
    }

    // Lifecycle -----------------------------------------------------------------------------

    @Override
    public ImportRow create(NewImport value) {
        PuzzleLibraryFilter filter = value.filter();
        jdbc.update("""
                INSERT INTO training_puzzle_corpus_import (
                    provider, source_url, source_etag, source_last_modified_ms, snapshot_date,
                    source_bytes, importer_version, state, started_at_ms, updated_at_ms,
                    filter_low_rating, filter_high_rating, filter_max_deviation,
                    filter_min_popularity, filter_min_plays, filter_extra_ranges
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 'downloading', ?, ?, ?, ?, ?, ?, ?, ?)
                """, PROVIDER, value.sourceUrl(), value.sourceEtag(), value.sourceLastModifiedMs(),
                value.snapshotDate().toString(), value.sourceBytes(), value.importerVersion(),
                value.nowMs(), value.nowMs(),
                filter == null ? null : filter.lowRating(), filter == null ? null : filter.highRating(),
                filter == null ? null : filter.maxDeviation(), filter == null ? null : filter.minPopularity(),
                filter == null ? null : filter.minPlays(), StoredLibraryFilter.extra(filter));
        return unfinished().orElseThrow();
    }

    @Override
    public Optional<ImportRow> get(long id) {
        return jdbc.query("SELECT * FROM training_puzzle_corpus_import WHERE id = ?",
                JdbcPuzzleCorpusStore::mapImport, id).stream().findFirst();
    }

    @Override
    public Optional<ImportRow> unfinished() {
        return jdbc.query("""
                SELECT * FROM training_puzzle_corpus_import
                WHERE state IN ('downloading', 'importing', 'finalizing', 'paused')
                ORDER BY id DESC LIMIT 1
                """, JdbcPuzzleCorpusStore::mapImport).stream().findFirst();
    }

    @Override
    public Optional<ImportRow> latestVerified() {
        return jdbc.query("""
                SELECT * FROM training_puzzle_corpus_import
                WHERE state = 'verified' ORDER BY id DESC LIMIT 1
                """, JdbcPuzzleCorpusStore::mapImport).stream().findFirst();
    }

    @Override
    public Optional<ImportRow> latest() {
        return jdbc.query("""
                SELECT * FROM training_puzzle_corpus_import ORDER BY id DESC LIMIT 1
                """, JdbcPuzzleCorpusStore::mapImport).stream().findFirst();
    }

    @Override
    public List<ImportRow> finishedWithSource() {
        return jdbc.query("""
                SELECT * FROM training_puzzle_corpus_import
                WHERE state IN ('verified', 'failed') AND source_deleted = 0
                """, JdbcPuzzleCorpusStore::mapImport);
    }

    @Override
    public Optional<PuzzleLibraryFilter> filter() {
        return StoredLibraryFilter.chosen(jdbc);
    }

    @Override
    public void choose(long id, PuzzleLibraryFilter filter, long nowMs) {
        require(jdbc.update("""
                UPDATE training_puzzle_corpus_import
                SET filter_low_rating = ?, filter_high_rating = ?, filter_max_deviation = ?,
                    filter_min_popularity = ?, filter_min_plays = ?, filter_extra_ranges = ?,
                    updated_at_ms = ?
                WHERE id = ? AND state = 'paused' AND processed_records = 0
                """, filter.lowRating(), filter.highRating(), filter.maxDeviation(),
                filter.minPopularity(), filter.minPlays(), StoredLibraryFilter.extra(filter), nowMs, id));
    }

    /** What {@link PuzzleLibraryFilter#accepts} says of a current observation {@code c}. */
    private static String accepted(PuzzleLibraryFilter filter) {
        return """
                (? IS NULL OR (c.rating >= ? AND c.rating < ?)%s)
                    AND c.rating_deviation <= ? AND c.popularity >= ? AND c.play_count >= ?
                """.formatted(" OR (c.rating >= ? AND c.rating < ?)".repeat(filter.extra().size()));
    }

    /** The arguments of {@link #accepted}. */
    private static Object[] limits(PuzzleLibraryFilter filter) {
        List<Object> limits = new ArrayList<>(
                Arrays.asList(filter.lowRating(), filter.lowRating(), filter.highRating()));
        for (Range range : filter.extra()) {
            limits.add(range.low());
            limits.add(range.high());
        }
        limits.addAll(List.of(filter.maxDeviation(), filter.minPopularity(), filter.minPlays()));
        return limits.toArray();
    }

    @Transactional(readOnly = true)
    @Override
    public StoredCounts counts(PuzzleLibraryFilter filter) {
        String accepted = accepted(filter);
        Object[] limits = limits(filter);
        long[] counts = jdbc.queryForObject("""
                SELECT COUNT(*), COALESCE(SUM(%s), 0) FROM training_puzzle_current c
                WHERE c.corpus_import_id IS NOT NULL
                """.formatted(accepted), (row, number) -> new long[] {row.getLong(1), row.getLong(2)}, limits);
        // Driven from the owner's rows, which are few, instead of from millions of Puzzles.
        long kept = jdbc.queryForObject("""
                SELECT COUNT(*) FROM training_puzzle_current c
                WHERE c.puzzle_id IN (%s) AND c.corpus_import_id IS NOT NULL AND NOT (%s)
                """.formatted(REFERENCED, accepted), Long.class, limits);
        return new StoredCounts(counts[0], counts[1], kept);
    }

    @Transactional(readOnly = true)
    @Override
    public long placesReset(PuzzleLibraryFilter filter) {
        Map<PuzzleFeature, Range> before = FeatureRanges.all(jdbc);
        Map<PuzzleFeature, Range> after = FeatureRanges.after(jdbc, filter);
        long places = same(before, after, PuzzleFeature.VARIATION_PUZZLES) ? 0
                : jdbc.queryForObject("SELECT COUNT(*) FROM training_puzzle_variation_progress", Long.class);
        for (PatternFamilies.Band band : lostBands(before.get(PuzzleFeature.TACTIC_PATTERNS),
                after.get(PuzzleFeature.TACTIC_PATTERNS))) {
            places += jdbc.queryForObject(
                    "SELECT COUNT(*) FROM training_puzzle_family_progress WHERE band = ?", Long.class, band.low());
        }
        return places;
    }

    private static List<PatternFamilies.Band> lostBands(Range before, Range after) {
        if (movedBand(before, after)) {
            return List.of();
        }
        List<PatternFamilies.Band> lost = new ArrayList<>(PuzzleLibraryFilter.bands(before));
        lost.removeAll(PuzzleLibraryFilter.bands(after));
        return lost;
    }

    /**
     * Whether the bands only moved, so their places move with them (decision 8): one band stays one,
     * or, as at a new level, a range of the same width shares no band with the one before.
     */
    private static boolean movedBand(Range before, Range after) {
        List<PatternFamilies.Band> from = PuzzleLibraryFilter.bands(before);
        List<PatternFamilies.Band> to = PuzzleLibraryFilter.bands(after);
        return from.size() == to.size() && (from.size() == 1
                || (width(before) == width(after) && Collections.disjoint(from, to)));
    }

    private static int width(Range range) {
        return range.high() - range.low();
    }

    private static boolean same(
            Map<PuzzleFeature, Range> before, Map<PuzzleFeature, Range> after, PuzzleFeature feature) {
        return before.get(feature).equals(after.get(feature));
    }

    /** Moves every place to the band at the same position, starting from the end the bands move to. */
    private void moveBands(Range before, Range after) {
        List<PatternFamilies.Band> from = PuzzleLibraryFilter.bands(before);
        List<PatternFamilies.Band> to = PuzzleLibraryFilter.bands(after);
        boolean up = to.getFirst().low() > from.getFirst().low();
        for (int step = 0; step < from.size(); step++) {
            int band = up ? from.size() - 1 - step : step;
            jdbc.update("UPDATE training_puzzle_family_progress SET band = ? WHERE band = ?",
                    to.get(band).low(), from.get(band).low());
        }
    }

    @Override
    public void recordDownload(long id, long downloadedBytes, long nowMs) {
        jdbc.update("""
                UPDATE training_puzzle_corpus_import
                SET downloaded_bytes = ?, updated_at_ms = ?
                WHERE id = ? AND state = 'downloading'
                """, downloadedBytes, nowMs, id);
    }

    @Override
    public void downloaded(long id, String checksum, long nowMs) {
        require(jdbc.update("""
                UPDATE training_puzzle_corpus_import
                SET downloaded_bytes = source_bytes, download_checksum = ?, state = 'importing',
                    failure_code = NULL, updated_at_ms = ?
                WHERE id = ? AND state = 'downloading'
                """, checksum, nowMs, id));
    }

    @Override
    public void transition(long id, String state, String failureCode, long nowMs) {
        require(jdbc.update("""
                UPDATE training_puzzle_corpus_import
                SET state = ?, failure_code = ?, updated_at_ms = ?
                WHERE id = ? AND state <> 'verified'
                """, state, failureCode, nowMs, id));
    }

    @Override
    public int markInterrupted(long nowMs) {
        return jdbc.update("""
                UPDATE training_puzzle_corpus_import
                SET state = 'paused', failure_code = 'interrupted', updated_at_ms = ?
                WHERE state IN ('downloading', 'importing', 'finalizing')
                """, nowMs);
    }

    @Override
    public void markSourceDeleted(long id) {
        jdbc.update("UPDATE training_puzzle_corpus_import SET source_deleted = 1 WHERE id = ?", id);
    }

    @Override
    public List<IssueRow> issues(long importId, int limit) {
        return jdbc.query("""
                SELECT record_number, kind, external_id, reason
                FROM training_puzzle_corpus_issue
                WHERE import_id = ? ORDER BY record_number LIMIT ?
                """, (row, number) -> new IssueRow(
                        row.getLong(1), row.getString(2), row.getString(3), row.getString(4)),
                importId, limit);
    }

    @Override
    public long databaseBytes() {
        return pageBytes("PRAGMA page_count");
    }

    @Override
    public long reclaimableBytes() {
        return pageBytes("PRAGMA freelist_count");
    }

    private long pageBytes(String countPragma) {
        long pages = jdbc.queryForObject(countPragma, Long.class);
        long pageSize = jdbc.queryForObject("PRAGMA page_size", Long.class);
        return pages * pageSize;
    }

    // Records -------------------------------------------------------------------------------

    @Transactional
    @Override
    public void applyChunk(
            long importId,
            long expectedProcessed,
            List<Entry> entries,
            boolean complete,
            long nowMs) {
        try {
            require(chunks.apply(importId, expectedProcessed, entries, complete, nowMs));
        } catch (RuntimeException exception) {
            categories.reload();
            throw exception;
        }
    }

    // Finalization --------------------------------------------------------------------------

    @Transactional
    @Override
    public RemovalBatch removeMissing(
            long importId, long afterImportId, long afterPuzzleId, int limit) {
        List<Missing> candidates = jdbc.query("""
                SELECT puzzle_id, corpus_import_id, source_themes, source_opening_tags
                FROM training_puzzle_current
                WHERE (corpus_import_id, puzzle_id) > (?, ?) AND corpus_import_id < ?
                ORDER BY corpus_import_id, puzzle_id
                LIMIT ?
                """, (row, number) -> new Missing(
                        row.getLong(1), row.getLong(2), row.getString(3), row.getString(4)),
                afterImportId, afterPuzzleId, importId, limit);
        int removed = 0;
        int retained = 0;
        List<Member> members = new ArrayList<>();
        List<Long> deleted = new ArrayList<>();
        for (Missing candidate : candidates) {
            boolean keep = jdbc.queryForObject(RETAINED, Integer.class,
                    candidate.puzzleId(), candidate.puzzleId(), candidate.puzzleId(),
                    candidate.puzzleId(), candidate.puzzleId(), candidate.puzzleId(),
                    candidate.puzzleId()) == 1;
            if (keep) {
                retained++;
                continue;
            }
            for (Integer category : categories.categories(
                    split(candidate.themes()), split(candidate.openingTags()), false)) {
                members.add(new Member(category, candidate.puzzleId()));
            }
            deleted.add(candidate.puzzleId());
            removed++;
        }
        chunks.deleteMembers(members);
        if (!deleted.isEmpty()) {
            jdbc.batchUpdate("DELETE FROM training_puzzle_current WHERE puzzle_id = ?",
                    deleted, deleted.size(), (statement, id) -> statement.setLong(1, id));
            jdbc.batchUpdate(
                    "DELETE FROM training_puzzle_family_fingerprint WHERE motif IN "
                            + "('" + String.join("', '", PatternFamilies.MOTIFS) + "') AND puzzle_id = ?",
                    deleted, deleted.size(), (statement, id) -> statement.setLong(1, id));
            jdbc.batchUpdate("DELETE FROM training_puzzle WHERE id = ?",
                    deleted, deleted.size(), (statement, id) -> statement.setLong(1, id));
            jdbc.update("""
                    UPDATE training_puzzle_corpus_import
                    SET removed_puzzles = removed_puzzles + ? WHERE id = ?
                    """, removed, importId);
        }
        Missing last = candidates.isEmpty() ? null : candidates.getLast();
        return new RemovalBatch(
                removed, retained,
                last == null ? afterImportId : last.importId(),
                last == null ? afterPuzzleId : last.puzzleId(),
                candidates.size() < limit);
    }

    /** Puzzle references that preserve a source record removed by a later snapshot. */
    static final String RETAINED = """
            SELECT EXISTS (SELECT 1 FROM training_method_exercise_puzzle WHERE puzzle_id = ?)
                OR EXISTS (SELECT 1 FROM training_puzzle_collection_member WHERE puzzle_id = ?)
                OR EXISTS (SELECT 1 FROM training_puzzle_observation WHERE puzzle_id = ?)
                OR EXISTS (SELECT 1 FROM training_puzzle_attempt WHERE puzzle_id = ?)
                OR EXISTS (SELECT 1 FROM training_puzzle_performance WHERE puzzle_id = ?)
                OR EXISTS (SELECT 1 FROM training_puzzle_session_item WHERE puzzle_id = ?)
                OR EXISTS (SELECT 1 FROM training_woodpecker_puzzle WHERE puzzle_id = ?)
            """;

    /** Every Puzzle {@link #RETAINED} keeps. */
    private static final String REFERENCED = """
            SELECT puzzle_id FROM training_method_exercise_puzzle
            UNION SELECT puzzle_id FROM training_puzzle_collection_member
            UNION SELECT puzzle_id FROM training_puzzle_observation
            UNION SELECT puzzle_id FROM training_puzzle_attempt
            UNION SELECT puzzle_id FROM training_puzzle_performance
            UNION SELECT puzzle_id FROM training_puzzle_session_item
            UNION SELECT puzzle_id FROM training_woodpecker_puzzle
            """;

    @Transactional
    @Override
    public ImportRow verify(long importId, long nowMs) {
        ImportRow row = get(importId).orElseThrow();
        long stored = jdbc.queryForObject("""
                SELECT COUNT(*) FROM training_puzzle_current WHERE corpus_import_id = ?
                """, Long.class, importId);
        long accepted = row.insertedPuzzles() + row.updatedPuzzles() + row.unchangedPuzzles();
        long processed = accepted + row.rejectedRecords() + row.conflictingRecords() + row.filteredRecords();
        long confirmed = accepted + row.conflictingRecords();
        if (!row.recordsComplete() || !"finalizing".equals(row.state())
                || stored != confirmed || processed != row.processedRecords()) {
            throw new IllegalStateException("Puzzle corpus verification failed");
        }
        long retained = jdbc.queryForObject("""
                SELECT COUNT(*) FROM training_puzzle_current WHERE corpus_import_id < ?
                """, Long.class, importId);
        require(jdbc.update("""
                UPDATE training_puzzle_corpus_import
                SET state = 'verified', failure_code = NULL, record_count = ?,
                    retained_puzzles = ?, completed_at_ms = ?, updated_at_ms = ?
                WHERE id = ? AND state = 'finalizing'
                """, stored, retained, nowMs, nowMs, importId));
        applyFilter(row.filter());
        return get(importId).orElseThrow();
    }

    @Transactional
    @Override
    public void switchTo(PuzzleLibraryFilter filter) {
        applyFilter(filter);
    }

    /**
     * Makes a filter the library's: the features' ranges, the indexes built from them, and the places
     * in them.
     */
    private void applyFilter(PuzzleLibraryFilter filter) {
        PuzzleLibraryFilter earlier = StoredLibraryFilter.current(jdbc);
        Map<PuzzleFeature, Range> before = FeatureRanges.all(jdbc);
        StoredLibraryFilter.save(jdbc, filter);
        FeatureRanges.apply(jdbc, filter);
        Map<PuzzleFeature, Range> after = FeatureRanges.all(jdbc);
        if (!same(before, after, PuzzleFeature.VARIATION_PUZZLES)) {
            jdbc.update("DELETE FROM training_puzzle_variation_progress");
        }
        Range from = before.get(PuzzleFeature.TACTIC_PATTERNS);
        Range to = after.get(PuzzleFeature.TACTIC_PATTERNS);
        for (PatternFamilies.Band band : lostBands(from, to)) {
            jdbc.update("DELETE FROM training_puzzle_family_progress WHERE band = ?", band.low());
        }
        if (movedBand(from, to)) {
            moveBands(from, to);
        }
        categories.refreshCounts();
        if (!earlier.equals(filter) || !before.equals(after)) {
            recountPlaces();
        }
    }

    /**
     * A place is a point in its package's order, so it stays valid when the package changes, but
     * the number of Puzzles it covers does not. A place with none of its package left before it
     * starts again.
     */
    private void recountPlaces() {
        jdbc.update("DELETE FROM training_puzzle_family_progress AS p WHERE NOT EXISTS (SELECT 1 "
                + FAMILY_COVERED + ")");
        jdbc.update("UPDATE training_puzzle_family_progress AS p SET presented = (SELECT COUNT(*) "
                + FAMILY_COVERED + ")");
        jdbc.update("DELETE FROM training_puzzle_variation_progress AS p WHERE NOT EXISTS (SELECT 1 "
                + VARIATION_COVERED + ")");
        jdbc.update("UPDATE training_puzzle_variation_progress AS p SET presented = (SELECT COUNT(*) "
                + VARIATION_COVERED + ")");
    }

    private static final String FAMILY_COVERED = """
            FROM training_puzzle_family_member m
            WHERE m.motif = p.motif AND m.family_key = p.family_key AND m.band = p.band
              AND (m.pieces, m.plies, m.rating, m.puzzle_id)
                  <= (p.last_pieces, p.last_plies, p.last_rating, p.last_puzzle_id)
            """;

    /** Variation packages run from the highest rating down. */
    private static final String VARIATION_COVERED = """
            FROM training_puzzle_variation_member m
            WHERE m.category_id = p.category_id AND m.phase = p.phase
              AND (m.rating, m.puzzle_id) >= (p.last_rating, p.last_puzzle_id)
            """;

    // Mapping -------------------------------------------------------------------------------

    private static ImportRow mapImport(ResultSet row, int number) throws SQLException {
        return new ImportRow(
                row.getLong("id"), row.getString("source_url"), row.getString("source_etag"),
                row.getLong("source_last_modified_ms"),
                LocalDate.parse(row.getString("snapshot_date")),
                row.getLong("source_bytes"), row.getLong("downloaded_bytes"),
                row.getString("download_checksum"), row.getString("importer_version"),
                row.getString("state"), row.getString("failure_code"),
                row.getLong("processed_records"), row.getInt("records_complete") == 1,
                row.getLong("inserted_puzzles"), row.getLong("updated_puzzles"),
                row.getLong("unchanged_puzzles"), row.getLong("rejected_records"),
                row.getLong("conflicting_records"), row.getLong("filtered_records"), row.getLong("removed_puzzles"),
                row.getLong("retained_puzzles"), nullableLong(row, "record_count"),
                row.getInt("source_deleted") == 1, row.getLong("started_at_ms"),
                row.getLong("updated_at_ms"), nullableLong(row, "completed_at_ms"),
                nullableLong(row, "filter_max_deviation") == null
                        ? null : StoredLibraryFilter.map(row, "filter_"));
    }

    private static void require(int updatedRows) {
        if (updatedRows != 1) {
            throw new IllegalStateException("Puzzle corpus import state changed unexpectedly");
        }
    }

    private record Missing(long puzzleId, long importId, String themes, String openingTags) {}
}
