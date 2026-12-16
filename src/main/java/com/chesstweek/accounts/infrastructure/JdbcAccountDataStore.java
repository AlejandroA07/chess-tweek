package com.chesstweek.accounts.infrastructure;

import java.util.List;
import java.util.Map;
import java.util.TreeMap;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import com.chesstweek.accounts.application.AccountDataStore;

/**
 * Counts the rows each account ID carries, in every table with an {@code account_id} column. The
 * table names come from the database's own schema, never from a request.
 */
@Repository
public class JdbcAccountDataStore implements AccountDataStore {

    private final JdbcTemplate jdbc;

    public JdbcAccountDataStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    @Transactional(readOnly = true)
    public Map<String, Long> rowsByAccount() {
        List<String> tables = jdbc.queryForList("""
                SELECT m.name FROM sqlite_master m, pragma_table_info(m.name) c
                WHERE m.type = 'table' AND c.name = 'account_id'
                ORDER BY m.name
                """, String.class);
        Map<String, Long> rows = new TreeMap<>();
        for (String table : tables) {
            jdbc.query(
                    "SELECT account_id, COUNT(*) AS n FROM \"" + table.replace("\"", "\"\"")
                            + "\" WHERE account_id IS NOT NULL GROUP BY account_id",
                    row -> {
                        rows.merge(row.getString("account_id"), row.getLong("n"), Long::sum);
                    });
        }
        return rows;
    }
}
