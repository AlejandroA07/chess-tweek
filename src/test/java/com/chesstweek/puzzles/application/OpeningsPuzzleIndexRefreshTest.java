package com.chesstweek.puzzles.application;

import java.nio.file.Path;
import java.time.Duration;
import java.util.concurrent.CountDownLatch;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;
import com.chesstweek.puzzles.api.OpeningsPuzzles;
import com.chesstweek.puzzles.infrastructure.JdbcOpeningsPuzzleStore;
import com.chesstweek.shared.database.MaintenanceLock;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The Openings Puzzles index at startup (docs/specs/platform-upgrade.md, Phase 4, Startup): a
 * small library is built before the server starts; a large one in the background, reported as
 * preparing until it is built, in its turn with imports, and left for the next start when the
 * application stops first. "Large" is any library here, through the threshold.
 */
class OpeningsPuzzleIndexRefreshTest {

    private static final Duration WAIT = Duration.ofSeconds(10);

    @TempDir
    Path directory;

    @Test
    void aSmallLibraryIsBuiltBeforeTheServerStarts() {
        try (var application = start()) {
            JdbcOpeningsPuzzleStore store = application.getBean(JdbcOpeningsPuzzleStore.class);
            // The application's own first start built the built-in library's index at once.
            assertThat(store.current()).isTrue();
            assertThat(application.getBean(OpeningsPuzzles.class).preparing()).isFalse();

            outdate(application);
            var refresh = new OpeningsPuzzleIndexRefresh(store, application.getBean(PuzzleLibraryStore.class), new MaintenanceLock());
            refresh.afterSingletonsInstantiated();
            assertThat(store.current()).isTrue();
            assertThat(refresh.preparing()).isFalse();
        }
    }

    @Test
    void indexesBuiltUnderOlderRulesAreRebuiltTogether() {
        try (var application = start()) {
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            Long variations = jdbc.queryForObject("SELECT COUNT(*) FROM training_puzzle_variation_member", Long.class);
            Long patterns = jdbc.queryForObject("SELECT COUNT(*) FROM training_puzzle_ladder_member", Long.class);
            assertThat(patterns).isPositive();
            jdbc.update("DELETE FROM training_puzzle_variation_member");
            jdbc.update("DELETE FROM training_puzzle_ladder_member");
            jdbc.update("UPDATE training_openings_puzzle_index_state SET rules_version = 1");

            new OpeningsPuzzleIndexRefresh(application.getBean(JdbcOpeningsPuzzleStore.class),
                    application.getBean(PuzzleLibraryStore.class), new MaintenanceLock()).afterSingletonsInstantiated();

            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM training_puzzle_variation_member", Long.class))
                    .isEqualTo(variations);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM training_puzzle_ladder_member", Long.class))
                    .isEqualTo(patterns);
        }
    }

    @Test
    void aLargeLibraryIsBuiltInTheBackgroundAfterAnImportThatHoldsTheTurn() throws Exception {
        try (var application = start()) {
            JdbcOpeningsPuzzleStore store = application.getBean(JdbcOpeningsPuzzleStore.class);
            MaintenanceLock maintenance = new MaintenanceLock();
            outdate(application);
            var refresh = new OpeningsPuzzleIndexRefresh(store, application.getBean(PuzzleLibraryStore.class), maintenance, 0);

            refresh.afterSingletonsInstantiated();
            // Nothing is built before the server starts; the pages say the index is being prepared.
            assertThat(store.current()).isFalse();
            assertThat(refresh.preparing()).isTrue();

            CountDownLatch importing = new CountDownLatch(1);
            CountDownLatch imported = new CountDownLatch(1);
            Thread importer = Thread.ofPlatform().start(() -> maintenance.run(() -> {
                importing.countDown();
                awaitQuietly(imported);
            }));
            importing.await();
            refresh.applicationReady();
            // The import holds the turn, so the build waits.
            assertThat(store.current()).isFalse();
            assertThat(refresh.preparing()).isTrue();

            imported.countDown();
            importer.join();
            awaitPrepared(refresh);
            assertThat(store.current()).isTrue();
            refresh.destroy();
        }
    }

    @Test
    void stoppingBeforeItsTurnLeavesTheBuildForTheNextStart() throws Exception {
        try (var application = start()) {
            JdbcOpeningsPuzzleStore store = application.getBean(JdbcOpeningsPuzzleStore.class);
            MaintenanceLock maintenance = new MaintenanceLock();
            outdate(application);
            var refresh = new OpeningsPuzzleIndexRefresh(store, application.getBean(PuzzleLibraryStore.class), maintenance, 0);
            refresh.afterSingletonsInstantiated();

            CountDownLatch importing = new CountDownLatch(1);
            CountDownLatch imported = new CountDownLatch(1);
            Thread importer = Thread.ofPlatform().start(() -> maintenance.run(() -> {
                importing.countDown();
                awaitQuietly(imported);
            }));
            importing.await();
            refresh.applicationReady();
            Thread stopper = Thread.ofPlatform().start(() -> {
                try {
                    refresh.destroy();
                } catch (InterruptedException exception) {
                    Thread.currentThread().interrupt();
                }
            });
            // Shutdown has begun once it waits for the build thread.
            long deadline = System.nanoTime() + WAIT.toNanos();
            while (stopper.getState() != Thread.State.TIMED_WAITING && System.nanoTime() < deadline) {
                Thread.onSpinWait();
            }
            imported.countDown();
            importer.join();
            stopper.join();

            assertThat(store.current()).isFalse();
            assertThat(refresh.preparing()).isFalse();
        }
    }

    /** Makes the stored index look built with another rating range. */
    private static void outdate(ConfigurableApplicationContext application) {
        application.getBean(JdbcTemplate.class).update("UPDATE training_openings_puzzle_index_state SET low_rating = 1500");
        assertThat(application.getBean(JdbcOpeningsPuzzleStore.class).current()).isFalse();
    }

    private static void awaitPrepared(OpeningsPuzzleIndexRefresh refresh) throws InterruptedException {
        long deadline = System.nanoTime() + WAIT.toNanos();
        while (refresh.preparing() && System.nanoTime() < deadline) {
            Thread.sleep(10);
        }
        assertThat(refresh.preparing()).isFalse();
    }

    private static void awaitQuietly(CountDownLatch latch) {
        try {
            latch.await();
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
        }
    }

    private ConfigurableApplicationContext start() {
        return new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run("--chess-tweek.database.path=" + MigratedDatabase.at(directory.resolve("runtime/chess-tweek.db")),
                        "--logging.level.root=OFF");
    }
}
