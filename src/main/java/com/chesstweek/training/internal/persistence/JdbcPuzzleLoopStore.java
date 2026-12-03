package com.chesstweek.training.internal.persistence;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import com.chesstweek.training.PuzzleLoop;
import com.chesstweek.training.PuzzleLoopPositions;
import com.chesstweek.training.ThinkingPractice;

/**
 * Puzzle Loop storage: game positions, exercises, and committed decisions. Every read and write
 * of an exercise is scoped by its account.
 */
@Repository
public class JdbcPuzzleLoopStore {

    /** How many of the account's latest exercises a newly drawn library Puzzle must not repeat. */
    static final int LIBRARY_RECENT_EXERCISES = 100;

    private static final String INSERT_POSITION = """
            INSERT OR IGNORE INTO training_loop_game_position (
                account_id, game_source, game_id, source_ply, analysis_version_id, kind, label,
                phase, opening_name, previous_fen, previous_move_uci, position_fen,
                accepted_uci, reference_uci, game_played_at_ms, created_at_ms
            ) VALUES (
                :accountId, :gameSource, :gameId, :sourcePly, :analysisVersionId, :kind, :label,
                :phase, :openingName, :previousFen, :previousMove, :positionFen,
                :accepted, :reference, :playedAt, :timestamp
            )
            """;
    /** An Own Puzzle position counts only while its Own Puzzle, if there is one, is not discarded. */
    private static final String NOT_DISCARDED = """
            NOT EXISTS (
                SELECT 1 FROM training_own_puzzle o
                JOIN training_own_puzzle_discard d
                  ON d.account_id = o.account_id AND d.puzzle_id = o.id
                WHERE o.account_id = p.account_id
                  AND o.game_source = p.game_source
                  AND o.game_id = p.game_id
                  AND o.source_ply = p.source_ply
            )
            """;
    private static final String COUNT_POSITIONS = """
            SELECT COUNT(*) FROM training_loop_game_position p
            WHERE p.account_id = :accountId AND p.kind = :kind
              AND (p.kind = 'ordinary' OR\s""" + NOT_DISCARDED + ")";
    /** A position never served first, otherwise the least recently served; ties at random. */
    private static final String PICK_POSITION = """
            SELECT p.id FROM training_loop_game_position p
            WHERE p.account_id = :accountId AND p.kind = :kind
              AND (p.kind = 'ordinary' OR\s""" + NOT_DISCARDED + """
            )
            ORDER BY (
                SELECT MAX(e.id) FROM training_loop_exercise e
                WHERE e.account_id = :accountId AND e.source = :source AND e.item_id = p.id
            ) ASC NULLS FIRST, random()
            LIMIT 1
            """;
    private static final String POSITION = """
            SELECT id, game_source, game_id, source_ply, kind, label, phase, opening_name,
                   previous_fen, previous_move_uci, position_fen, accepted_uci, reference_uci
            FROM training_loop_game_position
            WHERE id = :id AND account_id = :accountId
            """;
    private static final String LIBRARY_RECENT = """
            SELECT EXISTS (
                SELECT 1 FROM (
                    SELECT source, item_id FROM training_loop_exercise
                    WHERE account_id = :accountId
                    ORDER BY id DESC
                    LIMIT :recent
                )
                WHERE source = 'library' AND item_id = :itemId
            )
            """;
    private static final String HAS_COMMITTED_DECISION = """
            SELECT EXISTS (
                SELECT 1 FROM training_loop_exercise e
                JOIN training_loop_decision d ON d.exercise_id = e.id
                WHERE e.account_id = :accountId AND e.source = :source AND e.item_id = :itemId
            )
            """;
    private static final String ABANDON_OPEN = """
            UPDATE training_loop_exercise SET state = 'abandoned'
            WHERE account_id = :accountId AND state = 'open'
            """;
    private static final String INSERT_EXERCISE = """
            INSERT INTO training_loop_exercise (
                account_id, source, item_id, min_rating, max_rating, exercise_kind, try_again,
                state, next_decision, started_at_ms
            ) VALUES (
                :accountId, :source, :itemId, :minRating, :maxRating, :kind, :tryAgain,
                'open', 0, :timestamp
            )
            """;
    private static final String EXERCISE_COLUMNS = """
            SELECT id, source, item_id, min_rating, max_rating, exercise_kind, try_again, state,
                   next_decision
            FROM training_loop_exercise
            """;
    private static final String ADVANCE = """
            UPDATE training_loop_exercise
            SET next_decision = next_decision + 1,
                state = CASE WHEN :last = 1 THEN 'finished' ELSE state END,
                finished_at_ms = CASE WHEN :last = 1 THEN MAX(:timestamp, started_at_ms) ELSE NULL END
            WHERE id = :exerciseId AND account_id = :accountId
              AND state = 'open' AND next_decision = :decisionIndex
            """;
    private static final String INSERT_DECISION = """
            INSERT INTO training_loop_decision (
                exercise_id, decision_index, help_level, move_uci, move_result, committed_at_ms
            ) VALUES (
                :exerciseId, :decisionIndex, :helpLevel, :move, :moveResult, :timestamp
            )
            """;
    private static final String INSERT_ANSWER = """
            INSERT INTO training_loop_answer (exercise_id, decision_index, step, answer_text, not_sure)
            VALUES (:exerciseId, :decisionIndex, :step, :text, :notSure)
            """;
    /** The account's latest exercise's position, to avoid serving it again at once. */
    private static final String LAST_ITEM = """
            SELECT source, item_id FROM training_loop_exercise
            WHERE account_id = :accountId
            ORDER BY id DESC
            LIMIT 1
            """;
    private static final String DECISION_COMMITTED = """
            SELECT EXISTS (
                SELECT 1 FROM training_loop_decision d
                JOIN training_loop_exercise e ON e.id = d.exercise_id
                WHERE e.id = :exerciseId AND e.account_id = :accountId
                  AND d.decision_index = :decisionIndex
            )
            """;
    private static final String ASSESS = """
            UPDATE training_loop_answer
            SET self_assessment = :assessment
            WHERE step = :step
              AND decision_index = :decisionIndex
              AND exercise_id = (
                  SELECT id FROM training_loop_exercise
                  WHERE id = :exerciseId AND account_id = :accountId
              )
            """;
    private static final String COUNTS = """
            SELECT
                (SELECT COUNT(*) FROM training_loop_exercise
                 WHERE account_id = :accountId AND state = 'finished') AS finished,
                COUNT(d.decision_index) AS decisions,
                COALESCE(SUM(CASE WHEN e.exercise_kind = 'independent'
                                   AND d.move_result = 'checked_answer' THEN 1 ELSE 0 END), 0)
                    AS independent_checked,
                COALESCE(SUM(CASE WHEN d.move_result = 'not_sure' THEN 1 ELSE 0 END), 0) AS not_sure
            FROM training_loop_exercise e
            JOIN training_loop_decision d ON d.exercise_id = e.id
            WHERE e.account_id = :accountId
            """;

    private final NamedParameterJdbcTemplate jdbc;

    public JdbcPuzzleLoopStore(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Stores a validated position; false when the account already has its source game move. */
    public boolean insertGamePosition(
            String accountId, PuzzleLoopPositions.NewGamePosition position, long timestamp) {
        return jdbc.update(INSERT_POSITION, new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("gameSource", position.gameSource())
                .addValue("gameId", position.gameId())
                .addValue("sourcePly", position.sourcePly())
                .addValue("analysisVersionId", position.analysisVersionId())
                .addValue("kind", storedKind(position.kind()))
                .addValue("label", position.label())
                .addValue("phase", position.phase())
                .addValue("openingName", position.openingName())
                .addValue("previousFen", position.previousFen())
                .addValue("previousMove", position.previousMoveUci())
                .addValue("positionFen", position.positionFen())
                .addValue("accepted", String.join(" ", position.acceptedMoves()))
                .addValue("reference", String.join(" ", position.referenceLine()))
                .addValue("playedAt", position.gamePlayedAt().toEpochMilli())
                .addValue("timestamp", timestamp)) == 1;
    }

    public int rulesVersion() {
        List<Integer> versions = jdbc.getJdbcTemplate().queryForList(
                "SELECT rules_version FROM training_loop_collection WHERE singleton = 1", Integer.class);
        return versions.isEmpty() ? 0 : versions.getFirst();
    }

    public void recordRulesVersion(int version) {
        jdbc.update("""
                INSERT INTO training_loop_collection (singleton, rules_version) VALUES (1, :version)
                ON CONFLICT (singleton) DO UPDATE SET rules_version = excluded.rules_version
                """, new MapSqlParameterSource("version", version));
    }

    public int countGamePositions(String accountId, PuzzleLoopPositions.Kind kind) {
        Integer count = jdbc.queryForObject(COUNT_POSITIONS, new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("kind", storedKind(kind)), Integer.class);
        return count == null ? 0 : count;
    }

    public Optional<Long> pickGamePosition(String accountId, PuzzleLoopPositions.Kind kind) {
        return jdbc.queryForList(PICK_POSITION, new MapSqlParameterSource()
                        .addValue("accountId", accountId)
                        .addValue("kind", storedKind(kind))
                        .addValue("source", lower(kind.source())), Long.class)
                .stream().findFirst();
    }

    public Optional<GamePositionRow> gamePosition(String accountId, long id) {
        return jdbc.query(POSITION, new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("id", id), (result, row) -> new GamePositionRow(
                        result.getLong("id"),
                        result.getString("game_source"),
                        result.getString("game_id"),
                        result.getInt("source_ply"),
                        kind(result.getString("kind")),
                        result.getString("label"),
                        result.getString("phase"),
                        result.getString("opening_name"),
                        result.getString("previous_fen"),
                        result.getString("previous_move_uci"),
                        result.getString("position_fen"),
                        List.of(result.getString("accepted_uci").split(" ")),
                        List.of(result.getString("reference_uci").split(" "))))
                .stream().findFirst();
    }

    /** Whether the Puzzle was served in one of the account's latest exercises. */
    public boolean libraryRecentlyServed(String accountId, long puzzleId) {
        Boolean recent = jdbc.queryForObject(LIBRARY_RECENT, new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("recent", LIBRARY_RECENT_EXERCISES)
                .addValue("itemId", puzzleId), Boolean.class);
        return Boolean.TRUE.equals(recent);
    }

    /** Whether the account ever committed a decision on this position, so saw its reference. */
    public boolean hasCommittedDecision(String accountId, PuzzleLoop.Source source, long itemId) {
        Boolean exists = jdbc.queryForObject(HAS_COMMITTED_DECISION, new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("source", lower(source))
                .addValue("itemId", itemId), Boolean.class);
        return Boolean.TRUE.equals(exists);
    }

    /** Abandons the account's open exercise and starts a new one; returns its ID. */
    public long startExercise(
            String accountId,
            PuzzleLoop.Source source,
            long itemId,
            PuzzleLoop.RatingRange range,
            ThinkingPractice.ExerciseKind kind,
            boolean tryAgain,
            long timestamp) {
        MapSqlParameterSource parameters = new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("source", lower(source))
                .addValue("itemId", itemId)
                .addValue("minRating", range.min())
                .addValue("maxRating", range.max())
                .addValue("kind", lower(kind))
                .addValue("tryAgain", tryAgain ? 1 : 0)
                .addValue("timestamp", timestamp);
        jdbc.update(ABANDON_OPEN, parameters);
        jdbc.update(INSERT_EXERCISE, parameters);
        Long id = jdbc.getJdbcTemplate().queryForObject("SELECT last_insert_rowid()", Long.class);
        if (id == null) {
            throw new IllegalStateException("Exercise was not stored");
        }
        return id;
    }

    public Optional<ExerciseRow> exercise(String accountId, long exerciseId) {
        return jdbc.query(EXERCISE_COLUMNS + "WHERE id = :exerciseId AND account_id = :accountId",
                new MapSqlParameterSource()
                        .addValue("accountId", accountId)
                        .addValue("exerciseId", exerciseId),
                JdbcPuzzleLoopStore::exerciseRow).stream().findFirst();
    }

    public Optional<ExerciseRow> openExercise(String accountId) {
        return jdbc.query(EXERCISE_COLUMNS
                        + "WHERE account_id = :accountId AND state = 'open' ORDER BY id DESC LIMIT 1",
                new MapSqlParameterSource("accountId", accountId),
                JdbcPuzzleLoopStore::exerciseRow).stream().findFirst();
    }

    /**
     * Stores one decision and advances the exercise, finishing it when {@code last}. Returns false,
     * storing nothing, when the exercise is no longer open at that decision.
     */
    public boolean commitDecision(
            String accountId, long exerciseId, int decisionIndex, Decision decision, boolean last,
            long timestamp) {
        MapSqlParameterSource parameters = new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("exerciseId", exerciseId)
                .addValue("decisionIndex", decisionIndex)
                .addValue("last", last ? 1 : 0)
                .addValue("timestamp", timestamp)
                .addValue("helpLevel", lower(decision.helpLevel()))
                .addValue("move", decision.move())
                .addValue("moveResult", lower(decision.moveResult()));
        if (jdbc.update(ADVANCE, parameters) != 1) {
            return false;
        }
        jdbc.update(INSERT_DECISION, parameters);
        decision.answers().forEach((step, answer) -> jdbc.update(INSERT_ANSWER, new MapSqlParameterSource()
                .addValue("exerciseId", exerciseId)
                .addValue("decisionIndex", decisionIndex)
                .addValue("step", lower(step))
                .addValue("text", answer.text() == null ? "" : answer.text())
                .addValue("notSure", answer.notSure() ? 1 : 0)));
        return true;
    }

    /** The position of the account's latest exercise, if it has one. */
    public Optional<Item> lastItem(String accountId) {
        return jdbc.query(LAST_ITEM, new MapSqlParameterSource("accountId", accountId),
                (result, row) -> new Item(
                        PuzzleLoop.Source.valueOf(result.getString("source").toUpperCase(Locale.ROOT)),
                        result.getLong("item_id")))
                .stream().findFirst();
    }

    /** Whether the account's exercise has this decision committed. */
    public boolean decisionCommitted(String accountId, long exerciseId, int decisionIndex) {
        Boolean committed = jdbc.queryForObject(DECISION_COMMITTED, new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("exerciseId", exerciseId)
                .addValue("decisionIndex", decisionIndex), Boolean.class);
        return Boolean.TRUE.equals(committed);
    }

    /** Stores the player's own comparison of a committed decision's answers. */
    public void assess(
            String accountId,
            long exerciseId,
            int decisionIndex,
            Map<ThinkingPractice.Step, ThinkingPractice.SelfAssessment> assessments) {
        assessments.forEach((step, assessment) -> jdbc.update(ASSESS, new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("exerciseId", exerciseId)
                .addValue("decisionIndex", decisionIndex)
                .addValue("step", lower(step))
                .addValue("assessment", lower(assessment))));
    }

    public PuzzleLoop.Counts counts(String accountId) {
        return jdbc.queryForObject(COUNTS, new MapSqlParameterSource("accountId", accountId),
                (result, row) -> new PuzzleLoop.Counts(
                        result.getInt("finished"),
                        result.getInt("decisions"),
                        result.getInt("independent_checked"),
                        result.getInt("not_sure")));
    }

    /** The stored kind; V28 stores an Own Puzzle position as {@code own_error}. */
    private static String storedKind(PuzzleLoopPositions.Kind kind) {
        return switch (kind) {
            case OWN_PUZZLE -> "own_error";
            case ORDINARY -> "ordinary";
        };
    }

    private static PuzzleLoopPositions.Kind kind(String stored) {
        return switch (stored) {
            case "own_error" -> PuzzleLoopPositions.Kind.OWN_PUZZLE;
            case "ordinary" -> PuzzleLoopPositions.Kind.ORDINARY;
            default -> throw new IllegalStateException("Unknown game position kind");
        };
    }

    private static ExerciseRow exerciseRow(java.sql.ResultSet result, int row) throws java.sql.SQLException {
        return new ExerciseRow(
                result.getLong("id"),
                PuzzleLoop.Source.valueOf(result.getString("source").toUpperCase(Locale.ROOT)),
                result.getLong("item_id"),
                new PuzzleLoop.RatingRange(result.getInt("min_rating"), result.getInt("max_rating")),
                ThinkingPractice.ExerciseKind.valueOf(
                        result.getString("exercise_kind").toUpperCase(Locale.ROOT)),
                result.getInt("try_again") == 1,
                ExerciseState.valueOf(result.getString("state").toUpperCase(Locale.ROOT)),
                result.getInt("next_decision"));
    }

    private static String lower(Enum<?> value) {
        return value.name().toLowerCase(Locale.ROOT);
    }

    public enum ExerciseState {
        OPEN,
        FINISHED,
        ABANDONED
    }

    public record ExerciseRow(
            long id,
            PuzzleLoop.Source source,
            long itemId,
            PuzzleLoop.RatingRange range,
            ThinkingPractice.ExerciseKind kind,
            boolean tryAgain,
            ExerciseState state,
            int nextDecision) {}

    /** One position a Puzzle Loop exercise can be on. */
    public record Item(PuzzleLoop.Source source, long itemId) {}

    public record GamePositionRow(
            long id,
            String gameSource,
            String gameId,
            int sourcePly,
            PuzzleLoopPositions.Kind kind,
            String label,
            String phase,
            String openingName,
            String previousFen,
            String previousMove,
            String positionFen,
            List<String> acceptedMoves,
            List<String> referenceLine) {}

    /** {@code move} is null exactly when the move was Not sure. */
    public record Decision(
            ThinkingPractice.HelpLevel helpLevel,
            String move,
            ThinkingPractice.MoveResult moveResult,
            Map<ThinkingPractice.Step, ThinkingPractice.Answer> answers) {}
}
