package com.chesstweek.training.internal.persistence;

import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import com.chesstweek.training.VariationPuzzles.Kind;
import com.chesstweek.training.VariationPuzzles.Phase;
import com.chesstweek.training.VariationPuzzles.Progress;

/** The variation-package index (migration V24) and each account's place in it. */
@Repository
public class JdbcVariationPuzzleStore {

    private final JdbcTemplate jdbc;

    public JdbcVariationPuzzleStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** The opening category with this tag, with its display name. */
    @Transactional(readOnly = true)
    public Optional<Category> category(Kind kind, String key) {
        return jdbc.query("""
                SELECT category.id, classification.display_name
                FROM training_puzzle_category category
                JOIN training_puzzle_classification classification
                  ON classification.kind = category.kind
                 AND classification.classification_key = category.classification_key
                WHERE category.kind = ? AND category.classification_key = ?
                """, (row, number) -> new Category(row.getInt(1), row.getString(2)),
                kind.key(), key).stream().findFirst();
    }

    @Transactional(readOnly = true)
    public Map<Phase, Integer> sizes(int categoryId) {
        Map<Phase, Integer> sizes = new EnumMap<>(Phase.class);
        for (Phase phase : Phase.values()) {
            sizes.put(phase, 0);
        }
        jdbc.query("""
                SELECT phase, puzzle_count FROM training_puzzle_variation_count WHERE category_id = ?
                """, row -> {
                    Phase.fromKey(row.getString(1)).ifPresent(phase -> {
                        try {
                            sizes.put(phase, row.getInt(2));
                        } catch (java.sql.SQLException exception) {
                            throw new IllegalStateException(exception);
                        }
                    });
                }, categoryId);
        return sizes;
    }

    @Transactional(readOnly = true)
    public Map<Phase, Progress> progress(String accountId, int categoryId) {
        Map<Phase, Progress> progress = new EnumMap<>(Phase.class);
        jdbc.query("""
                SELECT phase, presented, last_rating FROM training_puzzle_variation_progress
                WHERE account_id = ? AND category_id = ?
                """, row -> {
                    Phase phase = Phase.fromKey(row.getString(1)).orElse(null);
                    if (phase != null) {
                        progress.put(phase, new Progress(row.getInt(2), row.getInt(3)));
                    }
                }, accountId, categoryId);
        return progress;
    }

    /**
     * Seeks the package's next Puzzle below the account's place (the highest rating first),
     * skipping Mastered and removed Puzzles, and moves the place there.
     */
    @Transactional
    public Optional<Advance> advance(String accountId, int categoryId, Phase phase, long nowMillis) {
        Cursor cursor = jdbc.query("""
                SELECT last_rating, last_puzzle_id, presented FROM training_puzzle_variation_progress
                WHERE account_id = ? AND category_id = ? AND phase = ?
                """, (row, number) -> new Cursor(row.getInt(1), row.getLong(2), row.getInt(3)),
                accountId, categoryId, phase.key()).stream().findFirst()
                // Above every member: ratings are below 2200, so (2200, any id) starts at the top.
                .orElse(new Cursor(PuzzleCategoryIndex.VARIATION_HIGH, Long.MAX_VALUE, 0));
        List<Found> found = jdbc.query("""
                SELECT v.rating, v.puzzle_id FROM training_puzzle_variation_member v
                WHERE v.category_id = ? AND v.phase = ?
                  AND (v.rating < ? OR (v.rating = ? AND v.puzzle_id < ?))
                  AND EXISTS (SELECT 1 FROM training_puzzle_current c WHERE c.puzzle_id = v.puzzle_id)
                  AND NOT EXISTS (
                      SELECT 1 FROM training_puzzle_performance s
                      WHERE s.account_id = ? AND s.puzzle_id = v.puzzle_id AND s.list = 'mastered')
                ORDER BY v.rating DESC, v.puzzle_id DESC LIMIT 1
                """, (row, number) -> new Found(row.getInt(1), row.getLong(2)),
                categoryId, phase.key(), cursor.rating(), cursor.rating(), cursor.puzzleId(), accountId);
        if (found.isEmpty()) {
            return Optional.empty();
        }
        Found next = found.getFirst();
        // The place counts skipped Mastered or removed Puzzles, so the shown number stays exact.
        Integer skipped = jdbc.queryForObject("""
                SELECT COUNT(*) FROM training_puzzle_variation_member
                WHERE category_id = ? AND phase = ?
                  AND (rating < ? OR (rating = ? AND puzzle_id < ?))
                  AND (rating > ? OR (rating = ? AND puzzle_id > ?))
                """, Integer.class, categoryId, phase.key(), cursor.rating(), cursor.rating(), cursor.puzzleId(),
                next.rating(), next.rating(), next.puzzleId());
        int presented = cursor.presented() + (skipped == null ? 0 : skipped) + 1;
        jdbc.update("""
                INSERT INTO training_puzzle_variation_progress
                    (account_id, category_id, phase, last_rating, last_puzzle_id, presented, updated_at_ms)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (account_id, category_id, phase) DO UPDATE SET
                    last_rating = excluded.last_rating, last_puzzle_id = excluded.last_puzzle_id,
                    presented = excluded.presented, updated_at_ms = excluded.updated_at_ms
                """, accountId, categoryId, phase.key(), next.rating(), next.puzzleId(), presented, nowMillis);
        return Optional.of(new Advance(next.puzzleId(), new Progress(presented, next.rating())));
    }

    @Transactional
    public void restart(String accountId, int categoryId, Phase phase) {
        jdbc.update("""
                DELETE FROM training_puzzle_variation_progress
                WHERE account_id = ? AND category_id = ? AND phase = ?
                """, accountId, categoryId, phase.key());
    }

    public record Category(int id, String displayName) {}

    public record Advance(long puzzleId, Progress progress) {}

    private record Cursor(int rating, long puzzleId, int presented) {}

    private record Found(int rating, long puzzleId) {}
}
