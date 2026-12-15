package com.chesstweek.practice.infrastructure;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import com.chesstweek.practice.application.ThinkingGuideLineStore;

@Repository
public class JdbcThinkingGuideLineStore implements ThinkingGuideLineStore {

    private static final Pattern ACCOUNT_ID = Pattern.compile("[A-Za-z0-9_-]{1,32}");
    private static final String COLUMNS = "id, card, owner_side, moves, card_start_ply, kept_at_ms";

    private final JdbcTemplate jdbc;

    public JdbcThinkingGuideLineStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    @Transactional
    public long put(String accountId, String card, String side, String moves, int cardStartPly, Instant keptAt) {
        checkAccount(accountId);
        jdbc.update("""
                INSERT INTO training_guide_line (account_id, card, owner_side, moves, card_start_ply, kept_at_ms)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT (account_id, card, moves) DO NOTHING
                """,
                accountId, card, side, moves, cardStartPly, keptAt.toEpochMilli());
        Long id = jdbc.queryForObject(
                "SELECT id FROM training_guide_line WHERE account_id = ? AND card = ? AND moves = ?",
                Long.class, accountId, card, moves);
        if (id == null) {
            throw new IllegalStateException("The kept line was not stored");
        }
        return id;
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<StoredLine> find(String accountId, long id) {
        checkAccount(accountId);
        return jdbc.query(
                        "SELECT " + COLUMNS + " FROM training_guide_line WHERE account_id = ? AND id = ?",
                        JdbcThinkingGuideLineStore::line, accountId, id)
                .stream()
                .findFirst();
    }

    @Override
    @Transactional(readOnly = true)
    public List<StoredLine> all(String accountId, String card) {
        checkAccount(accountId);
        return jdbc.query("SELECT " + COLUMNS + """
                         FROM training_guide_line WHERE account_id = ? AND card = ?
                        ORDER BY kept_at_ms DESC, id DESC
                        """,
                JdbcThinkingGuideLineStore::line, accountId, card);
    }

    @Override
    @Transactional(readOnly = true)
    public int count(String accountId, String card) {
        checkAccount(accountId);
        Integer count = jdbc.queryForObject(
                "SELECT count(*) FROM training_guide_line WHERE account_id = ? AND card = ?",
                Integer.class, accountId, card);
        return count == null ? 0 : count;
    }

    @Override
    @Transactional(readOnly = true)
    public Map<String, Integer> counts(String accountId) {
        checkAccount(accountId);
        Map<String, Integer> counts = new LinkedHashMap<>();
        jdbc.query("SELECT card, count(*) AS lines FROM training_guide_line WHERE account_id = ? GROUP BY card",
                row -> {
                    counts.put(row.getString("card"), row.getInt("lines"));
                },
                accountId);
        return counts;
    }

    @Override
    @Transactional
    public boolean delete(String accountId, long id) {
        checkAccount(accountId);
        return jdbc.update("DELETE FROM training_guide_line WHERE account_id = ? AND id = ?", accountId, id) > 0;
    }

    private static StoredLine line(ResultSet row, int index) throws SQLException {
        return new StoredLine(
                row.getLong("id"),
                row.getString("card"),
                row.getString("owner_side"),
                row.getString("moves"),
                row.getInt("card_start_ply"),
                Instant.ofEpochMilli(row.getLong("kept_at_ms")));
    }

    private static void checkAccount(String accountId) {
        if (accountId == null || !ACCOUNT_ID.matcher(accountId).matches()) {
            throw new IllegalArgumentException("Invalid account");
        }
    }
}
