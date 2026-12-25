package com.chesstweek.shared.database;

import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import static org.assertj.core.api.Assertions.assertThat;

class DatabaseCompactionTest {

    @TempDir
    Path directory;

    private final AtomicInteger compactions = new AtomicInteger();

    @Test
    void shrinksTheFileAndKeepsTheRows() throws Exception {
        Path database = databaseWithDeletedRows();
        long before = Files.size(database);

        assertThat(new DatabaseCompaction(database).run(compactions::incrementAndGet))
                .isEqualTo(DatabaseCompaction.Outcome.COMPACTED);

        assertThat(compactions).hasValue(1);
        assertThat(Files.size(database)).isLessThan(before / 2);
        assertThat(BackupFixture.count(database, "SELECT COUNT(*) FROM kept")).isEqualTo(200);
    }

    @Test
    void neverRewritesADamagedDatabase() throws Exception {
        Path database = databaseWithDeletedRows();
        // Page 3 is the first page of the index on the kept rows.
        try (FileChannel file = FileChannel.open(database, StandardOpenOption.WRITE)) {
            file.write(ByteBuffer.wrap(new byte[4096]), 2 * 4096L);
        }
        byte[] damaged = Files.readAllBytes(database);

        assertThat(new DatabaseCompaction(database).run(compactions::incrementAndGet))
                .isEqualTo(DatabaseCompaction.Outcome.DAMAGED);

        assertThat(compactions).hasValue(0);
        assertThat(Files.readAllBytes(database)).isEqualTo(damaged);
    }

    @Test
    void doesNotCompactOnceTheApplicationIsStopping() throws Exception {
        Path database = databaseWithDeletedRows();
        long before = Files.size(database);
        DatabaseCompaction compaction = new DatabaseCompaction(database);
        compaction.stop();

        assertThat(compaction.run(compactions::incrementAndGet)).isEqualTo(DatabaseCompaction.Outcome.FAILED);

        assertThat(compactions).hasValue(0);
        assertThat(Files.size(database)).isEqualTo(before);
    }

    private Path databaseWithDeletedRows() throws Exception {
        Path database = directory.resolve("compaction.db");
        try (var connection = BackupWriter.open(database, false); var statement = connection.createStatement()) {
            statement.execute("PRAGMA page_size = 4096");
            statement.execute("CREATE TABLE kept (id INTEGER PRIMARY KEY, value TEXT NOT NULL)");
            statement.execute("CREATE INDEX kept_value ON kept (value)");
            statement.execute("""
                    WITH RECURSIVE n (i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 200)
                    INSERT INTO kept SELECT i, 'value ' || i FROM n
                    """);
            statement.execute("CREATE TABLE filler (value BLOB)");
            statement.execute("INSERT INTO filler VALUES (zeroblob(1000000))");
            statement.execute("DROP TABLE filler");
        }
        return database;
    }
}
