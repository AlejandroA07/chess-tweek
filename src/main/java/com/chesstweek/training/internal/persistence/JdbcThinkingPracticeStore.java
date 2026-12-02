package com.chesstweek.training.internal.persistence;

import java.util.EnumSet;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import com.chesstweek.training.ThinkingPractice;

@Repository
public class JdbcThinkingPracticeStore implements ThinkingPracticeStore {

    private static final String ABANDON_OPEN = """
            UPDATE training_thinking_attempt
            SET state = 'abandoned'
            WHERE account_id = :accountId
              AND content_version = :contentVersion
              AND position_key = :positionKey
              AND state = 'open'
            """;
    private static final String INSERT_ATTEMPT = """
            INSERT INTO training_thinking_attempt (
                account_id, content_version, position_key, stage, help_level, state, started_at_ms
            ) VALUES (
                :accountId, :contentVersion, :positionKey, :stage, :helpLevel, 'open', :timestamp
            )
            """;
    private static final String ATTEMPT = """
            SELECT id, content_version, position_key, stage, state
            FROM training_thinking_attempt
            WHERE id = :attemptId AND account_id = :accountId
            """;
    private static final String ANSWERED_STEPS = """
            SELECT step FROM training_thinking_answer WHERE attempt_id = :attemptId
            """;
    private static final String HAS_COMMITTED = """
            SELECT EXISTS (
                SELECT 1 FROM training_thinking_attempt
                WHERE account_id = :accountId
                  AND content_version = :contentVersion
                  AND position_key = :positionKey
                  AND state = 'committed'
            )
            """;
    private static final String COMMIT = """
            UPDATE training_thinking_attempt
            SET state = 'committed',
                committed_at_ms = MAX(:timestamp, started_at_ms),
                move_uci = :move,
                move_result = :moveResult,
                exercise_kind = :kind,
                reference_seen_before = :seenBefore
            WHERE id = :attemptId AND account_id = :accountId AND state = 'open'
            """;
    private static final String INSERT_ANSWER = """
            INSERT INTO training_thinking_answer (attempt_id, step, answer_text, not_sure)
            VALUES (:attemptId, :step, :text, :notSure)
            """;
    private static final String RECORD_VIEW = """
            INSERT INTO training_thinking_example_view (
                account_id, content_version, position_key, views,
                first_viewed_at_ms, last_viewed_at_ms
            ) VALUES (
                :accountId, :contentVersion, :positionKey, 1, :timestamp, :timestamp
            )
            ON CONFLICT (account_id, content_version, position_key) DO UPDATE SET
                views = MIN(training_thinking_example_view.views + 1, 1000000),
                last_viewed_at_ms = MAX(
                    training_thinking_example_view.last_viewed_at_ms, excluded.last_viewed_at_ms)
            """;
    private static final String ASSESS = """
            UPDATE training_thinking_answer
            SET self_assessment = :assessment
            WHERE step = :step
              AND attempt_id = (
                  SELECT id FROM training_thinking_attempt
                  WHERE id = :attemptId AND account_id = :accountId AND state = 'committed'
              )
            """;
    private static final String VIEWS = """
            SELECT position_key, views
            FROM training_thinking_example_view
            WHERE account_id = :accountId AND content_version = :contentVersion
            """;
    private static final String COMMITTED = """
            SELECT position_key,
                   COUNT(*) AS committed,
                   SUM(CASE WHEN exercise_kind = 'independent'
                             AND move_result = 'checked_answer' THEN 1 ELSE 0 END)
                       AS independent_checked,
                   MAX(id) AS last_id
            FROM training_thinking_attempt
            WHERE account_id = :accountId
              AND content_version = :contentVersion
              AND state = 'committed'
            GROUP BY position_key
            """;
    private static final String LAST = """
            SELECT move_result, exercise_kind
            FROM training_thinking_attempt
            WHERE id = :attemptId AND account_id = :accountId
            """;

    private final NamedParameterJdbcTemplate jdbc;

    public JdbcThinkingPracticeStore(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public long startAttempt(
            String accountId,
            int contentVersion,
            String positionKey,
            ThinkingPractice.Stage stage,
            ThinkingPractice.HelpLevel helpLevel,
            long timestamp) {
        MapSqlParameterSource parameters = new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("contentVersion", contentVersion)
                .addValue("positionKey", positionKey)
                .addValue("stage", lower(stage))
                .addValue("helpLevel", lower(helpLevel))
                .addValue("timestamp", timestamp);
        jdbc.update(ABANDON_OPEN, parameters);
        jdbc.update(INSERT_ATTEMPT, parameters);
        Long id = jdbc.getJdbcTemplate().queryForObject("SELECT last_insert_rowid()", Long.class);
        if (id == null) {
            throw new IllegalStateException("Attempt was not stored");
        }
        return id;
    }

    @Override
    public Optional<AttemptRow> attempt(String accountId, long attemptId) {
        MapSqlParameterSource parameters = new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("attemptId", attemptId);
        List<AttemptRow> rows = jdbc.query(ATTEMPT, parameters, (result, row) -> new AttemptRow(
                result.getLong("id"),
                result.getInt("content_version"),
                result.getString("position_key"),
                ThinkingPractice.Stage.valueOf(result.getString("stage").toUpperCase(Locale.ROOT)),
                State.valueOf(result.getString("state").toUpperCase(Locale.ROOT)),
                Set.of()));
        if (rows.isEmpty()) {
            return Optional.empty();
        }
        Set<ThinkingPractice.Step> steps = EnumSet.noneOf(ThinkingPractice.Step.class);
        jdbc.queryForList(ANSWERED_STEPS, parameters, String.class).forEach(step ->
                steps.add(ThinkingPractice.Step.valueOf(step.toUpperCase(Locale.ROOT))));
        AttemptRow row = rows.getFirst();
        return Optional.of(new AttemptRow(
                row.id(), row.contentVersion(), row.positionKey(), row.stage(), row.state(),
                Set.copyOf(steps)));
    }

    @Override
    public boolean hasCommitted(String accountId, int contentVersion, String positionKey) {
        Boolean exists = jdbc.queryForObject(HAS_COMMITTED, new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("contentVersion", contentVersion)
                .addValue("positionKey", positionKey), Boolean.class);
        return Boolean.TRUE.equals(exists);
    }

    @Override
    public boolean commit(String accountId, long attemptId, Commit commit, long timestamp) {
        int updated = jdbc.update(COMMIT, new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("attemptId", attemptId)
                .addValue("timestamp", timestamp)
                .addValue("move", commit.move())
                .addValue("moveResult", lower(commit.moveResult()))
                .addValue("kind", lower(commit.kind()))
                .addValue("seenBefore", commit.referenceSeenBefore() ? 1 : 0));
        if (updated != 1) {
            return false;
        }
        commit.answers().forEach((step, answer) -> jdbc.update(INSERT_ANSWER, new MapSqlParameterSource()
                .addValue("attemptId", attemptId)
                .addValue("step", lower(step))
                .addValue("text", answer.text() == null ? "" : answer.text())
                .addValue("notSure", answer.notSure() ? 1 : 0)));
        return true;
    }

    @Override
    public void recordExampleView(
            String accountId, int contentVersion, String positionKey, long timestamp) {
        jdbc.update(RECORD_VIEW, new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("contentVersion", contentVersion)
                .addValue("positionKey", positionKey)
                .addValue("timestamp", timestamp));
    }

    @Override
    public void assess(
            String accountId,
            long attemptId,
            Map<ThinkingPractice.Step, ThinkingPractice.SelfAssessment> assessments) {
        assessments.forEach((step, assessment) -> jdbc.update(ASSESS, new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("attemptId", attemptId)
                .addValue("step", lower(step))
                .addValue("assessment", lower(assessment))));
    }

    @Override
    public Map<String, ThinkingPractice.PositionProgress> progress(
            String accountId, int contentVersion) {
        MapSqlParameterSource parameters = new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("contentVersion", contentVersion);
        Map<String, Integer> views = new HashMap<>();
        jdbc.query(VIEWS, parameters, result -> {
            views.put(result.getString("position_key"), result.getInt("views"));
        });
        // Read the aggregate rows first; each follow-up query runs after the result set closes.
        List<CommittedRow> committed = jdbc.query(COMMITTED, parameters, (result, row) ->
                new CommittedRow(
                        result.getString("position_key"),
                        result.getInt("committed"),
                        result.getInt("independent_checked"),
                        result.getLong("last_id")));
        Map<String, ThinkingPractice.PositionProgress> progress = new HashMap<>();
        for (CommittedRow row : committed) {
            MapSqlParameterSource last = new MapSqlParameterSource()
                    .addValue("accountId", accountId)
                    .addValue("attemptId", row.lastId());
            progress.put(row.positionKey(), jdbc.queryForObject(LAST, last, (result, number) ->
                    new ThinkingPractice.PositionProgress(
                            views.getOrDefault(row.positionKey(), 0),
                            row.committed(),
                            row.independentChecked(),
                            ThinkingPractice.MoveResult.valueOf(
                                    result.getString("move_result").toUpperCase(Locale.ROOT)),
                            ThinkingPractice.ExerciseKind.valueOf(
                                    result.getString("exercise_kind").toUpperCase(Locale.ROOT)))));
        }
        views.forEach((key, count) -> progress.putIfAbsent(
                key, new ThinkingPractice.PositionProgress(count, 0, 0, null, null)));
        return Map.copyOf(progress);
    }

    private record CommittedRow(
            String positionKey, int committed, int independentChecked, long lastId) {}

    private static String lower(Enum<?> value) {
        return value.name().toLowerCase(Locale.ROOT);
    }
}
