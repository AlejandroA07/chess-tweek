package com.chesstweek.openings.infrastructure;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import com.chesstweek.openings.api.Repertoires.Color;
import com.chesstweek.openings.api.Repertoires.Title;
import com.chesstweek.openings.application.RepertoireStore;

@Repository
public class JdbcRepertoireStore implements RepertoireStore {

    private static final Pattern ACCOUNT_ID = Pattern.compile("[A-Za-z0-9_-]{1,32}");

    private final JdbcTemplate jdbc;

    public JdbcRepertoireStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    @Transactional(readOnly = true)
    public List<StoredRepertoire> all(String accountId) {
        checkAccount(accountId);
        return jdbc.query("""
                        SELECT id, name, subname, note, color, start_moves, fixed_moves, coverage_target, updated_at_ms
                        FROM training_repertoire WHERE account_id = ? ORDER BY id
                        """,
                JdbcRepertoireStore::repertoire,
                accountId);
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<StoredRepertoire> find(String accountId, long id) {
        checkAccount(accountId);
        return jdbc.query("""
                        SELECT id, name, subname, note, color, start_moves, fixed_moves, coverage_target, updated_at_ms
                        FROM training_repertoire WHERE account_id = ? AND id = ?
                        """,
                        JdbcRepertoireStore::repertoire,
                        accountId,
                        id)
                .stream()
                .findFirst();
    }

    @Override
    @Transactional(readOnly = true)
    public int count(String accountId) {
        checkAccount(accountId);
        Integer count = jdbc.queryForObject(
                "SELECT count(*) FROM training_repertoire WHERE account_id = ?", Integer.class, accountId);
        return count == null ? 0 : count;
    }

    @Override
    @Transactional(readOnly = true)
    public boolean nameTaken(String accountId, String name, String subname, Long exceptId) {
        checkAccount(accountId);
        Integer count = jdbc.queryForObject("""
                        SELECT count(*) FROM training_repertoire
                        WHERE account_id = ? AND name = ? AND subname = ? AND id <> ?
                        """,
                Integer.class,
                accountId,
                name,
                subname,
                exceptId == null ? -1L : exceptId);
        return count != null && count > 0;
    }

    @Override
    @Transactional
    public long create(
            String accountId, Title title, Color color, String startMoves, String fixedMoves, long coverageTarget,
            List<StoredMove> moves, Instant now) {
        checkAccount(accountId);
        var keys = new GeneratedKeyHolder();
        jdbc.update(connection -> {
            var statement = connection.prepareStatement("""
                    INSERT INTO training_repertoire
                        (account_id, name, subname, note, color, start_moves, fixed_moves, coverage_target,
                         created_at_ms, updated_at_ms)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """, new String[] {"id"});
            statement.setString(1, accountId);
            statement.setString(2, title.name());
            statement.setString(3, title.subname());
            statement.setString(4, title.note());
            statement.setString(5, color.value());
            statement.setString(6, startMoves);
            statement.setString(7, fixedMoves);
            statement.setLong(8, coverageTarget);
            statement.setLong(9, now.toEpochMilli());
            statement.setLong(10, now.toEpochMilli());
            return statement;
        }, keys);
        Number key = keys.getKey();
        if (key == null) {
            throw new IllegalStateException("The repertoire was not created");
        }
        insert(key.longValue(), moves);
        return key.longValue();
    }

    @Override
    @Transactional
    public void update(String accountId, long id, Title title, long coverageTarget, Instant now) {
        checkAccount(accountId);
        jdbc.update("""
                UPDATE training_repertoire SET name = ?, subname = ?, note = ?, coverage_target = ?, updated_at_ms = ?
                WHERE account_id = ? AND id = ?
                """,
                title.name(), title.subname(), title.note(), coverageTarget, now.toEpochMilli(), accountId, id);
    }

    @Override
    @Transactional
    public void delete(String accountId, long id) {
        checkAccount(accountId);
        // Foreign keys are not enforced, so the rows that belong to the repertoire go first.
        for (String statement : List.of(
                """
                DELETE FROM training_repertoire_session_retry WHERE session_id IN
                    (SELECT s.id FROM training_repertoire_session s JOIN training_repertoire r ON r.id = s.repertoire_id
                     WHERE r.account_id = ? AND r.id = ?)
                """,
                """
                DELETE FROM training_repertoire_answer WHERE session_id IN
                    (SELECT s.id FROM training_repertoire_session s JOIN training_repertoire r ON r.id = s.repertoire_id
                     WHERE r.account_id = ? AND r.id = ?)
                """,
                """
                DELETE FROM training_repertoire_session WHERE repertoire_id IN
                    (SELECT id FROM training_repertoire WHERE account_id = ? AND id = ?)
                """,
                """
                DELETE FROM training_repertoire_progress WHERE repertoire_id IN
                    (SELECT id FROM training_repertoire WHERE account_id = ? AND id = ?)
                """,
                """
                DELETE FROM training_repertoire_move WHERE repertoire_id IN
                    (SELECT id FROM training_repertoire WHERE account_id = ? AND id = ?)
                """)) {
            jdbc.update(statement, accountId, id);
        }
        jdbc.update("DELETE FROM training_repertoire WHERE account_id = ? AND id = ?", accountId, id);
    }

    @Override
    @Transactional(readOnly = true)
    public List<StoredMove> moves(String accountId, long id) {
        checkAccount(accountId);
        return jdbc.query("""
                        SELECT m.position_key, m.uci, m.san, m.child_key, m.child_fen, m.ordinal
                        FROM training_repertoire_move m
                        JOIN training_repertoire r ON r.id = m.repertoire_id
                        WHERE r.account_id = ? AND r.id = ?
                        ORDER BY m.ordinal, m.position_key, m.uci
                        """,
                (row, number) -> new StoredMove(
                        row.getString("position_key"),
                        row.getString("uci"),
                        row.getString("san"),
                        row.getString("child_key"),
                        row.getString("child_fen"),
                        row.getInt("ordinal")),
                accountId,
                id);
    }

    @Override
    @Transactional(readOnly = true)
    public int moveCount(String accountId, long id) {
        checkAccount(accountId);
        Integer count = jdbc.queryForObject("""
                        SELECT count(*) FROM training_repertoire_move m
                        JOIN training_repertoire r ON r.id = m.repertoire_id
                        WHERE r.account_id = ? AND r.id = ?
                        """,
                Integer.class,
                accountId,
                id);
        return count == null ? 0 : count;
    }

    @Override
    @Transactional
    public void addMoves(String accountId, long id, List<StoredMove> moves, Instant now) {
        checkAccount(accountId);
        if (!touch(accountId, id, now)) {
            throw new IllegalArgumentException("Unknown repertoire");
        }
        insert(id, moves);
    }

    private void insert(long id, List<StoredMove> moves) {
        jdbc.batchUpdate("""
                        INSERT INTO training_repertoire_move
                            (repertoire_id, position_key, uci, san, child_key, child_fen, ordinal)
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                        ON CONFLICT (repertoire_id, position_key, uci) DO NOTHING
                        """,
                moves,
                500,
                (statement, move) -> {
                    statement.setLong(1, id);
                    statement.setString(2, move.positionKey());
                    statement.setString(3, move.uci());
                    statement.setString(4, move.san());
                    statement.setString(5, move.childKey());
                    statement.setString(6, move.childFen());
                    statement.setInt(7, move.ordinal());
                });
    }

    @Override
    @Transactional
    public void removeMoves(String accountId, long id, List<StoredMove> moves, Instant now) {
        checkAccount(accountId);
        if (!touch(accountId, id, now)) {
            throw new IllegalArgumentException("Unknown repertoire");
        }
        jdbc.batchUpdate("DELETE FROM training_repertoire_progress WHERE repertoire_id = ? AND position_key = ?",
                moves,
                500,
                (statement, move) -> {
                    statement.setLong(1, id);
                    statement.setString(2, move.positionKey());
                });
        jdbc.batchUpdate("""
                        DELETE FROM training_repertoire_move
                        WHERE repertoire_id = ? AND position_key = ? AND uci = ?
                        """,
                moves,
                500,
                (statement, move) -> {
                    statement.setLong(1, id);
                    statement.setString(2, move.positionKey());
                    statement.setString(3, move.uci());
                });
    }

    @Override
    @Transactional
    public boolean touch(String accountId, long id, Instant now) {
        checkAccount(accountId);
        return jdbc.update(
                "UPDATE training_repertoire SET updated_at_ms = ? WHERE account_id = ? AND id = ?",
                now.toEpochMilli(), accountId, id) == 1;
    }

    private static StoredRepertoire repertoire(ResultSet row, int number) throws SQLException {
        return new StoredRepertoire(
                row.getLong("id"),
                new Title(row.getString("name"), row.getString("subname"), row.getString("note")),
                Color.fromValue(row.getString("color"))
                        .orElseThrow(() -> new IllegalStateException("Unknown repertoire colour")),
                row.getString("start_moves"),
                row.getString("fixed_moves"),
                row.getLong("coverage_target"),
                Instant.ofEpochMilli(row.getLong("updated_at_ms")));
    }

    private static void checkAccount(String accountId) {
        if (accountId == null || !ACCOUNT_ID.matcher(accountId).matches()) {
            throw new IllegalArgumentException("Invalid account id");
        }
    }
}
