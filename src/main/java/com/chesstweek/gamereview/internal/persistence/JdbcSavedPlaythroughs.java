package com.chesstweek.gamereview.internal.persistence;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import com.chesstweek.gamereview.SavedPlaythroughs;

/** Saved playthroughs in {@code game_saved_playthrough}, always scoped to one account. */
@Repository
public class JdbcSavedPlaythroughs implements SavedPlaythroughs {

    private static final Pattern ACCOUNT_ID = Pattern.compile("[A-Za-z0-9_-]{1,32}");
    private static final String SUMMARY_COLUMNS =
            "id, title, start_fen, owner_side, plies, inaccuracies, mistakes, blunders, saved_at_ms";

    private final JdbcTemplate jdbc;
    private final Clock clock;

    @Autowired
    public JdbcSavedPlaythroughs(JdbcTemplate jdbc) {
        this(jdbc, Clock.systemUTC());
    }

    JdbcSavedPlaythroughs(JdbcTemplate jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Override
    @Transactional
    public Optional<Long> save(String accountId, Draft draft) {
        checkAccount(accountId);
        Integer kept = jdbc.queryForObject(
                "SELECT COUNT(*) FROM game_saved_playthrough WHERE account_id = ?", Integer.class, accountId);
        if (kept != null && kept >= MAX_PER_ACCOUNT) {
            return Optional.empty();
        }
        var keys = new GeneratedKeyHolder();
        jdbc.update(connection -> {
            var statement = connection.prepareStatement("""
                    INSERT INTO game_saved_playthrough
                        (account_id, title, start_fen, owner_side, plies, inaccuracies, mistakes, blunders,
                         moves_json, saved_at_ms)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """, new String[] {"id"});
            statement.setString(1, accountId);
            bind(statement, 2, draft);
            return statement;
        }, keys);
        Number id = keys.getKey();
        if (id == null) {
            throw new IllegalStateException("No id for the saved playthrough");
        }
        return Optional.of(id.longValue());
    }

    @Override
    @Transactional
    public boolean replace(String accountId, long id, Draft draft) {
        checkAccount(accountId);
        return jdbc.update(connection -> {
            var statement = connection.prepareStatement("""
                    UPDATE game_saved_playthrough SET
                        title = ?, start_fen = ?, owner_side = ?, plies = ?, inaccuracies = ?, mistakes = ?,
                        blunders = ?, moves_json = ?, saved_at_ms = ?
                    WHERE account_id = ? AND id = ?
                    """);
            bind(statement, 1, draft);
            statement.setString(10, accountId);
            statement.setLong(11, id);
            return statement;
        }) == 1;
    }

    @Override
    @Transactional(readOnly = true)
    public List<Summary> list(String accountId) {
        checkAccount(accountId);
        return jdbc.query(
                "SELECT " + SUMMARY_COLUMNS + " FROM game_saved_playthrough WHERE account_id = ?"
                        + " ORDER BY saved_at_ms DESC, id DESC",
                JdbcSavedPlaythroughs::summary,
                accountId);
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<Saved> find(String accountId, long id) {
        checkAccount(accountId);
        return jdbc.query(
                        "SELECT " + SUMMARY_COLUMNS + ", moves_json FROM game_saved_playthrough"
                                + " WHERE account_id = ? AND id = ?",
                        (row, index) -> new Saved(summary(row, index), row.getString("moves_json")),
                        accountId,
                        id)
                .stream()
                .findFirst();
    }

    @Override
    @Transactional
    public boolean delete(String accountId, long id) {
        checkAccount(accountId);
        return jdbc.update("DELETE FROM game_saved_playthrough WHERE account_id = ? AND id = ?", accountId, id) == 1;
    }

    /** Binds the draft's columns from {@code first}: title through moves, then the save time. */
    private void bind(java.sql.PreparedStatement statement, int first, Draft draft) throws SQLException {
        statement.setString(first, draft.title());
        statement.setString(first + 1, draft.startFen());
        statement.setString(first + 2, draft.ownerSide());
        statement.setInt(first + 3, draft.plies());
        statement.setInt(first + 4, draft.inaccuracies());
        statement.setInt(first + 5, draft.mistakes());
        statement.setInt(first + 6, draft.blunders());
        statement.setString(first + 7, draft.movesJson());
        statement.setLong(first + 8, clock.millis());
    }

    private static Summary summary(ResultSet row, int index) throws SQLException {
        return new Summary(
                row.getLong("id"),
                row.getString("title"),
                row.getString("start_fen"),
                row.getString("owner_side"),
                row.getInt("plies"),
                row.getInt("inaccuracies"),
                row.getInt("mistakes"),
                row.getInt("blunders"),
                Instant.ofEpochMilli(row.getLong("saved_at_ms")));
    }

    private static void checkAccount(String accountId) {
        if (accountId == null || !ACCOUNT_ID.matcher(accountId).matches()) {
            throw new IllegalArgumentException("Invalid account id");
        }
    }
}
