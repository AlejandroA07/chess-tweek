package com.chesstweek.puzzles.infrastructure;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import org.springframework.jdbc.core.JdbcTemplate;

import com.chesstweek.puzzles.application.LichessPuzzleRecords;
import com.chesstweek.puzzles.application.PuzzleCorpusStore.Accepted;
import com.chesstweek.puzzles.application.PuzzleCorpusStore.Entry;
import com.chesstweek.puzzles.application.PuzzleCorpusStore.Filtered;
import com.chesstweek.puzzles.application.PuzzleCorpusStore.IssueRow;
import com.chesstweek.puzzles.application.PuzzleCorpusStore.Rejected;
import com.chesstweek.puzzles.application.PuzzleImportBatch;

import static com.chesstweek.puzzles.application.PuzzleCorpusStore.MAX_STORED_ISSUES;

/**
 * Saves one chunk of Puzzle corpus records for {@link JdbcPuzzleCorpusStore}: sorts each record
 * into a new Puzzle, a changed or unchanged observation, a conflict, or a rejection, then writes
 * the Puzzles, their current observations, category membership, and issues in batches. It runs
 * inside the store's transaction. Moved from {@link JdbcPuzzleCorpusStore}.
 */
final class CorpusChunkWriter {

    private static final int LOOKUP_BATCH = 500;
    private static final String PROVIDER = LichessPuzzleRecords.PROVIDER;

    private final JdbcTemplate jdbc;
    private final PuzzleCategoryIndex categories;

    CorpusChunkWriter(JdbcTemplate jdbc, PuzzleCategoryIndex categories) {
        this.jdbc = jdbc;
        this.categories = categories;
    }

    /** Saves the chunk; returns how many import rows advanced their cursor, which must be one. */
    int apply(
            long importId, long expectedProcessed, List<Entry> entries, boolean complete, long nowMs) {
        List<Accepted> accepted = new ArrayList<>();
        List<IssueRow> issues = new ArrayList<>();
        long filtered = 0;
        for (Entry entry : entries) {
            switch (entry) {
                case Accepted value -> accepted.add(value);
                case Rejected value -> issues.add(new IssueRow(
                        value.recordNumber(), "rejected", value.externalId(), value.reason()));
                case Filtered _ -> filtered++;
            }
        }
        long rejected = issues.size();
        long conflicts = 0;
        Map<String, Existing> existing = existing(accepted.stream()
                .map(value -> value.row().externalId()).toList());
        Set<String> seen = new HashSet<>();
        List<Accepted> inserts = new ArrayList<>();
        List<Accepted> missingCurrent = new ArrayList<>();
        List<Change> changes = new ArrayList<>();
        List<Long> unchanged = new ArrayList<>();
        List<Long> confirmed = new ArrayList<>();
        for (Accepted value : accepted) {
            PuzzleImportBatch.PuzzleRow row = value.row();
            Existing stored = existing.get(row.externalId());
            if (!seen.add(row.externalId())
                    || (stored != null && Objects.equals(stored.importId(), importId))) {
                issues.add(new IssueRow(
                        value.recordNumber(), "rejected", row.externalId(), "duplicate_id"));
                rejected++;
            } else if (stored == null) {
                inserts.add(value);
            } else if (!stored.sourceFen().equals(row.sourceFen())
                    || !stored.sourceMoves().equals(join(row.sourceMoves()))) {
                issues.add(new IssueRow(
                        value.recordNumber(), "conflict", row.externalId(), "immutable_conflict"));
                conflicts++;
                confirmed.add(stored.id());
            } else if (!stored.hasCurrent()) {
                missingCurrent.add(value);
            } else if (stored.sameObservation(row)) {
                unchanged.add(stored.id());
            } else {
                changes.add(new Change(stored, row));
            }
        }

        insertPuzzles(inserts, nowMs);
        Map<String, Existing> created = existing(inserts.stream()
                .map(value -> value.row().externalId()).toList());
        List<Member> members = new ArrayList<>();
        List<CurrentRow> currents = new ArrayList<>();
        for (Accepted value : inserts) {
            currents.add(new CurrentRow(created.get(value.row().externalId()).id(), value.row()));
        }
        for (Accepted value : missingCurrent) {
            currents.add(new CurrentRow(existing.get(value.row().externalId()).id(), value.row()));
        }
        insertCurrent(importId, currents);
        for (CurrentRow current : currents) {
            for (Integer category : categories.categories(
                    current.row().themes(), current.row().openingTags(), true)) {
                members.add(new Member(category, current.puzzleId()));
            }
        }
        insertMembers(members);
        applyChanges(importId, changes);
        markUnchanged(importId, unchanged);
        // A conflicting record still proves the ID is in this snapshot: keep the stored Puzzle.
        markUnchanged(importId, confirmed);
        storeIssues(importId, issues);

        int updatedRows = jdbc.update("""
                UPDATE training_puzzle_corpus_import
                SET processed_records = ?, records_complete = ?,
                    inserted_puzzles = inserted_puzzles + ?,
                    updated_puzzles = updated_puzzles + ?,
                    unchanged_puzzles = unchanged_puzzles + ?,
                    rejected_records = rejected_records + ?,
                    conflicting_records = conflicting_records + ?,
                    filtered_records = filtered_records + ?,
                    updated_at_ms = ?
                WHERE id = ? AND state = 'importing' AND processed_records = ?
                  AND records_complete = 0
                """,
                expectedProcessed + entries.size(), complete ? 1 : 0, inserts.size(),
                changes.size() + missingCurrent.size(), unchanged.size(), rejected, conflicts,
                filtered, nowMs, importId, expectedProcessed);
        return updatedRows;
    }

    private void insertPuzzles(List<Accepted> inserts, long nowMs) {
        if (inserts.isEmpty()) {
            return;
        }
        jdbc.batchUpdate("""
                INSERT INTO training_puzzle (
                    provider, external_id, source_fen, source_moves_uci, setup_move_uci,
                    position_fen, solution_uci, game_url, license, created_at_ms
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, inserts, inserts.size(), (statement, value) -> {
                    PuzzleImportBatch.PuzzleRow row = value.row();
                    statement.setString(1, row.provider());
                    statement.setString(2, row.externalId());
                    statement.setString(3, row.sourceFen());
                    statement.setString(4, join(row.sourceMoves()));
                    statement.setString(5, row.setupMove());
                    statement.setString(6, row.positionFen());
                    statement.setString(7, join(row.solutionMoves()));
                    statement.setString(8, row.gameUrl());
                    statement.setString(9, row.license());
                    statement.setLong(10, nowMs);
                });
    }

    private void insertCurrent(long importId, List<CurrentRow> rows) {
        if (rows.isEmpty()) {
            return;
        }
        jdbc.batchUpdate("""
                INSERT INTO training_puzzle_current (
                    puzzle_id, corpus_import_id, rating, rating_deviation, popularity,
                    play_count, source_themes, source_opening_tags, daily_date
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, rows, rows.size(), (statement, current) -> {
                    PuzzleImportBatch.PuzzleRow row = current.row();
                    statement.setLong(1, current.puzzleId());
                    statement.setLong(2, importId);
                    statement.setInt(3, row.rating());
                    statement.setInt(4, row.ratingDeviation());
                    statement.setInt(5, row.popularity());
                    statement.setInt(6, row.playCount());
                    statement.setString(7, join(row.themes()));
                    statement.setString(8, join(row.openingTags()));
                    statement.setString(9, row.dailyDate() == null ? null : row.dailyDate().toString());
                });
    }

    private void applyChanges(long importId, List<Change> changes) {
        if (changes.isEmpty()) {
            return;
        }
        jdbc.batchUpdate("""
                UPDATE training_puzzle_current
                SET corpus_import_id = ?, rating = ?, rating_deviation = ?, popularity = ?,
                    play_count = ?, source_themes = ?, source_opening_tags = ?, daily_date = ?
                WHERE puzzle_id = ?
                """, changes, changes.size(), (statement, change) -> {
                    PuzzleImportBatch.PuzzleRow row = change.row();
                    statement.setLong(1, importId);
                    statement.setInt(2, row.rating());
                    statement.setInt(3, row.ratingDeviation());
                    statement.setInt(4, row.popularity());
                    statement.setInt(5, row.playCount());
                    statement.setString(6, join(row.themes()));
                    statement.setString(7, join(row.openingTags()));
                    statement.setString(8, row.dailyDate() == null ? null : row.dailyDate().toString());
                    statement.setLong(9, change.stored().id());
                });
        List<Member> removed = new ArrayList<>();
        List<Member> added = new ArrayList<>();
        for (Change change : changes) {
            Existing stored = change.stored();
            Set<Integer> before = new LinkedHashSet<>(categories.categories(
                    split(stored.themes()), split(stored.openingTags()), false));
            Set<Integer> after = new LinkedHashSet<>(categories.categories(
                    change.row().themes(), change.row().openingTags(), true));
            for (Integer category : before) {
                if (!after.contains(category)) {
                    removed.add(new Member(category, stored.id()));
                }
            }
            for (Integer category : after) {
                if (!before.contains(category)) {
                    added.add(new Member(category, stored.id()));
                }
            }
        }
        deleteMembers(removed);
        insertMembers(added);
    }

    private void markUnchanged(long importId, List<Long> puzzleIds) {
        if (puzzleIds.isEmpty()) {
            return;
        }
        jdbc.batchUpdate("""
                UPDATE training_puzzle_current SET corpus_import_id = ? WHERE puzzle_id = ?
                """, puzzleIds, puzzleIds.size(), (statement, puzzleId) -> {
                    statement.setLong(1, importId);
                    statement.setLong(2, puzzleId);
                });
    }

    private void storeIssues(long importId, List<IssueRow> issues) {
        if (issues.isEmpty()) {
            return;
        }
        int stored = jdbc.queryForObject(
                "SELECT COUNT(*) FROM training_puzzle_corpus_issue WHERE import_id = ?",
                Integer.class, importId);
        List<IssueRow> kept = issues.stream()
                .sorted((left, right) -> Long.compare(left.recordNumber(), right.recordNumber()))
                .limit(Math.max(0, MAX_STORED_ISSUES - stored))
                .toList();
        if (kept.isEmpty()) {
            return;
        }
        jdbc.batchUpdate("""
                INSERT OR IGNORE INTO training_puzzle_corpus_issue (
                    import_id, record_number, kind, external_id, reason
                ) VALUES (?, ?, ?, ?, ?)
                """, kept, kept.size(), (statement, issue) -> {
                    statement.setLong(1, importId);
                    statement.setLong(2, issue.recordNumber());
                    statement.setString(3, issue.kind());
                    statement.setString(4, issue.externalId());
                    statement.setString(5, issue.reason());
                });
    }

    private void insertMembers(List<Member> members) {
        if (members.isEmpty()) {
            return;
        }
        jdbc.batchUpdate("""
                INSERT OR IGNORE INTO training_puzzle_category_member (category_id, puzzle_id)
                VALUES (?, ?)
                """, members, members.size(), (statement, member) -> {
                    statement.setInt(1, member.category());
                    statement.setLong(2, member.puzzleId());
                });
    }

    void deleteMembers(List<Member> members) {
        if (members.isEmpty()) {
            return;
        }
        jdbc.batchUpdate("""
                DELETE FROM training_puzzle_category_member
                WHERE category_id = ? AND puzzle_id = ?
                """, members, members.size(), (statement, member) -> {
                    statement.setInt(1, member.category());
                    statement.setLong(2, member.puzzleId());
                });
    }

    private Map<String, Existing> existing(List<String> externalIds) {
        if (externalIds.isEmpty()) {
            return Map.of();
        }
        Map<String, Existing> found = new HashMap<>();
        for (int start = 0; start < externalIds.size(); start += LOOKUP_BATCH) {
            List<String> slice = externalIds.subList(
                    start, Math.min(externalIds.size(), start + LOOKUP_BATCH));
            List<Object> arguments = new ArrayList<>(slice.size() + 1);
            arguments.add(PROVIDER);
            arguments.addAll(slice);
            jdbc.query("""
                    SELECT p.id, p.external_id, p.source_fen, p.source_moves_uci,
                           c.puzzle_id AS current_id, c.corpus_import_id, c.rating,
                           c.rating_deviation, c.popularity, c.play_count, c.source_themes,
                           c.source_opening_tags, c.daily_date
                    FROM training_puzzle p
                    LEFT JOIN training_puzzle_current c ON c.puzzle_id = p.id
                    WHERE p.provider = ? AND p.external_id IN (%s)
                    """.formatted(String.join(",", Collections.nCopies(slice.size(), "?"))),
                    row -> {
                        Existing value = mapExisting(row);
                        found.put(value.externalId(), value);
                    }, arguments.toArray());
        }
        return found;
    }

    private static Existing mapExisting(ResultSet row) throws SQLException {
        boolean hasCurrent = row.getObject("current_id") != null;
        return new Existing(
                row.getLong("id"), row.getString("external_id"), row.getString("source_fen"),
                row.getString("source_moves_uci"), hasCurrent,
                nullableLong(row, "corpus_import_id"),
                hasCurrent ? row.getInt("rating") : 0,
                hasCurrent ? row.getInt("rating_deviation") : 0,
                hasCurrent ? row.getInt("popularity") : 0,
                hasCurrent ? row.getInt("play_count") : 0,
                row.getString("source_themes"), row.getString("source_opening_tags"),
                row.getString("daily_date"));
    }

    static Long nullableLong(ResultSet row, String column) throws SQLException {
        long value = row.getLong(column);
        return row.wasNull() ? null : value;
    }

    private static String join(List<String> values) {
        return String.join(" ", values);
    }

    static List<String> split(String value) {
        return value == null || value.isBlank() ? List.of() : List.of(value.split(" "));
    }

    private record Existing(
            long id,
            String externalId,
            String sourceFen,
            String sourceMoves,
            boolean hasCurrent,
            Long importId,
            int rating,
            int ratingDeviation,
            int popularity,
            int playCount,
            String themes,
            String openingTags,
            String dailyDate) {

        boolean sameObservation(PuzzleImportBatch.PuzzleRow row) {
            return rating == row.rating()
                    && ratingDeviation == row.ratingDeviation()
                    && popularity == row.popularity()
                    && playCount == row.playCount()
                    && Objects.equals(themes, join(row.themes()))
                    && Objects.equals(openingTags, join(row.openingTags()))
                    && Objects.equals(dailyDate,
                            row.dailyDate() == null ? null : row.dailyDate().toString());
        }
    }

    private record Change(Existing stored, PuzzleImportBatch.PuzzleRow row) {}

    private record CurrentRow(long puzzleId, PuzzleImportBatch.PuzzleRow row) {}

    record Member(int category, long puzzleId) {}
}
