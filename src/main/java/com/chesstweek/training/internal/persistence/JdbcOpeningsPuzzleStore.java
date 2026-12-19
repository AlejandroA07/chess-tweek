package com.chesstweek.training.internal.persistence;

import java.time.Clock;
import java.util.ArrayList;
import java.util.Collections;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import com.chesstweek.training.OpeningsPuzzles;
import com.chesstweek.training.VariationPuzzles.Phase;

/**
 * The Openings Puzzles index (migration V39) and each account's attempts started from its
 * packages. The index is derived data: {@link #rebuild} runs after every Puzzle import and at
 * startup when the stored index state differs from {@link OpeningsPuzzles}' rules; requests only
 * read it. Progress is read from the linked attempts, so no read writes.
 */
@Repository
public class JdbcOpeningsPuzzleStore {

    private static final String LONDON_PLACEHOLDERS =
            String.join(", ", Collections.nCopies(OpeningsPuzzles.LONDON_TAGS.size(), "?"));
    private static final String CARO_KANN_PREFIX = OpeningsPuzzles.CARO_KANN_FAMILY + "_";

    /**
     * Each package Puzzle's earliest completed linked attempt for one account, with its result.
     * Only the account's own attempts count, and only Puzzles still in their package.
     */
    private static final String FIRST_RESULTS = """
            SELECT variation_key, phase, puzzle_id, result FROM (
                SELECT l.variation_key, l.phase, l.puzzle_id,
                       CASE WHEN a.revealed = 1 THEN 'failed'
                            WHEN a.wrong_moves = 0 AND a.hint_used = 0 THEN 'clean'
                            ELSE 'helped' END AS result,
                       ROW_NUMBER() OVER (
                           PARTITION BY l.variation_key, l.phase, l.puzzle_id
                           ORDER BY COALESCE(a.finished_at_ms, a.started_at_ms + a.elapsed_ms), a.id) AS position
                FROM training_openings_puzzle_attempt l
                JOIN training_puzzle_attempt a
                  ON a.id = l.attempt_id AND a.account_id = l.account_id AND a.puzzle_id = l.puzzle_id
                JOIN training_openings_puzzle_member m
                  ON m.variation_key = l.variation_key AND m.phase = l.phase AND m.puzzle_id = l.puzzle_id
                WHERE l.account_id = ? AND a.status = 'completed')
            WHERE position = 1
            """;

    private final JdbcTemplate jdbc;
    private final Clock clock;

    @Autowired
    public JdbcOpeningsPuzzleStore(JdbcTemplate jdbc) {
        this(jdbc, Clock.systemUTC());
    }

    JdbcOpeningsPuzzleStore(JdbcTemplate jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /** Whether the stored index was built with the current rules, rating range, and catalogue. */
    @Transactional(readOnly = true)
    public boolean current() {
        return !jdbc.query("""
                SELECT 1 FROM training_openings_puzzle_index_state
                WHERE singleton = 1 AND rules_version = ? AND low_rating = ? AND high_rating = ? AND catalogue = ?
                """, (row, number) -> 1,
                OpeningsPuzzles.INDEX_RULES_VERSION, OpeningsPuzzles.LOW_RATING, OpeningsPuzzles.HIGH_RATING,
                OpeningsPuzzles.CATALOGUE).isEmpty();
    }

    /** Whether the library holds more than the given number of current Puzzles; reads at most that many plus one. */
    @Transactional(readOnly = true)
    public boolean libraryLargerThan(int puzzles) {
        return !jdbc.query("SELECT 1 FROM training_puzzle_current LIMIT 1 OFFSET ?", (row, number) -> 1, puzzles)
                .isEmpty();
    }

    /**
     * Rebuilds every package: the London System tags with White to move and the Caro-Kann
     * variation tags with Black to move (the rule of {@link OpeningsPuzzles#openingOf}), rated in
     * range, passing the guided-course quality gates, and carrying the Opening or Middlegame Theme.
     * Each tag is its own variation, however few Puzzles it has, and no package is capped.
     */
    @Transactional
    public void rebuild() {
        jdbc.update("DELETE FROM training_openings_puzzle_count");
        jdbc.update("DELETE FROM training_openings_puzzle_member");
        List<Object> arguments = new ArrayList<>(List.of(
                OpeningsPuzzles.LOW_RATING, OpeningsPuzzles.HIGH_RATING,
                PuzzleCategoryIndex.LADDER_MAX_RATING_DEVIATION, PuzzleCategoryIndex.LADDER_MIN_POPULARITY,
                PuzzleCategoryIndex.LADDER_MIN_PLAYS, "%London%", "%" + OpeningsPuzzles.CARO_KANN_FAMILY + "%"));
        arguments.addAll(OpeningsPuzzles.LONDON_TAGS);
        arguments.add(CARO_KANN_PREFIX.length());
        arguments.add(CARO_KANN_PREFIX.length());
        arguments.add(CARO_KANN_PREFIX);
        // Driven from the gated Puzzles of the two openings (the LIKE filters only narrow the scan,
        // wherever the tag sits; the exact tag comparison below decides). The Puzzle's position_fen
        // is the position after the setup move, so its side to move is the owner's side. This scans
        // the whole library once, which takes a few seconds and runs only at import or startup.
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
                      ON phase.kind = 'theme' AND phase.classification_key IN ('opening', 'middlegame')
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
        jdbc.update("""
                INSERT INTO training_openings_puzzle_count (variation_key, phase, puzzle_count)
                SELECT variation_key, phase, COUNT(*) FROM training_openings_puzzle_member
                GROUP BY variation_key, phase
                """);
        jdbc.update("""
                INSERT INTO training_openings_puzzle_index_state
                    (singleton, rules_version, low_rating, high_rating, catalogue, built_at_ms)
                VALUES (1, ?, ?, ?, ?, ?)
                ON CONFLICT (singleton) DO UPDATE SET
                    rules_version = excluded.rules_version, low_rating = excluded.low_rating,
                    high_rating = excluded.high_rating, catalogue = excluded.catalogue,
                    built_at_ms = excluded.built_at_ms
                """, OpeningsPuzzles.INDEX_RULES_VERSION, OpeningsPuzzles.LOW_RATING, OpeningsPuzzles.HIGH_RATING,
                OpeningsPuzzles.CATALOGUE, clock.millis());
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

    /** The result of every done Puzzle of the account, over Puzzles still in their package. */
    @Transactional(readOnly = true)
    public List<FirstResult> firstResults(String accountId) {
        return jdbc.query(FIRST_RESULTS, (row, number) -> new FirstResult(
                row.getString(1), Phase.fromKey(row.getString(2)).orElseThrow(), row.getLong(3), row.getString(4)),
                accountId);
    }

    /** Done and solved-clean counts per variation and package. */
    @Transactional(readOnly = true)
    public Map<String, Map<Phase, Done>> done(String accountId) {
        Map<String, Map<Phase, Done>> done = new HashMap<>();
        for (FirstResult result : firstResults(accountId)) {
            done.computeIfAbsent(result.variationKey(), ignored -> new EnumMap<>(Phase.class))
                    .merge(result.phase(), new Done(1, result.clean() ? 1 : 0),
                            (known, added) -> new Done(known.done() + added.done(), known.solvedClean() + added.solvedClean()));
        }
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
                      SELECT 1 FROM training_openings_puzzle_attempt l
                      JOIN training_puzzle_attempt a
                        ON a.id = l.attempt_id AND a.account_id = l.account_id AND a.puzzle_id = l.puzzle_id
                      WHERE l.account_id = ? AND l.variation_key = m.variation_key AND l.phase = m.phase
                        AND l.puzzle_id = m.puzzle_id AND a.status = 'completed')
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

    /** Links an attempt the account just started to the package it was started from. */
    @Transactional
    public void started(String accountId, String key, Phase phase, long puzzleId, long attemptId) {
        jdbc.update("""
                INSERT OR IGNORE INTO training_openings_puzzle_attempt
                    (attempt_id, account_id, variation_key, phase, puzzle_id)
                VALUES (?, ?, ?, ?, ?)
                """, attemptId, accountId, key, phase.key(), puzzleId);
    }

    @Transactional
    public void restart(String accountId, String key, Phase phase) {
        jdbc.update("""
                DELETE FROM training_openings_puzzle_attempt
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

    /** {@code result} is clean, helped, or failed. */
    public record FirstResult(String variationKey, Phase phase, long puzzleId, String result) {

        public boolean clean() {
            return "clean".equals(result);
        }
    }
}
