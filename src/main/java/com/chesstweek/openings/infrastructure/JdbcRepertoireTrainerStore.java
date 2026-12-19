package com.chesstweek.openings.infrastructure;

import com.chesstweek.openings.application.RepertoireTrainerStore;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
public class JdbcRepertoireTrainerStore implements RepertoireTrainerStore {

    private static final Pattern ACCOUNT_ID = Pattern.compile("[A-Za-z0-9_-]{1,32}");
    /** The account's repertoire, as a condition on {@code repertoire_id}. */
    private static final String OWNED_REPERTOIRE =
            "repertoire_id IN (SELECT id FROM training_repertoire WHERE account_id = ? AND id = ?)";
    /** The account's session, as a condition on {@code session_id}. */
    private static final String OWNED_SESSION =
            "session_id IN (SELECT id FROM training_repertoire_session WHERE account_id = ? AND id = ?)";

    private final JdbcTemplate jdbc;

    public JdbcRepertoireTrainerStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    @Transactional
    public long createSession(String accountId, long repertoireId, Instant now) {
        checkAccount(accountId);
        Integer owned = jdbc.queryForObject(
                "SELECT count(*) FROM training_repertoire WHERE account_id = ? AND id = ?",
                Integer.class, accountId, repertoireId);
        if (owned == null || owned != 1) {
            throw new IllegalArgumentException("Unknown repertoire");
        }
        var keys = new GeneratedKeyHolder();
        jdbc.update(connection -> {
            var statement = connection.prepareStatement("""
                    INSERT INTO training_repertoire_session
                        (account_id, repertoire_id, stage, line, started_at_ms, updated_at_ms)
                    VALUES (?, ?, 'pending', '', ?, ?)
                    """, new String[] {"id"});
            statement.setString(1, accountId);
            statement.setLong(2, repertoireId);
            statement.setLong(3, now.toEpochMilli());
            statement.setLong(4, now.toEpochMilli());
            return statement;
        }, keys);
        Number key = keys.getKey();
        if (key == null) {
            throw new IllegalStateException("The session was not created");
        }
        return key.longValue();
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<StoredSession> session(String accountId, long sessionId) {
        checkAccount(accountId);
        return jdbc.query("""
                        SELECT id, repertoire_id, stage, line, expected_uci, better_uci, answered, right_first, new_positions
                        FROM training_repertoire_session WHERE account_id = ? AND id = ?
                        """,
                        (row, number) -> new StoredSession(
                                row.getLong("id"),
                                row.getLong("repertoire_id"),
                                row.getString("stage"),
                                moves(row.getString("line")),
                                row.getString("expected_uci"),
                                row.getString("better_uci"),
                                row.getInt("answered"),
                                row.getInt("right_first"),
                                row.getInt("new_positions")),
                        accountId,
                        sessionId)
                .stream()
                .findFirst();
    }

    @Override
    @Transactional
    public void updateSession(String accountId, StoredSession session, Instant now) {
        checkAccount(accountId);
        jdbc.update("""
                UPDATE training_repertoire_session
                SET stage = ?, line = ?, expected_uci = ?, better_uci = ?, answered = ?, right_first = ?,
                    new_positions = ?, updated_at_ms = ?
                WHERE account_id = ? AND id = ?
                """,
                session.stage(),
                String.join(",", session.line()),
                session.expectedUci(),
                session.betterUci(),
                session.answered(),
                session.rightFirst(),
                session.newPositions(),
                now.toEpochMilli(),
                accountId,
                session.id());
    }

    @Override
    @Transactional
    public void addRetry(String accountId, long sessionId, Return position, int afterAnswers) {
        checkAccount(accountId);
        jdbc.update("""
                INSERT INTO training_repertoire_session_retry (session_id, position_key, line, after_answers)
                SELECT id, ?, ?, ? FROM training_repertoire_session WHERE account_id = ? AND id = ?
                ON CONFLICT (session_id, position_key) DO UPDATE SET after_answers = excluded.after_answers
                """,
                position.positionKey(), String.join(",", position.line()), afterAnswers, accountId, sessionId);
    }

    @Override
    @Transactional
    public Optional<Return> takeRetry(String accountId, long sessionId, int answered) {
        checkAccount(accountId);
        Optional<Return> next = jdbc.query("""
                        SELECT position_key, line FROM training_repertoire_session_retry
                        WHERE %s AND after_answers <= ?
                        ORDER BY after_answers, position_key LIMIT 1
                        """.formatted(OWNED_SESSION),
                        (row, number) -> new Return(row.getString("position_key"), moves(row.getString("line"))),
                        accountId, sessionId, answered)
                .stream()
                .findFirst();
        next.ifPresent(position -> jdbc.update(
                "DELETE FROM training_repertoire_session_retry WHERE %s AND position_key = ?".formatted(OWNED_SESSION),
                accountId, sessionId, position.positionKey()));
        return next;
    }

    @Override
    @Transactional
    public void addAnswer(String accountId, long sessionId, int ordinal, String positionKey, boolean rightFirst) {
        checkAccount(accountId);
        jdbc.update("""
                INSERT INTO training_repertoire_answer (session_id, ordinal, position_key, right_first)
                SELECT id, ?, ?, ? FROM training_repertoire_session WHERE account_id = ? AND id = ?
                """,
                ordinal, positionKey, rightFirst ? 1 : 0, accountId, sessionId);
    }

    @Override
    @Transactional(readOnly = true)
    public Set<String> answeredPositions(String accountId, long sessionId, boolean rightOnly) {
        checkAccount(accountId);
        return new HashSet<>(jdbc.queryForList(
                "SELECT position_key FROM training_repertoire_answer WHERE " + OWNED_SESSION
                        + (rightOnly ? " AND right_first = 1" : ""),
                String.class, accountId, sessionId));
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<Progress> progress(String accountId, long repertoireId, String positionKey) {
        checkAccount(accountId);
        return jdbc.query("""
                        SELECT position_key, line, streak, last_right_day, due_at_ms, right_total, wrong_total
                        FROM training_repertoire_progress WHERE %s AND position_key = ?
                        """.formatted(OWNED_REPERTOIRE),
                        JdbcRepertoireTrainerStore::progress,
                        accountId, repertoireId, positionKey)
                .stream()
                .findFirst();
    }

    @Override
    @Transactional
    public void saveProgress(String accountId, long repertoireId, Progress progress) {
        checkAccount(accountId);
        jdbc.update("""
                INSERT INTO training_repertoire_progress
                    (repertoire_id, position_key, line, streak, last_right_day, due_at_ms, right_total, wrong_total)
                SELECT id, ?, ?, ?, ?, ?, ?, ? FROM training_repertoire WHERE account_id = ? AND id = ?
                ON CONFLICT (repertoire_id, position_key) DO UPDATE SET
                    line = excluded.line, streak = excluded.streak, last_right_day = excluded.last_right_day,
                    due_at_ms = excluded.due_at_ms, right_total = excluded.right_total, wrong_total = excluded.wrong_total
                """,
                progress.positionKey(),
                String.join(",", progress.line()),
                progress.streak(),
                progress.lastRightDay(),
                progress.dueAt().toEpochMilli(),
                progress.rightTotal(),
                progress.wrongTotal(),
                accountId,
                repertoireId);
    }

    @Override
    @Transactional(readOnly = true)
    public List<Return> due(String accountId, long repertoireId, Instant now, Set<String> except, int limit) {
        checkAccount(accountId);
        var due = new ArrayList<Return>();
        // Few positions are due at once, so the exclusions are applied here rather than in SQL.
        jdbc.query("""
                        SELECT position_key, line FROM training_repertoire_progress
                        WHERE %s AND due_at_ms <= ? ORDER BY due_at_ms, position_key
                        """.formatted(OWNED_REPERTOIRE),
                (ResultSet row) -> {
                    String key = row.getString("position_key");
                    if (due.size() < limit && !except.contains(key)) {
                        due.add(new Return(key, moves(row.getString("line"))));
                    }
                },
                accountId, repertoireId, now.toEpochMilli());
        return due;
    }

    @Override
    @Transactional(readOnly = true)
    public int countLearned(String accountId, long repertoireId, int streak) {
        checkAccount(accountId);
        Integer count = jdbc.queryForObject(
                "SELECT count(*) FROM training_repertoire_progress WHERE %s AND streak >= ?".formatted(OWNED_REPERTOIRE),
                Integer.class, accountId, repertoireId, streak);
        return count == null ? 0 : count;
    }

    @Override
    @Transactional(readOnly = true)
    public int countKnown(String accountId, long repertoireId) {
        checkAccount(accountId);
        Integer count = jdbc.queryForObject(
                "SELECT count(*) FROM training_repertoire_progress WHERE " + OWNED_REPERTOIRE,
                Integer.class, accountId, repertoireId);
        return count == null ? 0 : count;
    }

    @Override
    @Transactional(readOnly = true)
    public List<Progress> weakest(String accountId, long repertoireId, int limit) {
        checkAccount(accountId);
        return jdbc.query("""
                        SELECT position_key, line, streak, last_right_day, due_at_ms, right_total, wrong_total
                        FROM training_repertoire_progress WHERE %s AND wrong_total > 0
                        ORDER BY wrong_total DESC, right_total, position_key LIMIT ?
                        """.formatted(OWNED_REPERTOIRE),
                JdbcRepertoireTrainerStore::progress,
                accountId, repertoireId, limit);
    }

    @Override
    @Transactional
    public void resetProgress(String accountId, long repertoireId, String positionKey) {
        checkAccount(accountId);
        jdbc.update("DELETE FROM training_repertoire_progress WHERE %s AND position_key = ?".formatted(OWNED_REPERTOIRE),
                accountId, repertoireId, positionKey);
    }

    private static Progress progress(ResultSet row, int number) throws SQLException {
        long day = row.getLong("last_right_day");
        Long lastRightDay = row.wasNull() ? null : day;
        return new Progress(
                row.getString("position_key"),
                moves(row.getString("line")),
                row.getInt("streak"),
                lastRightDay,
                Instant.ofEpochMilli(row.getLong("due_at_ms")),
                row.getInt("right_total"),
                row.getInt("wrong_total"));
    }

    private static List<String> moves(String line) {
        return line == null || line.isEmpty() ? List.of() : Arrays.asList(line.split(","));
    }

    private static void checkAccount(String accountId) {
        if (accountId == null || !ACCOUNT_ID.matcher(accountId).matches()) {
            throw new IllegalArgumentException("Invalid account id");
        }
    }
}
