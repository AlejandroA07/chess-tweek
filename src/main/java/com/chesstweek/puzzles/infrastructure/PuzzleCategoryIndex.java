package com.chesstweek.puzzles.infrastructure;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import com.chesstweek.puzzles.api.PuzzleFeature;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;
import com.chesstweek.puzzles.api.VariationPuzzles;
import com.chesstweek.puzzles.application.LichessPuzzleRecords;
import com.chesstweek.puzzles.application.PuzzleImportBatch;
import com.chesstweek.puzzles.application.PuzzleLibraryChanged;

/**
 * Maps source Themes and opening tags to compact category IDs and maintains the Puzzle-ID-ordered
 * category membership of a Puzzle's current observation.
 */
@Component
class PuzzleCategoryIndex {

    static final int MAX_OPENING_CLASSIFICATIONS = 20_000;

    private final JdbcTemplate jdbc;
    private final JdbcOpeningsPuzzleStore openingsPuzzles;
    private final ApplicationEventPublisher events;
    private final Map<String, Integer> themes = new ConcurrentHashMap<>();
    private final Map<String, Integer> openings = new ConcurrentHashMap<>();
    private volatile boolean loaded;

    PuzzleCategoryIndex(
            JdbcTemplate jdbc, JdbcOpeningsPuzzleStore openingsPuzzles, ApplicationEventPublisher events) {
        this.jdbc = jdbc;
        this.openingsPuzzles = openingsPuzzles;
        this.events = events;
    }

    /** Clears cached IDs; call after a rolled-back transaction may have registered openings. */
    synchronized void reload() {
        themes.clear();
        openings.clear();
        jdbc.query("SELECT id, kind, classification_key FROM training_puzzle_category", row -> {
            String kind = row.getString(2);
            if (PuzzleImportBatch.Kind.THEME.databaseValue().equals(kind)) {
                themes.put(row.getString(3), row.getInt(1));
            } else {
                openings.putIfAbsent(row.getString(3), row.getInt(1));
            }
        });
        loaded = true;
    }

    Integer category(PuzzleImportBatch.Kind kind, String key) {
        return jdbc.query("""
                SELECT id FROM training_puzzle_category WHERE kind = ? AND classification_key = ?
                """, (row, number) -> row.getInt(1), kind.databaseValue(), key)
                .stream().findFirst().orElse(null);
    }

    /**
     * The category IDs of one current observation. Unknown Themes are ignored. The first opening
     * tag is the family and later tags are its variations; unseen openings are registered in the
     * caller's transaction until the bounded opening catalog is full.
     */
    List<Integer> categories(List<String> sourceThemes, List<String> sourceOpenings, boolean register) {
        ensureLoaded();
        Set<Integer> ids = new LinkedHashSet<>();
        for (String theme : sourceThemes) {
            Integer id = themes.get(theme);
            if (id != null) {
                ids.add(id);
            }
        }
        if (!sourceOpenings.isEmpty()) {
            String family = sourceOpenings.getFirst();
            Integer familyId = opening(family, null, PuzzleImportBatch.Kind.OPENING_FAMILY, register);
            if (familyId != null) {
                ids.add(familyId);
            }
            for (int index = 1; index < sourceOpenings.size(); index++) {
                Integer variation = opening(sourceOpenings.get(index), family,
                        PuzzleImportBatch.Kind.OPENING_VARIATION, register);
                if (variation != null) {
                    ids.add(variation);
                }
            }
        }
        return new ArrayList<>(ids);
    }

    /**
     * Recounts every category's Puzzles in one pass over the membership primary key, then rebuilds
     * the pattern index, the variation packages, and the Openings
     * Puzzles index, and announces the change so the pattern families, which need the chess rules
     * and live in another package, are rebuilt in the same transaction ({@link PuzzleLibraryChanged}).
     * Call once after an import changes membership, never on a request.
     */
    void refreshCounts() {
        FeatureRanges.puzzles(jdbc).ifPresentOrElse(this::countCategories, () -> jdbc.update("""
                UPDATE training_puzzle_category
                SET puzzle_count = (
                    SELECT COUNT(*) FROM training_puzzle_category_member m
                    WHERE m.category_id = training_puzzle_category.id)
                """));
        refreshPatternIndex();
        refreshVariationPackages();
        openingsPuzzles.rebuild();
        events.publishEvent(new PuzzleLibraryChanged());
    }

    /** Counts only the Puzzles the Puzzles pages use, when the library also holds other features' ranges. */
    private void countCategories(PuzzleLibraryFilter.Range ratings) {
        jdbc.update("UPDATE training_puzzle_category SET puzzle_count = 0");
        jdbc.update("""
                UPDATE training_puzzle_category SET puzzle_count = counted.puzzles
                FROM (SELECT m.category_id, COUNT(*) AS puzzles
                      FROM training_puzzle_category_member m
                      JOIN training_puzzle_current c ON c.puzzle_id = m.puzzle_id
                      WHERE c.rating >= ? AND c.rating < ?
                      GROUP BY m.category_id) AS counted
                WHERE counted.category_id = training_puzzle_category.id
                """, ratings.low(), ratings.high());
    }

    /**
     * Rebuilds the Opening and Middlegame packages of every opening family and variation: the
     * members in the feature's rating range (migration V24 holds the first definition, with
     * a fixed range and quality limits).
     */
    private void refreshVariationPackages() {
        PuzzleLibraryFilter filter = StoredLibraryFilter.current(jdbc);
        PuzzleLibraryFilter.Range ratings = FeatureRanges.current(jdbc, PuzzleFeature.VARIATION_PUZZLES);
        jdbc.update("DELETE FROM training_puzzle_variation_count");
        jdbc.update("DELETE FROM training_puzzle_variation_member");
        // Driven from the Puzzles in range, whose opening tags are split from the current observation;
        // see migration V24 for why.
        jdbc.update("""
                WITH RECURSIVE
                gated (puzzle_id, rating, tags) AS (
                    SELECT puzzle_id, rating, source_opening_tags FROM training_puzzle_current
                    WHERE rating >= ? AND rating < ?
                      AND rating_deviation <= ? AND popularity >= ? AND play_count >= ?
                      AND source_opening_tags <> ''
                ),
                phased (puzzle_id, rating, phase, tags) AS (
                    SELECT g.puzzle_id, g.rating, phase.classification_key, g.tags
                    FROM gated g
                    JOIN training_puzzle_category phase
                      ON phase.kind = 'theme' AND phase.classification_key IN ('opening', 'middlegame')
                    JOIN training_puzzle_category_member pm ON pm.category_id = phase.id AND pm.puzzle_id = g.puzzle_id
                ),
                split (puzzle_id, rating, phase, tag, rest) AS (
                    SELECT puzzle_id, rating, phase, '', tags || ' ' FROM phased
                    UNION ALL
                    SELECT puzzle_id, rating, phase, substr(rest, 1, instr(rest, ' ') - 1), substr(rest, instr(rest, ' ') + 1)
                    FROM split WHERE rest <> ''
                )
                INSERT OR IGNORE INTO training_puzzle_variation_member (category_id, phase, rating, puzzle_id)
                SELECT opening.id, s.phase, s.rating, s.puzzle_id
                FROM split s
                JOIN training_puzzle_category opening
                  ON opening.kind IN ('opening_family', 'opening_variation') AND opening.classification_key = s.tag
                WHERE s.tag <> ''
                """,
                ratings.low(), ratings.high(), filter.maxDeviation(), filter.minPopularity(), filter.minPlays());
        trimVariationPackages(VARIATION_CAP);
        jdbc.update("""
                INSERT INTO training_puzzle_variation_count (category_id, phase, puzzle_count)
                SELECT category_id, phase, COUNT(*)
                FROM training_puzzle_variation_member
                GROUP BY category_id, phase
                """);
    }

    /**
     * Keeps only the {@code cap} hardest members of every package (highest rating, then the higher
     * Puzzle ID, the order the packages are played in). Migration V25 holds the same statement.
     */
    void trimVariationPackages(int cap) {
        jdbc.update("""
                DELETE FROM training_puzzle_variation_member
                WHERE (category_id, phase, rating, puzzle_id) IN (
                    SELECT category_id, phase, rating, puzzle_id FROM (
                        SELECT category_id, phase, rating, puzzle_id,
                               ROW_NUMBER() OVER (
                                   PARTITION BY category_id, phase
                                   ORDER BY rating DESC, puzzle_id DESC) AS position
                        FROM training_puzzle_variation_member)
                    WHERE position > ?)
                """, cap);
    }

    /** The most Puzzles one variation package holds (owner decision, 2026-11-30). */
    static final int VARIATION_CAP = VariationPuzzles.MAX_PUZZLES;

    /**
     * Rebuilds the pattern index: the rating-ordered members of every pattern Theme that
     * pass the library's quality limits (a Puzzle kept for its history can fail them),
     * which the pattern families build their packages from (migration V17 holds the first definition,
     * with quality limits). Its table keeps the name of the removed pattern ladders that first used
     * it (migration V48).
     */
    private void refreshPatternIndex() {
        PuzzleLibraryFilter filter = StoredLibraryFilter.current(jdbc);
        List<Object> arguments = new ArrayList<>(PATTERN_GROUPS);
        arguments.addAll(List.of(filter.maxDeviation(), filter.minPopularity(), filter.minPlays()));
        jdbc.update("DELETE FROM training_puzzle_ladder_member");
        jdbc.update("""
                INSERT INTO training_puzzle_ladder_member (category_id, rating, puzzle_id)
                SELECT m.category_id, c.rating, m.puzzle_id
                FROM training_puzzle_category category
                JOIN training_puzzle_classification classification
                  ON classification.kind = category.kind
                 AND classification.classification_key = category.classification_key
                JOIN training_puzzle_category_member m ON m.category_id = category.id
                JOIN training_puzzle_current c ON c.puzzle_id = m.puzzle_id
                WHERE category.kind = 'theme'
                  AND classification.group_name IN (%s)
                  AND c.rating_deviation <= ?
                  AND c.popularity >= ?
                  AND c.play_count >= ?
                """.formatted(PATTERN_GROUP_PLACEHOLDERS), arguments.toArray());
    }

    /** The Theme catalog groups whose Themes are patterns (owner decision, 2026-11-26). */
    static final List<String> PATTERN_GROUPS = List.of("Mate themes", "Motifs", "Advanced");
    /** One {@code ?} per pattern group, for an {@code IN (...)} over {@link #PATTERN_GROUPS}. */
    static final String PATTERN_GROUP_PLACEHOLDERS =
            String.join(", ", java.util.Collections.nCopies(PATTERN_GROUPS.size(), "?"));

    void insertMembers(long puzzleId, List<Integer> categories) {
        if (categories.isEmpty()) {
            return;
        }
        jdbc.batchUpdate("""
                INSERT OR IGNORE INTO training_puzzle_category_member (category_id, puzzle_id)
                VALUES (?, ?)
                """, categories, categories.size(), (statement, category) -> {
                    statement.setInt(1, category);
                    statement.setLong(2, puzzleId);
                });
    }

    private Integer opening(
            String key, String parent, PuzzleImportBatch.Kind kind, boolean register) {
        Integer id = openings.get(key);
        if (id != null || !register || openings.size() >= MAX_OPENING_CLASSIFICATIONS) {
            return id;
        }
        jdbc.update("""
                INSERT OR IGNORE INTO training_puzzle_classification (
                    kind, classification_key, parent_key, display_name, group_name, drill_oriented
                ) VALUES (?, ?, ?, ?, 'Openings', 1)
                """, kind.databaseValue(), key, parent, LichessPuzzleRecords.displayName(key));
        jdbc.update("""
                INSERT OR IGNORE INTO training_puzzle_category (kind, classification_key)
                VALUES (?, ?)
                """, kind.databaseValue(), key);
        Integer created = jdbc.query("""
                SELECT id FROM training_puzzle_category
                WHERE classification_key = ? AND kind LIKE 'opening_%'
                ORDER BY id LIMIT 1
                """, (row, number) -> row.getInt(1), key).stream().findFirst().orElse(null);
        if (created != null) {
            openings.put(key, created);
        }
        return created;
    }

    private void ensureLoaded() {
        if (!loaded) {
            reload();
        }
    }
}
