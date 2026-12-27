package com.chesstweek.shared.database;

import java.nio.file.Path;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;

import static org.assertj.core.api.Assertions.assertThat;

/** Two changes at the same time: the second one waits for the first instead of failing. */
class ConcurrentWritesTest {

    private static final String COUNT = "SELECT total FROM test_counter";
    private static final String ADD_ONE = "UPDATE test_counter SET total = total + 1";

    @TempDir
    Path directory;

    private ConfigurableApplicationContext application;
    private JdbcTemplate jdbc;
    private TransactionTemplate change;
    private TransactionTemplate reading;

    @BeforeEach
    void start() {
        application = new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(directory.resolve("runtime/chess-tweek.db")),
                        "--logging.level.root=OFF");
        jdbc = application.getBean(JdbcTemplate.class);
        change = new TransactionTemplate(application.getBean(PlatformTransactionManager.class));
        reading = new TransactionTemplate(application.getBean(PlatformTransactionManager.class));
        reading.setReadOnly(true);
        jdbc.execute("CREATE TABLE test_counter (total INTEGER NOT NULL)");
        jdbc.update("INSERT INTO test_counter VALUES (0)");
    }

    @AfterEach
    void stop() {
        application.close();
    }

    @Test
    void aChangeThatReadsFirstSurvivesAnotherChangeAtTheSameTime() throws Exception {
        CompletableFuture<Void> other = change.execute(status -> {
            jdbc.queryForObject(COUNT, Integer.class);
            var started = CompletableFuture.runAsync(() ->
                    change.executeWithoutResult(inner -> jdbc.update(ADD_ONE)));
            // Time for the other change to finish, or to be waiting for this one.
            pause();
            jdbc.update(ADD_ONE);
            return started;
        });
        other.get(20, TimeUnit.SECONDS);

        assertThat(jdbc.queryForObject(COUNT, Integer.class)).isEqualTo(2);
    }

    @Test
    void readingDoesNotWaitForAChangeAndLeavesTheConnectionWritable() {
        change.executeWithoutResult(status -> {
            jdbc.update(ADD_ONE);
            assertThat(CompletableFuture.supplyAsync(() ->
                    reading.execute(inner -> jdbc.queryForObject(COUNT, Integer.class)))
                    .orTimeout(5, TimeUnit.SECONDS).join()).isZero();
        });

        reading.executeWithoutResult(status -> jdbc.queryForObject(COUNT, Integer.class));
        // Outside a transaction, then in one, on whichever connection the pool hands out.
        for (int round = 0; round < 4; round++) {
            jdbc.update(ADD_ONE);
            change.executeWithoutResult(status -> jdbc.update(ADD_ONE));
            reading.executeWithoutResult(status -> jdbc.queryForObject(COUNT, Integer.class));
        }
        assertThat(jdbc.queryForObject(COUNT, Integer.class)).isEqualTo(9);
    }

    private static void pause() {
        try {
            Thread.sleep(500);
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(exception);
        }
    }
}
