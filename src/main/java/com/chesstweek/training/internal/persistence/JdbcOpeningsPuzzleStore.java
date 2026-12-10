package com.chesstweek.training.internal.persistence;

import java.util.ArrayList;
import java.util.Collections;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import com.chesstweek.training.OpeningsPuzzles;
import com.chesstweek.training.OpeningsPuzzles.Phase;

/**
 * The Openings Puzzles index (migration V39) and each account's progress through its packages.
 * The index is derived data: {@link #rebuild} runs after every Puzzle import and at startup when
 * the stored index state differs from {@link OpeningsPuzzles}' rules; requests only read it.
 */
@Repository
public class JdbcOpeningsPuzzleStore {

    private static final String LONDON_PLACEHOLDERS =
            String.join(", ", Collections.nCopies(OpeningsPuzzles.LONDON_TAGS.size(), "?"));
    private static final String CARO_KANN_PREFIX = OpeningsPuzzles.CARO_KANN_FAMILY + "_";

    private final JdbcTemplate jdbc;

    public JdbcOpeningsPuzzleStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Whether the stored index was built with the current rules, rating range, and threshold. */
    @Transactional(readOnly = true)
    public boolean current() {
        return !jdbc.query("""
                SELECT 1 FROM training_openings_puzzle_index_state
                WHERE singleton = 1 AND rules_version = ? AND low_rating = ? AND high_rating = ?
                  AND min_own_card = ?
                """, (row, number) -> 1,
                OpeningsPuzzles.INDEX_RULES_VERSION, OpeningsPuzzles.LOW_RATING, OpeningsPuzzles.HIGH_RATING,
                OpeningsPuzzles.MIN_OWN_CARD).isEmpty();
    }

    /**
     * Rebuilds every package: the London System tags with White to move and the Caro-Kann
     * variation tags with Black to move, rated in range, passing the guided-course quality gates,
     * and carrying a phase Theme. Caro-Kann variations below the own-card threshold, and the
     * family's {@code Other_variations}, are joined into the "Other Caro-Kann lines" card.
     */
    @Transactional
    public void rebuild(long nowMillis) {
        rebuild(nowMillis, OpeningsPuzzles.MIN_OWN_CARD);
    }

    /** {@link #rebuild(long)} with another own-card threshold, so a test can use a small library. */
    @Transactional
    void rebuild(long nowMillis, int minOwnCard) {
        jdbc.update("DELETE FROM training_openings_puzzle_count");
        jdbc.update("DELETE FROM training_openings_puzzle_member");
        List<Object> arguments = new ArrayList<>(List.of(
                OpeningsPuzzles.LOW_RATING, OpeningsPuzzles.HIGH_RATING,
                PuzzleCategoryIndex.LADDER_MAX_RATING_DEVIATION, PuzzleCategoryIndex.LADDER_MIN_POPULARITY,
                PuzzleCategoryIndex.LADDER_MIN_PLAYS, "%London%", OpeningsPuzzles.CARO_KANN_FAMILY + "%"));
        arguments.addAll(OpeningsPuzzles.LONDON_TAGS);
        arguments.add(CARO_KANN_PREFIX.length());
        arguments.add(CARO_KANN_PREFIX.length());
        arguments.add(CARO_KANN_PREFIX);
        // Driven from the gated Puzzles of the two openings (the LIKE filters only narrow the scan;
        // the exact tag comparison below decides). The Puzzle's position_fen is the position after
        // the setup move, so its side to move is the owner's side.
        jdbc.update("""
                WITH RECURSIVE
                gated (puzzle_id, rating, white, tags) AS (
                    SELECT c.puzzle_id, c.rating,
                           substr(p.position_fen, instr(p.position_fen, ' ') + 1, 1) = 'w',
                           c.source_opening_tags
                    FROM training_puzzle_current c
                    JOIN training_puzzle p ON p.id = c.puzzle_id
                    WHERE c.rating >= ? AND c.rating < ?
                      AND c.rating_deviation <= ? AND c.popularity >= ? AND c.play_count >= ?
                      AND (c.source_opening_tags LIKE ? OR c.source_opening_tags LIKE ?)
                ),
                phased (puzzle_id, rating, white, phase, tags) AS (
                    SELECT g.puzzle_id, g.rating, g.white, phase.classification_key, g.tags
                    FROM gated g
                    JOIN training_puzzle_category phase
                      ON phase.kind = 'theme' AND phase.classification_key IN ('opening', 'middlegame', 'endgame')
                    JOIN training_puzzle_category_member pm ON pm.category_id = phase.id AND pm.puzzle_id = g.puzzle_id
                ),
                split (puzzle_id, rating, white, phase, tag, rest) AS (
                    SELECT puzzle_id, rating, white, phase, '', tags || ' ' FROM phased
                    UNION ALL
                    SELECT puzzle_id, rating, white, phase, substr(rest, 1, instr(rest, ' ') - 1),
                           substr(rest, instr(rest, ' ') + 1)
                    FROM split WHERE rest <> ''
                )
                INSERT OR IGNORE INTO training_openings_puzzle_member (variation_key, phase, rating, puzzle_id)
                SELECT tag, phase, rating, puzzle_id FROM split
                WHERE (white = 1 AND tag IN (%s))
                   OR (white = 0 AND length(tag) > ? AND substr(tag, 1, ?) = ?)
                """.formatted(LONDON_PLACEHOLDERS), arguments.toArray());
        List<String> joined = jdbc.query("""
                SELECT variation_key FROM training_openings_puzzle_member
                WHERE substr(variation_key, 1, ?) = ?
                GROUP BY variation_key
                HAVING COUNT(*) < ? OR variation_key = ?
                """, (row, number) -> row.getString(1),
                CARO_KANN_PREFIX.length(), CARO_KANN_PREFIX, minOwnCard, OpeningsPuzzles.CARO_KANN_OTHER_VARIATIONS);
        for (String key : joined) {
            jdbc.update("""
                    INSERT OR IGNORE INTO training_openings_puzzle_member (variation_key, phase, rating, puzzle_id)
                    SELECT ?, phase, rating, puzzle_id FROM training_openings_puzzle_member WHERE variation_key = ?
                    """, OpeningsPuzzles.CARO_KANN_OTHER, key);
            jdbc.update("DELETE FROM training_openings_puzzle_member WHERE variation_key = ?", key);
        }
        jdbc.update("""
                INSERT INTO training_openings_puzzle_count (variation_key, phase, puzzle_count)
                SELECT variation_key, phase, COUNT(*) FROM training_openings_puzzle_member
                GROUP BY variation_key, phase
                """);
        jdbc.update("""
                INSERT INTO training_openings_puzzle_index_state
                    (singleton, rules_version, low_rating, high_rating, min_own_card, built_at_ms)
                VALUES (1, ?, ?, ?, ?, ?)
                ON CONFLICT (singleton) DO UPDATE SET
                    rules_version = excluded.rules_version, low_rating = excluded.low_rating,
                    high_rating = excluded.high_rating, min_own_card = excluded.min_own_card,
                    built_at_ms = excluded.built_at_ms
                """, OpeningsPuzzles.INDEX_RULES_VERSION, OpeningsPuzzles.LOW_RATING, OpeningsPuzzles.HIGH_RATING,
                minOwnCard, nowMillis);
    }

    /** Every variation key in the index with its package sizes; a package not listed is empty. */
    @Transactional(readOnly = true)
    public Map<String, Map<Phase, Integer>> sizes() {
        Map<String, Map<Phase, Integer>> sizes = new HashMap<>();
        jdbc.query("SELECT variation_key, phase, puzzle_count FROM training_openings_puzzle_count", row -> {
            Phase phase = Phase.fromKey(row.getString(2)).orElse(null);
            if (phase != null) {
                sizes.computeIfAbsent(row.getString(1), ignored -> new EnumMap<>(Phase.class))
                        .put(phase, row.getInt(3));
            }
        });
        return sizes;
    }

    /**
     * Keeps the result of every finished first attempt of the account that is not yet kept, so the
     * percentages count Puzzles finished in the shared player since the last read.
     */
    @Transactional
    public void settle(String accountId) {
        jdbc.update("""
                UPDATE training_openings_puzzle_progress
                SET first_result = (
                        SELECT CASE
                            WHEN a.revealed = 1 THEN 'failed'
                            WHEN a.wrong_moves = 0 AND a.hint_used = 0 THEN 'clean'
                            ELSE 'helped' END
                        FROM training_puzzle_attempt a WHERE a.id = attempt_id),
                    finished_at_ms = (
                        SELECT COALESCE(a.finished_at_ms, a.started_at_ms + a.elapsed_ms)
                        FROM training_puzzle_attempt a WHERE a.id = attempt_id)
                WHERE account_id = ? AND first_result IS NULL
                  AND EXISTS (
                      SELECT 1 FROM training_puzzle_attempt a
                      WHERE a.id = attempt_id AND a.account_id = ? AND a.status = 'completed'
                        AND a.puzzle_id = training_openings_puzzle_progress.puzzle_id)
                """, accountId, accountId);
    }

    /** Done and solved-clean counts per variation and package, over Puzzles still in the package. */
    @Transactional(readOnly = true)
    public Map<String, Map<Phase, Done>> done(String accountId) {
        Map<String, Map<Phase, Done>> done = new HashMap<>();
        jdbc.query("""
                SELECT p.variation_key, p.phase, COUNT(*), SUM(p.first_result = 'clean')
                FROM training_openings_puzzle_progress p
                JOIN training_openings_puzzle_member m
                  ON m.variation_key = p.variation_key AND m.phase = p.phase AND m.puzzle_id = p.puzzle_id
                WHERE p.account_id = ? AND p.first_result IS NOT NULL
                GROUP BY p.variation_key, p.phase
                """, row -> {
                    Phase phase = Phase.fromKey(row.getString(2)).orElse(null);
                    if (phase != null) {
                        done.computeIfAbsent(row.getString(1), ignored -> new EnumMap<>(Phase.class))
                                .put(phase, new Done(row.getInt(3), row.getInt(4)));
                    }
                }, accountId);
        return done;
    }

    /**
     * The package's first Puzzle after {@code after} (rating, then Puzzle ID; null for the start)
     * that the account has not done and that is still in the library.
     */
    @Transactional(readOnly = true)
    public Optional<Member> firstUndone(String accountId, String key, Phase phase, Member after) {
        int rating = after == null ? Integer.MIN_VALUE : after.rating();
        long puzzleId = after == null ? Long.MIN_VALUE : after.puzzleId();
        return jdbc.query("""
                SELECT m.rating, m.puzzle_id FROM training_openings_puzzle_member m
                WHERE m.variation_key = ? AND m.phase = ?
                  AND (m.rating > ? OR (m.rating = ? AND m.puzzle_id > ?))
                  AND EXISTS (SELECT 1 FROM training_puzzle_current c WHERE c.puzzle_id = m.puzzle_id)
                  AND NOT EXISTS (
                      SELECT 1 FROM training_openings_puzzle_progress p
                      WHERE p.account_id = ? AND p.variation_key = m.variation_key AND p.phase = m.phase
                        AND p.puzzle_id = m.puzzle_id AND p.first_result IS NOT NULL)
                ORDER BY m.rating, m.puzzle_id LIMIT 1
                """, (row, number) -> new Member(row.getInt(1), row.getLong(2)),
                key, phase.key(), rating, rating, puzzleId, accountId).stream().findFirst();
    }

    /** The Puzzle's place in its package, from 1. */
    @Transactional(readOnly = true)
    public int position(String key, Phase phase, Member member) {
        Integer before = jdbc.queryForObject("""
                SELECT COUNT(*) FROM training_openings_puzzle_member
                WHERE variation_key = ? AND phase = ?
                  AND (rating < ? OR (rating = ? AND puzzle_id < ?))
                """, Integer.class, key, phase.key(), member.rating(), member.rating(), member.puzzleId());
        return (before == null ? 0 : before) + 1;
    }

    /** Records the package's latest attempt on a Puzzle that is not done yet. */
    @Transactional
    public void started(String accountId, String key, Phase phase, long puzzleId, long attemptId, long nowMillis) {
        jdbc.update("""
                INSERT INTO training_openings_puzzle_progress
                    (account_id, variation_key, phase, puzzle_id, attempt_id, started_at_ms)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT (account_id, variation_key, phase, puzzle_id) DO UPDATE SET
                    attempt_id = excluded.attempt_id, started_at_ms = excluded.started_at_ms
                WHERE first_result IS NULL
                """, accountId, key, phase.key(), puzzleId, attemptId, nowMillis);
    }

    @Transactional
    public void restart(String accountId, String key, Phase phase) {
        jdbc.update("""
                DELETE FROM training_openings_puzzle_progress
                WHERE account_id = ? AND variation_key = ? AND phase = ?
                """, accountId, key, phase.key());
    }

    /** The display name the library gives an opening tag, if it knows the tag. */
    @Transactional(readOnly = true)
    public Optional<String> libraryName(String key) {
        return jdbc.query("""
                SELECT display_name FROM training_puzzle_classification
                WHERE kind IN ('opening_family', 'opening_variation') AND classification_key = ?
                ORDER BY kind LIMIT 1
                """, (row, number) -> row.getString(1), key).stream().findFirst();
    }

    public record Done(int done, int solvedClean) {}

    public record Member(int rating, long puzzleId) {}
}
