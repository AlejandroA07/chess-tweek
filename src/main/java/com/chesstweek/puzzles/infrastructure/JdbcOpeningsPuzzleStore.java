package com.chesstweek.puzzles.infrastructure;

import java.time.Clock;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import com.chesstweek.openings.api.Repertoires.Color;
import com.chesstweek.puzzles.api.PuzzleFeature;
import com.chesstweek.puzzles.api.OpeningsPuzzles;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;
import com.chesstweek.puzzles.api.VariationPuzzles.Phase;
import com.chesstweek.puzzles.application.OpeningsPuzzleStore;

/**
 * The Openings Puzzles index (migrations V39 and V69) and each account's attempts started from its
 * packages. The index is derived data: {@link #rebuild} runs after every Puzzle import and at
 * startup when the stored index state differs from {@link OpeningsPuzzles}' rules; requests only
 * read it. Progress is read from the linked attempts, so no read writes.
 */
@Repository
public class JdbcOpeningsPuzzleStore implements OpeningsPuzzleStore {

    /**
     * Each package Puzzle's earliest completed linked attempt for one account, with its result.
     * Only the account's own attempts count, and only Puzzles still in their package.
     */
    private static final String FIRST_RESULTS = """
            SELECT variation_key, phase, puzzle_id, result, white FROM (
                SELECT l.variation_key, l.phase, l.puzzle_id, m.white,
                       CASE WHEN a.revealed = 1 THEN 'failed'
                            WHEN a.wrong_moves = 0 AND a.hint_used = 0 THEN 'clean'
                            ELSE 'helped' END AS result,
                       ROW_NUMBER() OVER (
                           PARTITION BY l.variation_key, l.phase, l.puzzle_id
                           ORDER BY COALESCE(a.finished_at_ms, a.started_at_ms + a.elapsed_ms), a.id) AS position
                FROM training_openings_puzzle_attempt l
                JOIN training_puzzle_attempt a
                  ON a.id = l.attempt_id AND a.account_id = l.account_id AND a.puzzle_id = l.puzzle_id
                JOIN training_puzzle_current c ON c.puzzle_id = l.puzzle_id
                JOIN training_openings_puzzle_member m
                  ON m.variation_key = l.variation_key AND m.white IN (0, 1) AND m.phase = l.phase
                 AND m.rating = c.rating AND m.puzzle_id = l.puzzle_id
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

    @Override
    public PuzzleLibraryFilter.Range ratings() {
        return FeatureRanges.current(jdbc, PuzzleFeature.OPENINGS_PUZZLES);
    }

    @Transactional(readOnly = true)
    @Override
    public boolean current() {
        PuzzleLibraryFilter.Range ratings = ratings();
        return !jdbc.query("""
                SELECT 1 FROM training_openings_puzzle_index_state
                WHERE singleton = 1 AND rules_version = ? AND low_rating = ? AND high_rating = ?
                """, (row, number) -> 1,
                OpeningsPuzzles.INDEX_RULES_VERSION, ratings.low(), ratings.high()).isEmpty();
    }

    @Transactional(readOnly = true)
    @Override
    public boolean libraryLargerThan(int puzzles) {
        return !jdbc.query("SELECT 1 FROM training_puzzle_current LIMIT 1 OFFSET ?", (row, number) -> 1, puzzles)
                .isEmpty();
    }

    @Transactional
    @Override
    public void rebuild() {
        PuzzleLibraryFilter filter = StoredLibraryFilter.current(jdbc);
        PuzzleLibraryFilter.Range ratings = ratings();
        jdbc.update("DELETE FROM training_openings_puzzle_count");
        jdbc.update("DELETE FROM training_openings_puzzle_member");
        // The Puzzle's position_fen is the position after the setup move, so its side to move is the
        // solver's. This scans the library's opening Puzzles once, which takes a few seconds and runs
        // only at import or startup.
        jdbc.update("""
                WITH RECURSIVE
                phased (puzzle_id, rating, white, phase, tags) AS (
                    SELECT c.puzzle_id, c.rating,
                           substr(p.position_fen, instr(p.position_fen, ' ') + 1, 1) = 'w',
                           phase.classification_key, c.source_opening_tags
                    FROM training_puzzle_current c
                    JOIN training_puzzle p ON p.id = c.puzzle_id
                    JOIN training_puzzle_category phase
                      ON phase.kind = 'theme' AND phase.classification_key IN ('opening', 'middlegame')
                    JOIN training_puzzle_category_member pm ON pm.category_id = phase.id AND pm.puzzle_id = c.puzzle_id
                    WHERE c.rating >= ? AND c.rating < ?
                      AND c.rating_deviation <= ? AND c.popularity >= ? AND c.play_count >= ?
                      AND c.source_opening_tags <> ''
                ),
                split (puzzle_id, rating, white, phase, tag, rest) AS (
                    SELECT puzzle_id, rating, white, phase, '', tags || ' ' FROM phased
                    UNION ALL
                    SELECT puzzle_id, rating, white, phase, substr(rest, 1, instr(rest, ' ') - 1),
                           substr(rest, instr(rest, ' ') + 1)
                    FROM split WHERE rest <> ''
                )
                INSERT OR IGNORE INTO training_openings_puzzle_member (variation_key, white, phase, rating, puzzle_id)
                SELECT tag, white, phase, rating, puzzle_id FROM split WHERE length(tag) BETWEEN 1 AND 120
                """, ratings.low(), ratings.high(), filter.maxDeviation(), filter.minPopularity(), filter.minPlays());
        jdbc.update("""
                INSERT INTO training_openings_puzzle_count (variation_key, white, phase, puzzle_count)
                SELECT variation_key, white, phase, COUNT(*) FROM training_openings_puzzle_member
                GROUP BY variation_key, white, phase
                """);
        jdbc.update("""
                INSERT INTO training_openings_puzzle_index_state
                    (singleton, rules_version, low_rating, high_rating, built_at_ms)
                VALUES (1, ?, ?, ?, ?)
                ON CONFLICT (singleton) DO UPDATE SET
                    rules_version = excluded.rules_version, low_rating = excluded.low_rating,
                    high_rating = excluded.high_rating, built_at_ms = excluded.built_at_ms
                """, OpeningsPuzzles.INDEX_RULES_VERSION, ratings.low(), ratings.high(), clock.millis());
    }

    @Transactional(readOnly = true)
    @Override
    public Map<Line, Map<Phase, Integer>> sizes(Set<Line> lines) {
        Map<Line, Map<Phase, Integer>> sizes = new HashMap<>();
        for (Line line : lines) {
            jdbc.query("""
                    SELECT phase, puzzle_count FROM training_openings_puzzle_count WHERE variation_key = ? AND white = ?
                    """, row -> {
                        sizes.computeIfAbsent(line, ignored -> new EnumMap<>(Phase.class))
                                .put(Phase.fromKey(row.getString(1)).orElseThrow(), row.getInt(2));
                    }, line.key(), white(line));
        }
        return sizes;
    }

    @Transactional(readOnly = true)
    @Override
    public List<FirstResult> firstResults(String accountId) {
        return jdbc.query(FIRST_RESULTS, (row, number) -> new FirstResult(
                new Line(row.getString(1), row.getBoolean(5) ? Color.WHITE : Color.BLACK),
                Phase.fromKey(row.getString(2)).orElseThrow(), row.getLong(3), row.getString(4)),
                accountId);
    }

    @Transactional(readOnly = true)
    @Override
    public Map<Line, Map<Phase, Done>> done(String accountId) {
        Map<Line, Map<Phase, Done>> done = new HashMap<>();
        for (FirstResult result : firstResults(accountId)) {
            done.computeIfAbsent(result.line(), ignored -> new EnumMap<>(Phase.class))
                    .merge(result.phase(), new Done(1, result.clean() ? 1 : 0),
                            (known, added) -> new Done(known.done() + added.done(), known.solvedClean() + added.solvedClean()));
        }
        return done;
    }

    @Transactional(readOnly = true)
    @Override
    public Optional<Member> firstUndone(String accountId, Line line, Phase phase, Member after) {
        int rating = after == null ? Integer.MIN_VALUE : after.rating();
        long puzzleId = after == null ? Long.MIN_VALUE : after.puzzleId();
        return jdbc.query("""
                SELECT m.rating, m.puzzle_id FROM training_openings_puzzle_member m
                WHERE m.variation_key = ? AND m.white = ? AND m.phase = ?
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
                line.key(), white(line), phase.key(), rating, rating, puzzleId, accountId).stream().findFirst();
    }

    @Transactional(readOnly = true)
    @Override
    public int position(Line line, Phase phase, Member member) {
        Integer before = jdbc.queryForObject("""
                SELECT COUNT(*) FROM training_openings_puzzle_member
                WHERE variation_key = ? AND white = ? AND phase = ?
                  AND (rating < ? OR (rating = ? AND puzzle_id < ?))
                """, Integer.class, line.key(), white(line), phase.key(), member.rating(), member.rating(), member.puzzleId());
        return (before == null ? 0 : before) + 1;
    }

    @Transactional
    @Override
    public void started(String accountId, String key, Phase phase, long puzzleId, long attemptId) {
        jdbc.update("""
                INSERT OR IGNORE INTO training_openings_puzzle_attempt
                    (attempt_id, account_id, variation_key, phase, puzzle_id)
                VALUES (?, ?, ?, ?, ?)
                """, attemptId, accountId, key, phase.key(), puzzleId);
    }

    @Transactional
    @Override
    public void restart(String accountId, Line line, Phase phase) {
        jdbc.update("""
                DELETE FROM training_openings_puzzle_attempt
                WHERE account_id = ? AND variation_key = ? AND phase = ? AND EXISTS (
                    SELECT 1 FROM training_puzzle p
                    WHERE p.id = training_openings_puzzle_attempt.puzzle_id
                      AND substr(p.position_fen, instr(p.position_fen, ' ') + 1, 1) = ?)
                """, accountId, line.key(), phase.key(), line.side() == Color.WHITE ? "w" : "b");
    }

    private static int white(Line line) {
        return line.side() == Color.WHITE ? 1 : 0;
    }
}
