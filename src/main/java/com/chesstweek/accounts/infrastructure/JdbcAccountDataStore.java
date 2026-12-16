package com.chesstweek.accounts.infrastructure;

import java.util.List;
import java.util.Set;
import java.util.TreeSet;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import com.chesstweek.accounts.application.AccountDataStore;

/**
 * Reads the account IDs stored rows carry, from every table with an {@code account_id} column. The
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
    public Set<String> accountIds() {
        List<String> tables = jdbc.queryForList("""
                SELECT m.name FROM sqlite_master m, pragma_table_info(m.name) c
                WHERE m.type = 'table' AND c.name = 'account_id'
                ORDER BY m.name
                """, String.class);
        Set<String> ids = new TreeSet<>();
        for (String table : tables) {
            ids.addAll(jdbc.queryForList(
                    "SELECT DISTINCT account_id FROM \"" + table.replace("\"", "\"\"") + "\" WHERE account_id IS NOT NULL",
                    String.class));
        }
        return ids;
    }
}
