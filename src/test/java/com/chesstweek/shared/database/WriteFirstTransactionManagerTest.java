package com.chesstweek.shared.database;

import java.nio.file.Path;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.dao.CannotAcquireLockException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;
import org.sqlite.SQLiteConfig;
import org.sqlite.SQLiteDataSource;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class WriteFirstTransactionManagerTest {

    @Test
    void aChangeThatWaitsTooLongFailsAsBusyAndTheNextOneWorks(@TempDir Path directory) throws Exception {
        var config = new SQLiteConfig();
        config.setJournalMode(SQLiteConfig.JournalMode.WAL);
        config.setBusyTimeout(50);
        var sqlite = new SQLiteDataSource(config);
        sqlite.setUrl("jdbc:sqlite:" + directory.resolve("test.db"));
        var pool = new HikariConfig();
        pool.setDataSource(sqlite);
        pool.setMaximumPoolSize(1);
        try (var dataSource = new HikariDataSource(pool); var writer = sqlite.getConnection()) {
            var jdbc = new JdbcTemplate(dataSource);
            var change = new TransactionTemplate(new WriteFirstTransactionManager(dataSource));
            jdbc.execute("CREATE TABLE test_counter (total INTEGER NOT NULL)");

            try (var statement = writer.createStatement()) {
                statement.execute("BEGIN IMMEDIATE");
                assertThatThrownBy(() -> change.executeWithoutResult(status ->
                        jdbc.update("INSERT INTO test_counter VALUES (1)")))
                        .isInstanceOf(CannotAcquireLockException.class);
                statement.execute("COMMIT");
            }

            change.executeWithoutResult(status -> jdbc.update("INSERT INTO test_counter VALUES (2)"));
            jdbc.update("INSERT INTO test_counter VALUES (3)");
            assertThat(jdbc.queryForList("SELECT total FROM test_counter ORDER BY total", Integer.class))
                    .containsExactly(2, 3);
        }
    }
}
