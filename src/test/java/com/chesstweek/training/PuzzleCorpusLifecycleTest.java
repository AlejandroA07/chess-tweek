package com.chesstweek.training;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

import com.github.luben.zstd.ZstdOutputStream;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;

import com.chesstweek.ChessTweekApplication;
import com.chesstweek.MigratedDatabase;
import com.chesstweek.puzzles.api.PuzzleCorpus;
import com.chesstweek.puzzles.api.PuzzleLibrary;
import com.chesstweek.puzzles.api.PuzzleFeature;
import com.chesstweek.puzzles.api.PuzzleLevel;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;
import com.chesstweek.puzzles.api.PuzzleTraining;
import com.chesstweek.puzzles.api.VariationPuzzles;
import com.chesstweek.puzzles.api.Woodpecker;
import com.chesstweek.shared.database.MaintenanceLock;

import static org.assertj.core.api.Assertions.assertThat;

class PuzzleCorpusLifecycleTest {

    /** The retired course's key; the Puzzle Library keeps its exercise references (migration V42). */
    private static final String METHOD_KEY = "grandmaster-thinking-method";

    private static final String HEADER =
            "PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags,DailyDate";
    private static final String FEN = "5rk1/5pb1/B1p4p/2p5/8/5RqP/PQ4P1/R5K1 b - - 0 26";
    private static final String MOVES = "g3f3 b2g7 g8g7 g2f3";
    private static final String BUILT_IN_UNCHANGED =
            "lDWH9," + FEN + "," + MOVES + ",1536,74,100,3750,advantage endgame intermezzo short,"
                    + "https://lichess.org/game/OHeXKNku/black#52,,";
    private static final String BUILT_IN_CONFLICT =
            "xrHJJ," + FEN + "," + MOVES + ",1754,74,100,2747,crushing intermezzo,"
                    + "https://lichess.org/game/BmCP9xZ1/black#34,,";
    /** Official record 006E1: its legal line repeats f1e1, and its openings contain hyphens. */
    private static final String REPEATED_MOVE_HYPHENATED_OPENING =
            "H0001,5rk1/R4pp1/1p5p/3Q4/1PPp2q1/3P2P1/5P2/4nK2 w - - 0 34,"
                    + "f1e1 f8e8 e1f1 g4h3 d5g2 e8e1 f1e1 h3g2,1543,73,96,21487,"
                    + "crushing deflection endgame veryLong,https://lichess.org/game/KaLKLKD5#67,"
                    + "Caro-Kann_Defense Caro-Kann_Defense_Advance_Variation,";
    private static final String LEONARDIS = "Kings_Pawn_Game_Leonardis_Variation";
    private static final String OPENINGS = "Kings_Pawn_Game " + LEONARDIS;

    @TempDir
    Path directory;

    private FakeLichess lichess;

    @BeforeEach
    void startServer() throws IOException {
        lichess = new FakeLichess();
    }

    @AfterEach
    void stopServer() {
        lichess.close();
    }

    @Test
    void importsVerifiesAndRefreshesTheCompleteSnapshotWithRetentionAndConflicts() throws Exception {
        lichess.publish(snapshot(
                BUILT_IN_UNCHANGED,
                BUILT_IN_CONFLICT,
                record("A0001", 2000, "fork short", OPENINGS),
                record("A0002", 2010, "fork short", OPENINGS),
                record("A0003", 2020, "fork short", ""),
                record("A0004", 2030, "fork short", ""),
                "BAD01," + FEN + ",a1a8 b2g7,2000,70,95,500,fork,https://lichess.org/bad00001,,",
                record("A0001", 2000, "fork short", OPENINGS),
                REPEATED_MOVE_HYPHENATED_OPENING),
                "\"s1\"", "2026-11-01T07:57:40Z");

        try (var application = start(database(), List.of())) {
            PuzzleCorpus corpus = application.getBean(PuzzleCorpus.class);
            PuzzleLibrary library = application.getBean(PuzzleLibrary.class);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            assertThat(lichess.heads).hasValue(0);
            assertThat(lichess.gets).hasValue(0);

            assertThat(corpus.startImport(PuzzleLibraryFilter.WHOLE)).isEqualTo(PuzzleCorpus.StartResult.NO_UPDATE_AVAILABLE);
            PuzzleCorpus.UpdateCheckResult check = corpus.checkForUpdate();
            assertThat(check.outcome()).isEqualTo(PuzzleCorpus.UpdateCheckOutcome.CHECKED);
            assertThat(check.check().updateAvailable()).isTrue();
            assertThat(check.check().remoteSnapshotDate()).hasToString("2026-11-01");
            assertThat(lichess.heads).hasValue(1);
            assertThat(lichess.gets).hasValue(0);

            assertThat(corpus.startImport(PuzzleLibraryFilter.WHOLE)).isEqualTo(PuzzleCorpus.StartResult.STARTED);
            PuzzleCorpus.ImportProgress first = awaitStopped(corpus);
            assertThat(first.phase()).isEqualTo(PuzzleCorpus.Phase.VERIFIED);
            assertThat(first.processedRecords()).isEqualTo(9);
            assertThat(first.insertedPuzzles()).isEqualTo(5);
            assertThat(first.unchangedPuzzles()).isEqualTo(1);
            assertThat(first.conflictingRecords()).isEqualTo(1);
            assertThat(first.rejectedRecords()).isEqualTo(2);
            // The snapshot is kept, so the filter can change without another download.
            assertThat(first.sourceDeleted()).isFalse();
            assertThat(corpusFiles()).hasSize(1);
            assertThat(corpus.status().fileKept()).isTrue();

            PuzzleCorpus.Status status = corpus.status();
            // Six accepted records plus the conflicting built-in, which stays present and unchanged.
            assertThat(status.stored().recordCount()).isEqualTo(7);
            assertThat(status.stored().snapshotDate()).hasToString("2026-11-01");
            assertThat(status.stored().downloadChecksum()).hasSize(64);
            assertThat(status.stored().sourceUrl()).isEqualTo(lichess.url());
            assertThat(status.lastCheck().updateAvailable()).isFalse();
            assertThat(status.issues())
                    .extracting(PuzzleCorpus.Issue::externalId, PuzzleCorpus.Issue::reason)
                    .containsExactly(
                            org.assertj.core.groups.Tuple.tuple("xrHJJ", "immutable_conflict"),
                            org.assertj.core.groups.Tuple.tuple("BAD01", "illegal_move_line"),
                            org.assertj.core.groups.Tuple.tuple("A0001", "duplicate_id"));

            PuzzleLibrary.Puzzle conflicted = library.puzzle(
                    "lichess-puzzle-database", "xrHJJ").orElseThrow();
            assertThat(conflicted.sourceFen()).startsWith("r2q1rk1");
            assertThat(library.puzzle("lichess-puzzle-database", "A0001").orElseThrow()
                    .snapshotDate()).hasToString("2026-11-01");
            assertThat(count(jdbc, "SELECT COUNT(*) FROM training_puzzle WHERE external_id = 'A0001'"))
                    .isEqualTo(1);
            assertThat(library.puzzle("lichess-puzzle-database", "BAD01")).isEmpty();

            Set<String> leonardis = new HashSet<>();
            for (int index = 0; index < 50; index++) {
                leonardis.add(library.randomPuzzle(new PuzzleLibrary.Category(
                        PuzzleLibrary.CategoryKind.OPENING_VARIATION, LEONARDIS))
                        .orElseThrow().externalId());
            }
            assertThat(leonardis).isSubsetOf("A0001", "A0002");
            assertThat(library.randomPuzzle()).isPresent();
            PuzzleLibrary.Puzzle caroKann = library.randomPuzzle(new PuzzleLibrary.Category(
                    PuzzleLibrary.CategoryKind.OPENING_FAMILY, "Caro-Kann_Defense")).orElseThrow();
            assertThat(caroKann.externalId()).isEqualTo("H0001");
            assertThat(caroKann.solutionMoves()).containsExactly(
                    "f8e8", "e1f1", "g4h3", "d5g2", "e8e1", "f1e1", "h3g2");
            assertThat(library.randomPuzzle(new PuzzleLibrary.Category(
                    PuzzleLibrary.CategoryKind.THEME, "notATheme"))).isEmpty();

            assertThat(corpus.startImport(PuzzleLibraryFilter.WHOLE)).isEqualTo(PuzzleCorpus.StartResult.NO_UPDATE_AVAILABLE);

            lichess.publish(snapshot(
                    record("A0001", 1500, "pin short", ""),
                    record("A0002", 2010, "fork short", OPENINGS),
                    record("C0001", 1800, "skewer short", ""),
                    "A0003,5rk1/R4pp1/1p5p/3Q4/1PPp2q1/3P2P1/5P2/4nK2 w - - 0 34,"
                            + "f1e1 f8e8 e1f1 g4h3 d5g2 e8e1 f1e1 h3g2,2020,70,95,500,fork short,"
                            + "https://lichess.org/gameA0003,,"),
                    "\"s2\"", "2026-11-15T07:00:00Z");
            assertThat(corpus.checkForUpdate().check().updateAvailable()).isTrue();
            assertThat(corpus.startImport(PuzzleLibraryFilter.WHOLE)).isEqualTo(PuzzleCorpus.StartResult.STARTED);
            PuzzleCorpus.ImportProgress refreshed = awaitStopped(corpus);

            assertThat(refreshed.phase()).isEqualTo(PuzzleCorpus.Phase.VERIFIED);
            assertThat(refreshed.insertedPuzzles()).isEqualTo(1);
            assertThat(refreshed.updatedPuzzles()).isEqualTo(1);
            assertThat(refreshed.unchangedPuzzles()).isEqualTo(1);
            assertThat(refreshed.conflictingRecords()).isEqualTo(1);
            assertThat(refreshed.removedPuzzles()).isEqualTo(2);
            // lDWH9 and xrHJJ are missing but referenced by the guided course.
            assertThat(refreshed.retainedPuzzles()).isEqualTo(2);
            assertThat(corpus.status().stored().recordCount()).isEqualTo(4);
            assertThat(corpus.status().stored().snapshotDate()).hasToString("2026-11-15");

            PuzzleLibrary.Puzzle conflictedCorpusPuzzle = library.puzzle(
                    "lichess-puzzle-database", "A0003").orElseThrow();
            assertThat(conflictedCorpusPuzzle.sourceFen()).isEqualTo(FEN);
            assertThat(conflictedCorpusPuzzle.snapshotDate()).hasToString("2026-11-15");
            assertThat(corpus.status().issues())
                    .extracting(PuzzleCorpus.Issue::externalId, PuzzleCorpus.Issue::reason)
                    .containsExactly(org.assertj.core.groups.Tuple.tuple("A0003", "immutable_conflict"));
            assertThat(library.puzzle("lichess-puzzle-database", "A0004")).isEmpty();
            assertThat(library.randomPuzzle(new PuzzleLibrary.Category(
                    PuzzleLibrary.CategoryKind.OPENING_FAMILY, "Caro-Kann_Defense"))).isEmpty();
            PuzzleLibrary.Puzzle retained = library.puzzle(
                    "lichess-puzzle-database", "lDWH9").orElseThrow();
            assertThat(library.exercisePuzzle(
                    METHOD_KEY, 2, "intermezzo-after-queen-capture")
                    .orElseThrow().id()).isEqualTo(retained.id());
            PuzzleLibrary.Puzzle updated = library.puzzle(
                    "lichess-puzzle-database", "A0001").orElseThrow();
            assertThat(updated.rating()).isEqualTo(1500);
            assertThat(updated.themes()).containsExactly("pin", "short");
            for (int index = 0; index < 20; index++) {
                assertThat(library.randomPuzzle(new PuzzleLibrary.Category(
                        PuzzleLibrary.CategoryKind.OPENING_VARIATION, LEONARDIS))
                        .orElseThrow().externalId()).isEqualTo("A0002");
            }
            assertThat(count(jdbc, """
                    SELECT COUNT(*) FROM training_puzzle_category_member m
                    JOIN training_puzzle_category c ON c.id = m.category_id
                    JOIN training_puzzle p ON p.id = m.puzzle_id
                    WHERE c.kind = 'theme' AND c.classification_key = 'fork'
                      AND p.external_id GLOB '[AC]0*'
                    """)).isEqualTo(2); // A0002, and conflicting A0003 keeps its stored observation
            assertThat(count(jdbc, """
                    SELECT COUNT(*) FROM training_puzzle_category_member m
                    LEFT JOIN training_puzzle_current c ON c.puzzle_id = m.puzzle_id
                    WHERE c.puzzle_id IS NULL
                    """)).isZero();
            assertThat(lichess.heads).hasValue(2);
            assertThat(lichess.gets).hasValue(2);
            // Only the newest verified snapshot is kept.
            assertThat(corpusFiles()).hasSize(1);
        }
    }

    @Test
    void keepsAttemptedAndClassifiedPuzzlesThatARefreshNoLongerContains() throws Exception {
        lichess.publish(snapshot(
                record("A0001", 2000, "fork short", OPENINGS),
                record("A0002", 2010, "fork short", "Caro-Kann_Defense"),
                record("A0003", 2020, "fork short", "")),
                "\"s1\"", "2026-11-01T07:57:40Z");

        try (var application = start(database(), List.of())) {
            PuzzleCorpus corpus = application.getBean(PuzzleCorpus.class);
            PuzzleLibrary library = application.getBean(PuzzleLibrary.class);
            PuzzleTraining training = application.getBean(PuzzleTraining.class);
            assertThat(corpus.checkForUpdate().check().updateAvailable()).isTrue();
            assertThat(corpus.startImport(PuzzleLibraryFilter.WHOLE)).isEqualTo(PuzzleCorpus.StartResult.STARTED);
            assertThat(awaitStopped(corpus).phase()).isEqualTo(PuzzleCorpus.Phase.VERIFIED);

            // An unfinished attempt on A0001; A0002 classified through Show solution.
            PuzzleTraining.Attempt unfinished = training.startInCategory("owner-id",
                    new PuzzleLibrary.Category(PuzzleLibrary.CategoryKind.OPENING_VARIATION, LEONARDIS))
                    .orElseThrow();
            assertThat(unfinished.externalId()).isEqualTo("A0001");
            PuzzleTraining.Attempt classified = training.startInCategory("other-id",
                    new PuzzleLibrary.Category(
                            PuzzleLibrary.CategoryKind.OPENING_FAMILY, "Caro-Kann_Defense"))
                    .orElseThrow();
            assertThat(classified.externalId()).isEqualTo("A0002");
            training.reveal("other-id", classified.attemptId());

            assertThat(themeCount(library, "fork")).isEqualTo(3 + builtInMembers(application, "fork"));

            lichess.publish(snapshot(record("A0004", 2030, "anastasiaMate fork short", "")),
                    "\"s2\"", "2026-11-15T07:00:00Z");
            assertThat(corpus.checkForUpdate().check().updateAvailable()).isTrue();
            assertThat(corpus.startImport(PuzzleLibraryFilter.WHOLE)).isEqualTo(PuzzleCorpus.StartResult.STARTED);
            PuzzleCorpus.ImportProgress refreshed = awaitStopped(corpus);

            assertThat(refreshed.phase()).isEqualTo(PuzzleCorpus.Phase.VERIFIED);
            assertThat(refreshed.removedPuzzles()).isEqualTo(1);
            assertThat(refreshed.retainedPuzzles()).isEqualTo(2);
            assertThat(library.puzzle("lichess-puzzle-database", "A0001")).isPresent();
            assertThat(library.puzzle("lichess-puzzle-database", "A0002")).isPresent();
            assertThat(library.puzzle("lichess-puzzle-database", "A0003")).isEmpty();
            assertThat(training.performance("other-id", classified.puzzleId()))
                    .contains(new PuzzleTraining.Performance(
                            PuzzleTraining.TrainingList.HARD_TO_SOLVE, 0, 0));
            // Counts are refreshed after the import: A0003 left, A0004 arrived, and the retained
            // A0001 and A0002 keep their categories.
            assertThat(themeCount(library, "anastasiaMate"))
                    .isEqualTo(1 + builtInMembers(application, "anastasiaMate"));
            assertThat(themeCount(library, "fork")).isEqualTo(3 + builtInMembers(application, "fork"));
        }
    }

    @Test
    void resumesAnInterruptedDownloadWithARangeRequest() throws Exception {
        List<String> rows = new ArrayList<>();
        for (int index = 0; index < 200; index++) {
            rows.add(record("D%04d".formatted(index), 1500 + index, "fork short", ""));
        }
        lichess.publish(snapshot(rows.toArray(String[]::new)), "\"r1\"", "2026-11-01T07:57:40Z");
        lichess.truncateNextGet.set(true);

        try (var application = start(database(), List.of())) {
            PuzzleCorpus corpus = application.getBean(PuzzleCorpus.class);
            corpus.checkForUpdate();
            assertThat(corpus.startImport(PuzzleLibraryFilter.WHOLE)).isEqualTo(PuzzleCorpus.StartResult.STARTED);
            PuzzleCorpus.ImportProgress paused = awaitStopped(corpus);
            assertThat(paused.phase()).isEqualTo(PuzzleCorpus.Phase.PAUSED);
            assertThat(paused.failureCode()).isEqualTo("download_failed");
            assertThat(paused.downloadedBytes()).isPositive().isLessThan(paused.sourceBytes());
            assertThat(corpusFiles()).hasSize(1);

            assertThat(corpus.startImport(PuzzleLibraryFilter.WHOLE)).isEqualTo(PuzzleCorpus.StartResult.RESUMED);
            PuzzleCorpus.ImportProgress verified = awaitStopped(corpus);
            assertThat(verified.phase()).isEqualTo(PuzzleCorpus.Phase.VERIFIED);
            assertThat(verified.insertedPuzzles()).isEqualTo(200);
            assertThat(lichess.ranges).containsExactly("bytes=" + paused.downloadedBytes() + "-");
            assertThat(corpusFiles()).hasSize(1);
        }
    }

    @Test
    void resumesAnImportInterruptedByShutdownWithoutDuplicates() throws Exception {
        int total = 3_000;
        List<String> rows = new ArrayList<>();
        for (int index = 0; index < total; index++) {
            rows.add(record("R%04d".formatted(index), 1500, "fork short", ""));
        }
        lichess.publish(snapshot(rows.toArray(String[]::new)), "\"i1\"", "2026-11-01T07:57:40Z");
        Path database = database();
        List<String> smallChunks = List.of("--chess-tweek.puzzle-corpus.chunk-records=1");

        long interruptedAt;
        try (var application = start(database, smallChunks)) {
            PuzzleCorpus corpus = application.getBean(PuzzleCorpus.class);
            corpus.checkForUpdate();
            corpus.startImport(PuzzleLibraryFilter.WHOLE);
            long deadline = System.nanoTime() + Duration.ofSeconds(60).toNanos();
            while (progress(corpus).processedRecords() < 10) {
                assertThat(System.nanoTime()).isLessThan(deadline);
                Thread.sleep(2);
            }
        }

        try (var application = start(database, List.of())) {
            PuzzleCorpus corpus = application.getBean(PuzzleCorpus.class);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            PuzzleCorpus.ImportProgress paused = progress(corpus);
            assertThat(paused.phase()).isEqualTo(PuzzleCorpus.Phase.PAUSED);
            assertThat(paused.failureCode()).isEqualTo("interrupted");
            interruptedAt = paused.processedRecords();
            assertThat(interruptedAt).isPositive().isLessThan(total);
            assertThat(corpusFiles()).hasSize(1);

            assertThat(corpus.startImport(PuzzleLibraryFilter.WHOLE)).isEqualTo(PuzzleCorpus.StartResult.RESUMED);
            PuzzleCorpus.ImportProgress verified = awaitStopped(corpus);
            assertThat(verified.phase()).isEqualTo(PuzzleCorpus.Phase.VERIFIED);
            assertThat(verified.processedRecords()).isEqualTo(total);
            assertThat(verified.insertedPuzzles()).isEqualTo(total);
            assertThat(corpus.status().stored().recordCount()).isEqualTo(total);
            assertThat(count(jdbc,
                    "SELECT COUNT(*) FROM training_puzzle WHERE external_id GLOB 'R[0-9]*'"))
                    .isEqualTo(total);
            assertThat(lichess.gets).hasValue(1);
        }
    }

    @Test
    void failsSafelyWhenTheSnapshotChangesBeforeDownload() throws Exception {
        lichess.publish(snapshot(record("S0001", 1500, "fork", "")), "\"c1\"", "2026-11-01T07:57:40Z");
        try (var application = start(database(), List.of())) {
            PuzzleCorpus corpus = application.getBean(PuzzleCorpus.class);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            corpus.checkForUpdate();
            lichess.publish(snapshot(record("S0002", 1500, "fork", "")), "\"c2\"", "2026-11-02T07:57:40Z");

            assertThat(corpus.startImport(PuzzleLibraryFilter.WHOLE)).isEqualTo(PuzzleCorpus.StartResult.STARTED);
            PuzzleCorpus.ImportProgress failed = awaitStopped(corpus);
            assertThat(failed.phase()).isEqualTo(PuzzleCorpus.Phase.FAILED);
            assertThat(failed.failureCode()).isEqualTo("source_changed");
            assertThat(corpusFiles()).isEmpty();
            assertThat(corpus.status().stored()).isNull();
            assertThat(count(jdbc, "SELECT COUNT(*) FROM training_puzzle WHERE external_id LIKE 'S000%'"))
                    .isZero();
        }
    }

    @Test
    void refusesToStartWithoutDiskSpaceAndNeverDownloads() throws Exception {
        lichess.publish(snapshot(record("S0001", 1500, "fork", "")), "\"d1\"", "2026-11-01T07:57:40Z");
        try (var application = start(database(),
                List.of("--chess-tweek.puzzle-corpus.required-free-bytes=" + Long.MAX_VALUE / 4))) {
            PuzzleCorpus corpus = application.getBean(PuzzleCorpus.class);
            corpus.checkForUpdate();
            assertThat(corpus.startImport(PuzzleLibraryFilter.WHOLE)).isEqualTo(PuzzleCorpus.StartResult.INSUFFICIENT_DISK);
            assertThat(corpus.status().latestImport()).isNull();
        }
        assertThat(lichess.gets).hasValue(0);
    }

    @Test
    void compactsTheDatabaseInTheBackgroundAndKeepsItsData() throws Exception {
        try (var application = start(database(), List.of())) {
            PuzzleCorpus corpus = application.getBean(PuzzleCorpus.class);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            int puzzles = count(jdbc, "SELECT COUNT(*) FROM training_puzzle");
            jdbc.execute("CREATE TABLE filler (value BLOB)");
            jdbc.update("INSERT INTO filler (value) VALUES (zeroblob(4000000))");
            jdbc.execute("DROP TABLE filler");
            PuzzleCorpus.Status before = corpus.status();
            assertThat(before.compaction()).isNull();
            assertThat(before.storage().reclaimableBytes()).isGreaterThan(3_900_000);
            assertThat(before.storage().compactFreeBytes()).isEqualTo(
                    2 * (before.storage().databaseBytes() - before.storage().reclaimableBytes()));

            assertThat(corpus.compactDatabase()).isEqualTo(PuzzleCorpus.CompactResult.STARTED);
            PuzzleCorpus.Compaction done = awaitCompacted(corpus);

            assertThat(done.phase()).isEqualTo(PuzzleCorpus.CompactionPhase.COMPACTED);
            assertThat(done.bytesBefore()).isEqualTo(before.storage().databaseBytes());
            assertThat(done.bytesAfter()).isLessThan(done.bytesBefore() - 3_900_000);
            assertThat(corpus.status().storage().reclaimableBytes()).isZero();
            assertThat(count(jdbc, "SELECT COUNT(*) FROM training_puzzle")).isEqualTo(puzzles);
        }
    }

    @Test
    void anImportAndACompactionNeverOverlap() throws Exception {
        lichess.publish(snapshot(record("S0001", 1500, "fork", "")), "\"d1\"", "2026-11-01T07:57:40Z");
        try (var application = start(database(), List.of())) {
            PuzzleCorpus corpus = application.getBean(PuzzleCorpus.class);
            MaintenanceLock maintenance = application.getBean(MaintenanceLock.class);
            corpus.checkForUpdate();

            // Holding the maintenance turn keeps each job from finishing while the other is asked for.
            maintenance.run(() -> {
                assertThat(corpus.compactDatabase()).isEqualTo(PuzzleCorpus.CompactResult.STARTED);
                assertThat(corpus.compactDatabase()).isEqualTo(PuzzleCorpus.CompactResult.ALREADY_RUNNING);
                assertThat(corpus.startImport(PuzzleLibraryFilter.WHOLE)).isEqualTo(PuzzleCorpus.StartResult.COMPACTING);
            });
            assertThat(awaitCompacted(corpus).phase()).isEqualTo(PuzzleCorpus.CompactionPhase.COMPACTED);

            maintenance.run(() -> {
                assertThat(corpus.startImport(PuzzleLibraryFilter.WHOLE)).isEqualTo(PuzzleCorpus.StartResult.STARTED);
                assertThat(corpus.compactDatabase()).isEqualTo(PuzzleCorpus.CompactResult.IMPORT_RUNNING);
            });
            assertThat(awaitStopped(corpus).phase()).isEqualTo(PuzzleCorpus.Phase.VERIFIED);
        }
    }

    @Test
    void waitsForAFilterThenStoresOnlyThePuzzlesItAcceptsAndChangesItWithoutDownloadingAgain() throws Exception {
        lichess.publish(snapshot(
                record("A1399", 1399, "fork short", ""),
                record("A1400", 1400, "fork pin skewer discoveredAttack short", ""),
                record("A1500", 1500, "fork short", "Caro-Kann_Defense"),
                record("A1799", 1799, "fork short", ""),
                record("A1800", 1800, "fork short", ""),
                // In range, but played too rarely for Standard quality.
                record("A1600", 1600, "fork short", "").replace(",95,500,", ",95,199,"),
                // Left out by its rating, so its illegal move is never an issue.
                "BAD01," + FEN + ",a1a8 b2g7,2500,70,95,500,fork,https://lichess.org/bad00001,,"),
                "\"f1\"", "2026-11-01T07:57:40Z");
        var range = new PuzzleLibraryFilter(1400, 1800, 90, 80, 200);

        try (var application = start(database(), List.of())) {
            PuzzleCorpus corpus = application.getBean(PuzzleCorpus.class);
            PuzzleLibrary library = application.getBean(PuzzleLibrary.class);
            PuzzleTraining training = application.getBean(PuzzleTraining.class);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            assertThat(corpus.status().filter()).isNull();
            assertThat(corpus.preview(range).puzzles()).isNull();
            corpus.checkForUpdate();

            // Nothing was ever chosen: the import stops after the download, so the choice has a preview.
            assertThat(corpus.startImport(null)).isEqualTo(PuzzleCorpus.StartResult.STARTED);
            PuzzleCorpus.ImportProgress waiting = awaitStopped(corpus);
            assertThat(waiting.phase()).isEqualTo(PuzzleCorpus.Phase.PAUSED);
            assertThat(waiting.failureCode()).isEqualTo("filter_needed");
            assertThat(waiting.processedRecords()).isZero();
            assertThat(corpus.startImport(null)).isEqualTo(PuzzleCorpus.StartResult.FILTER_NEEDED);
            PuzzleCorpus.Preview first = corpus.preview(range);
            assertThat(first.puzzles()).isEqualTo(3);
            assertThat(first.databaseBytes()).isPositive();
            assertThat(first.removedPuzzles()).isZero();

            // Computing fingerprints is slow, so it must be over before the last transaction, which marks the
            // import verified and holds the database's write lock.
            jdbc.execute("""
                    CREATE TRIGGER no_fingerprint_while_verifying BEFORE INSERT ON training_puzzle_family_fingerprint
                    WHEN EXISTS (SELECT 1 FROM training_puzzle_corpus_import WHERE state = 'verified')
                    BEGIN SELECT RAISE(ABORT, 'fingerprinted under the write lock'); END""");
            assertThat(corpus.startImport(range)).isEqualTo(PuzzleCorpus.StartResult.RESUMED);
            PuzzleCorpus.ImportProgress filtered = awaitStopped(corpus);
            jdbc.execute("DROP TRIGGER no_fingerprint_while_verifying");
            assertThat(count(jdbc, "SELECT COUNT(*) FROM training_puzzle_family_fingerprint f "
                    + "JOIN training_puzzle_current c ON c.puzzle_id = f.puzzle_id WHERE c.corpus_import_id IS NOT NULL"))
                    .isEqualTo(6);
            assertThat(filtered.phase()).isEqualTo(PuzzleCorpus.Phase.VERIFIED);
            assertThat(filtered.processedRecords()).isEqualTo(7);
            assertThat(filtered.insertedPuzzles()).isEqualTo(3);
            assertThat(filtered.filteredRecords()).isEqualTo(4);
            assertThat(filtered.rejectedRecords()).isZero();
            assertThat(corpus.status().filter()).isEqualTo(range);
            assertThat(corpusIds(jdbc)).containsExactly("A1400", "A1500", "A1799");
            assertThat(application.getBean(VariationPuzzles.class).packages("owner-id", "Caro-Kann Defense").orElseThrow()
                    .ratings()).isEqualTo(new PuzzleLibraryFilter.Range(1400, 1800));

            String otherFingerprints = "SELECT COUNT(*) FROM training_puzzle_family_fingerprint f "
                    + "WHERE motif <> 'fork' AND NOT EXISTS (SELECT 1 FROM training_puzzle_current c "
                    + "WHERE c.puzzle_id = f.puzzle_id)";
            long pinned = library.puzzle("lichess-puzzle-database", "A1400").orElseThrow().id();
            assertThat(count(jdbc, "SELECT COUNT(*) FROM training_puzzle_family_fingerprint "
                    + "WHERE motif <> 'fork' AND puzzle_id = " + pinned)).isEqualTo(3);

            // The owner tries one Puzzle that a narrower filter leaves out, and has places in packages.
            long tried = library.puzzle("lichess-puzzle-database", "A1500").orElseThrow().id();
            assertThat(training.startInCategory("owner-id", new PuzzleLibrary.Category(
                    PuzzleLibrary.CategoryKind.THEME, "fork"))).isPresent();
            jdbc.update("UPDATE training_puzzle_attempt SET puzzle_id = ?", tried);
            insertPlaces(jdbc);
            var narrower = new PuzzleLibraryFilter(1600, 1800, 90, 80, 200);
            PuzzleCorpus.Preview narrowing = corpus.preview(narrower);
            assertThat(narrowing.puzzles()).isEqualTo(1);
            assertThat(narrowing.removedPuzzles()).isEqualTo(1);
            assertThat(narrowing.keptForHistory()).isEqualTo(1);
            // The variation place and the one in the 1400-1599 band; the 1600-1799 band stays.
            assertThat(narrowing.placesReset()).isEqualTo(2);

            assertThat(corpus.startImport(narrower)).isEqualTo(PuzzleCorpus.StartResult.STARTED);
            PuzzleCorpus.ImportProgress narrowed = awaitStopped(corpus);
            assertThat(narrowed.phase()).isEqualTo(PuzzleCorpus.Phase.VERIFIED);
            assertThat(narrowed.removedPuzzles()).isEqualTo(1);
            assertThat(corpusIds(jdbc)).containsExactly("A1500", "A1799");
            // A removed Puzzle takes its fingerprints of every motif with it.
            assertThat(count(jdbc, otherFingerprints)).isZero();
            assertThat(count(jdbc, "SELECT COUNT(*) FROM training_puzzle_variation_progress")).isZero();
            assertThat(count(jdbc, "SELECT COUNT(*) FROM training_puzzle_attempt WHERE puzzle_id = " + tried)).isOne();
            assertThat(corpusFiles()).hasSize(1);

            // Widening needs the kept snapshot, not another download.
            assertThat(corpus.preview(PuzzleLibraryFilter.WHOLE).puzzles()).isEqualTo(7);
            assertThat(corpus.startImport(range)).isEqualTo(PuzzleCorpus.StartResult.STARTED);
            assertThat(awaitStopped(corpus).phase()).isEqualTo(PuzzleCorpus.Phase.VERIFIED);
            assertThat(corpusIds(jdbc)).containsExactly("A1400", "A1500", "A1799");
            assertThat(lichess.gets).hasValue(1);

            // A new snapshot uses the saved filter.
            lichess.publish(snapshot(record("B1300", 1300, "fork short", ""), record("B1450", 1450, "fork short", "")),
                    "\"f2\"", "2026-12-01T07:57:40Z");
            corpus.checkForUpdate();
            assertThat(corpus.startImport(null)).isEqualTo(PuzzleCorpus.StartResult.STARTED);
            assertThat(awaitStopped(corpus).phase()).isEqualTo(PuzzleCorpus.Phase.VERIFIED);
            assertThat(corpusIds(jdbc)).containsExactly("A1500", "B1450");
            assertThat(corpus.status().filter()).isEqualTo(range);
            assertThat(corpusFiles()).hasSize(1);
        }
    }

    @Test
    void aStopRightAfterTheFirstDownloadStillAsksForAFilterAndARefusedChoiceIsNotSaved() throws Exception {
        lichess.publish(snapshot(record("W0001", 1500, "fork short", "")), "\"w1\"", "2026-11-01T07:57:40Z");
        try (var application = start(database(), List.of())) {
            PuzzleCorpus corpus = application.getBean(PuzzleCorpus.class);
            corpus.checkForUpdate();
            corpus.startImport(null);
            assertThat(awaitStopped(corpus).failureCode()).isEqualTo("filter_needed");
            // As the database is when the app is killed before the import pauses.
            application.getBean(JdbcTemplate.class).update(
                    "UPDATE training_puzzle_corpus_import SET state = 'importing', failure_code = NULL");
        }
        try (var application = start(database(),
                List.of("--chess-tweek.puzzle-corpus.required-free-bytes=" + Long.MAX_VALUE / 4))) {
            PuzzleCorpus corpus = application.getBean(PuzzleCorpus.class);
            assertThat(progress(corpus).phase()).isEqualTo(PuzzleCorpus.Phase.PAUSED);
            assertThat(progress(corpus).failureCode()).isEqualTo("filter_needed");
            assertThat(corpus.startImport(PuzzleLibraryFilter.WHOLE))
                    .isEqualTo(PuzzleCorpus.StartResult.INSUFFICIENT_DISK);
            assertThat(corpus.startImport(null)).isEqualTo(PuzzleCorpus.StartResult.FILTER_NEEDED);
        }
    }

    @Test
    void aHalfDoneImportCanBeGivenAnotherFilterAndReusesItsDownload() throws Exception {
        int total = 3_000;
        List<String> rows = new ArrayList<>();
        for (int index = 0; index < total; index++) {
            rows.add(record("R%04d".formatted(index), index % 2 == 0 ? 1500 : 1900, "fork short", ""));
        }
        lichess.publish(snapshot(rows.toArray(String[]::new)), "\"m1\"", "2026-11-01T07:57:40Z");
        try (var application = start(database(), List.of("--chess-tweek.puzzle-corpus.chunk-records=1"))) {
            PuzzleCorpus corpus = application.getBean(PuzzleCorpus.class);
            corpus.checkForUpdate();
            corpus.startImport(PuzzleLibraryFilter.WHOLE);
            long deadline = System.nanoTime() + Duration.ofSeconds(60).toNanos();
            while (progress(corpus).processedRecords() < 10) {
                assertThat(System.nanoTime()).isLessThan(deadline);
                Thread.sleep(2);
            }
            corpus.cancelImport();
            assertThat(awaitStopped(corpus).failureCode()).isEqualTo("cancelled");
        }
        try (var application = start(database(), List.of())) {
            PuzzleCorpus corpus = application.getBean(PuzzleCorpus.class);
            assertThat(corpus.startImport(new PuzzleLibraryFilter(1800, 2000, 500, -100, 0)))
                    .isEqualTo(PuzzleCorpus.StartResult.STARTED);
            PuzzleCorpus.ImportProgress verified = awaitStopped(corpus);
            assertThat(verified.phase()).isEqualTo(PuzzleCorpus.Phase.VERIFIED);
            assertThat(verified.filteredRecords()).isEqualTo(total / 2);
            assertThat(verified.removedPuzzles()).isPositive();
            assertThat(corpusIds(application.getBean(JdbcTemplate.class))).hasSize(total / 2);
            assertThat(lichess.gets).hasValue(1);
            assertThat(corpusFiles()).hasSize(1);
        }
    }

    @Test
    void aNewLevelStoresTheLibraryAgainFromTheKeptFileAndMovesThePlaces() throws Exception {
        lichess.publish(snapshot(
                record("L1399", 1399, "fork short", ""), record("L1400", 1400, "fork short", ""),
                record("L1500", 1500, "fork short", ""), record("L1649", 1649, "fork short", ""),
                record("L1699", 1699, "fork short", ""), record("L1700", 1700, "fork short", "")),
                "\"l1\"", "2026-11-01T07:57:40Z");
        try (var application = start(database(), List.of())) {
            PuzzleCorpus corpus = application.getBean(PuzzleCorpus.class);
            PuzzleLevel level = application.getBean(PuzzleLevel.class);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);

            // Opening the app downloads the first library for the rating, at Standard quality.
            level.ratingRead(1690);
            assertThat(lichess.gets).hasValue(0);
            level.prepare();
            awaitStarter(corpus);
            level.prepare();
            assertThat(awaitStopped(corpus).phase()).isEqualTo(PuzzleCorpus.Phase.VERIFIED);
            assertThat(corpus.status().filter()).isEqualTo(new PuzzleLibraryFilter(1400, 1700, 90, 80, 200));
            assertThat(corpusIds(jdbc)).containsExactly("L1400", "L1500", "L1649", "L1699");

            for (int band : new int[] {1400, 1600}) {
                insertForkPlace(jdbc, band);
            }
            assertThat(corpus.preview(new PuzzleLibraryFilter(1450, 1750, 90, 80, 200)).placesReset()).isZero();
            assertThat(corpus.preview(new PuzzleLibraryFilter(1600, 1900, 90, 80, 200)).placesReset()).isZero();
            // Another width is another set of packages.
            assertThat(corpus.preview(new PuzzleLibraryFilter(1450, 1850, 90, 80, 200)).placesReset()).isEqualTo(2);

            level.ratingRead(1450);
            assertThat(corpus.status().filter()).isEqualTo(new PuzzleLibraryFilter(1400, 1700, 90, 80, 200));
            level.ratingRead(1700);
            assertThat(awaitStopped(corpus).phase()).isEqualTo(PuzzleCorpus.Phase.VERIFIED);
            assertThat(corpusIds(jdbc)).containsExactly("L1400", "L1500", "L1649", "L1699", "L1700");
            assertThat(level.state().waiting()).isFalse();
            assertThat(lichess.gets).hasValue(1);

            level.chooseRating(1520);
            assertThat(awaitStopped(corpus).phase()).isEqualTo(PuzzleCorpus.Phase.VERIFIED);
            assertThat(corpusIds(jdbc))
                    .containsExactly("L1399", "L1400", "L1500", "L1649", "L1699", "L1700");
            assertThat(forkCount(jdbc)).isEqualTo(3);

            // Between stored ratings the app only switches: no import, and nothing is removed.
            long imports = corpus.status().latestImport().importId();
            level.chooseRating(1700);
            awaitReady(level);
            assertThat(forkCount(jdbc)).isEqualTo(4);
            level.chooseRating(1520);
            awaitReady(level);
            assertThat(forkCount(jdbc)).isEqualTo(3);
            assertThat(corpus.status().latestImport().importId()).isEqualTo(imports);
            assertThat(corpusIds(jdbc)).hasSize(6);

            assertThat(level.unused()).containsExactly(new PuzzleLibraryFilter.Range(1550, 1750));
            assertThat(level.countUnused().puzzles()).isEqualTo(3);
            assertThat(level.removeUnused()).isEqualTo(PuzzleCorpus.StartResult.STARTED);
            assertThat(awaitStopped(corpus).phase()).isEqualTo(PuzzleCorpus.Phase.VERIFIED);
            assertThat(corpusIds(jdbc)).containsExactly("L1399", "L1400", "L1500");
            assertThat(level.unused()).isEmpty();
            assertThat(lichess.gets).hasValue(1);
            long deadline = System.nanoTime() + Duration.ofSeconds(60).toNanos();
            while (corpus.status().compaction() == null || corpus.status().compaction().finishedAt() == null) {
                assertThat(System.nanoTime()).isLessThan(deadline);
                Thread.sleep(20);
            }
            assertThat(corpus.status().compaction().phase()).isEqualTo(PuzzleCorpus.CompactionPhase.COMPACTED);
        }
        try (var application = start(database(), List.of())) {
            PuzzleLevel.State kept = application.getBean(PuzzleLevel.class).state();
            assertThat(kept.rating()).isEqualTo(1520);
            assertThat(kept.source()).isEqualTo(PuzzleLevel.Source.OWNER);
            assertThat(kept.lichess().best()).isEqualTo(1700);
        }
    }

    @Test
    void aFeatureWithItsOwnRatingGetsItsPuzzlesAndNoOtherFeatureDoes() throws Exception {
        List<String> records = new ArrayList<>();
        for (int number = 0; number < 12; number++) {
            records.add(record("L11" + (10 + number), 1110 + number, "fork opening short", "London_System"));
            records.add(record("L15" + (10 + number), 1510 + number, "fork opening short", "London_System"));
        }
        lichess.publish(snapshot(records.toArray(String[]::new)), "\"g1\"", "2026-11-01T07:57:40Z");
        try (var application = start(database(), List.of())) {
            PuzzleCorpus corpus = application.getBean(PuzzleCorpus.class);
            PuzzleLevel level = application.getBean(PuzzleLevel.class);
            PuzzleTraining training = application.getBean(PuzzleTraining.class);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            level.prepare();
            awaitStarter(corpus);
            level.prepare();
            assertThat(awaitStopped(corpus).phase()).isEqualTo(PuzzleCorpus.Phase.VERIFIED);
            assertThat(corpusIds(jdbc)).hasSize(12);
            assertThat(variationRatings(jdbc)).containsExactly(1510, 1521);

            level.chooseFeatureRating(PuzzleFeature.VARIATION_PUZZLES, 1350);
            assertThat(awaitStopped(corpus).phase()).isEqualTo(PuzzleCorpus.Phase.VERIFIED);
            assertThat(corpusIds(jdbc)).hasSize(24);
            assertThat(lichess.gets).hasValue(1);
            // Only the ratings the library lacked.
            assertThat(corpus.status().filter().extra()).containsExactly(new PuzzleLibraryFilter.Range(1100, 1250));
            assertThat(level.features()).contains(
                    new PuzzleLevel.FeatureRating(PuzzleFeature.VARIATION_PUZZLES, 1350,
                            new PuzzleLibraryFilter.Range(1100, 1400), false),
                    new PuzzleLevel.FeatureRating(PuzzleFeature.PUZZLES, null,
                            new PuzzleLibraryFilter.Range(1250, 1550), false));
            assertThat(variationRatings(jdbc)).containsExactly(1110, 1121);

            // The Puzzles pages neither count nor serve the easier ones, nor a built-in one outside their range.
            assertThat(forkCount(jdbc)).isEqualTo(12);
            for (int round = 0; round < 40; round++) {
                PuzzleTraining.Attempt random = training.startRandom("owner-id").orElseThrow();
                assertThat(ratingOf(jdbc, random.puzzleId())).isBetween(1250, 1549);
            }

            // Its own rating for the Puzzles pages turns that around.
            level.chooseFeatureRating(PuzzleFeature.PUZZLES, 1350);
            awaitReady(level);
            for (int round = 0; round < 10; round++) {
                PuzzleTraining.Attempt random = training.startRandom("owner-id").orElseThrow();
                assertThat(ratingOf(jdbc, random.puzzleId())).isBetween(1100, 1399);
            }

            level.chooseFeatureRating(PuzzleFeature.PUZZLES, null);
            awaitReady(level);
            level.chooseFeatureRating(PuzzleFeature.VARIATION_PUZZLES, null);
            awaitReady(level);
            assertThat(corpusIds(jdbc)).hasSize(24);
            assertThat(level.unused()).containsExactly(new PuzzleLibraryFilter.Range(1100, 1250));
            assertThat(variationRatings(jdbc)).containsExactly(1510, 1521);
        }
    }

    private static void awaitReady(PuzzleLevel level) throws InterruptedException {
        long deadline = System.nanoTime() + Duration.ofSeconds(60).toNanos();
        while (level.state().waiting() || level.features().stream().anyMatch(PuzzleLevel.FeatureRating::waiting)) {
            assertThat(System.nanoTime()).isLessThan(deadline);
            Thread.sleep(20);
        }
    }

    /** The lowest and the highest rating in the packages of Study this variation. */
    private static List<Integer> variationRatings(JdbcTemplate jdbc) {
        return jdbc.queryForObject("SELECT MIN(rating), MAX(rating) FROM training_puzzle_variation_member",
                (row, number) -> List.of(row.getInt(1), row.getInt(2)));
    }

    private static int forkCount(JdbcTemplate jdbc) {
        return jdbc.queryForObject("""
                SELECT puzzle_count FROM training_puzzle_category
                WHERE kind = 'theme' AND classification_key = 'fork'
                """, Integer.class);
    }

    private static int ratingOf(JdbcTemplate jdbc, long puzzleId) {
        return jdbc.queryForObject(
                "SELECT rating FROM training_puzzle_current WHERE puzzle_id = ?", Integer.class, puzzleId);
    }

    private static void insertForkPlace(JdbcTemplate jdbc, int band) {
        jdbc.update("""
                INSERT INTO training_puzzle_family_progress (
                    account_id, motif, family_key, band, last_pieces, last_plies, last_rating,
                    last_puzzle_id, presented, updated_at_ms)
                VALUES ('owner-id', 'fork', 'knight', ?, 12, 3, ?, 1, 1, 0)
                """, band, band);
    }

    @Test
    void theStarterPackWorksWithoutTheInternetAndGivesWayToTheFirstDownload() throws Exception {
        try (var application = start(database(), List.of())) {
            PuzzleCorpus corpus = application.getBean(PuzzleCorpus.class);
            PuzzleLevel level = application.getBean(PuzzleLevel.class);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            level.prepare();
            awaitStarter(corpus);

            PuzzleCorpus.Status status = corpus.status();
            assertThat(status.stored().importerVersion()).isEqualTo(PuzzleCorpus.STARTER_VERSION);
            assertThat(status.stored().recordCount()).isEqualTo(5_000);
            assertThat(status.latestImport()).isNull();
            assertThat(status.fileKept()).isFalse();
            assertThat(status.filter()).isEqualTo(new PuzzleLibraryFilter(1250, 1550, 90, 80, 200));
            // Every record of the pack passes the import's own checks and the filter.
            assertThat(jdbc.queryForObject("""
                    SELECT rejected_records + conflicting_records + filtered_records
                    FROM training_puzzle_corpus_import
                    """, Integer.class)).isZero();
            assertThat(corpusFiles()).isEmpty();
            // The features have puzzles at once.
            assertThat(jdbc.queryForList("SELECT DISTINCT motif FROM training_puzzle_family_package", String.class))
                    .contains("fork", "pin", "skewer", "discoveredAttack", "backRankMate");
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM training_puzzle_variation_member", Integer.class))
                    .isPositive();
            assertThat(corpus.installStarter()).isFalse();

            // A puzzle the owner attempted stays when the full library does not hold it.
            String attempted = corpusIds(jdbc).getFirst();
            assertThat(jdbc.update("""
                    INSERT INTO training_puzzle_attempt (
                        account_id, puzzle_id, entry, status, next_ply, wrong_moves, hint_used,
                        revealed, fast_limit_ms, started_at_ms)
                    SELECT 'owner-id', id, 'random', 'active', 0, 0, 0, 0, 30000, 0
                    FROM training_puzzle WHERE external_id = ?
                    """, attempted)).isOne();
            lichess.publish(snapshot(record("L1500", 1500, "fork short", "")), "\"f1\"", "2026-12-01T07:57:40Z");
            level.prepare();
            assertThat(awaitStopped(corpus).phase()).isEqualTo(PuzzleCorpus.Phase.VERIFIED);
            assertThat(corpus.status().stored().recordCount()).isEqualTo(1);
            assertThat(corpusIds(jdbc)).containsExactlyInAnyOrder("L1500", attempted);
        }
    }

    private static void awaitStarter(PuzzleCorpus corpus) throws InterruptedException {
        long deadline = System.nanoTime() + Duration.ofSeconds(60).toNanos();
        while (corpus.status().stored() == null || corpus.status().latestImport() != null) {
            assertThat(System.nanoTime()).isLessThan(deadline);
            Thread.sleep(20);
        }
    }

    @Test
    void aWoodpeckerSetKeepsItsPuzzlesWhenTheLibraryNoLongerHoldsTheirRatings() throws Exception {
        lichess.publish(snapshot(
                record("W1400", 1400, "fork short", ""), record("W1449", 1449, "fork short", ""),
                record("W1450", 1450, "fork short", ""), record("W2000", 2000, "fork short", "")),
                "\"w1\"", "2026-11-01T07:57:40Z");
        try (var application = start(database(), List.of())) {
            PuzzleCorpus corpus = application.getBean(PuzzleCorpus.class);
            PuzzleLevel level = application.getBean(PuzzleLevel.class);
            Woodpecker woodpecker = application.getBean(Woodpecker.class);
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            level.ratingRead(1690);
            level.prepare();
            awaitStarter(corpus);
            assertThat(woodpecker.create("owner-id", Woodpecker.Kind.MIXED))
                    .isEqualTo(Woodpecker.CreateOutcome.LIBRARY_NOT_READY);
            level.prepare();
            assertThat(awaitStopped(corpus).phase()).isEqualTo(PuzzleCorpus.Phase.VERIFIED);
            assertThat(woodpecker.create("owner-id", Woodpecker.Kind.MIXED))
                    .isEqualTo(Woodpecker.CreateOutcome.CREATED);
            String members = "SELECT p.external_id FROM training_woodpecker_puzzle w"
                    + " JOIN training_puzzle p ON p.id = w.puzzle_id ORDER BY w.position";
            // A built-in Puzzle can have these ratings too.
            List<String> picked = jdbc.queryForList(members, String.class);
            assertThat(picked).contains("W1400", "W1449").doesNotContain("W1450", "W2000");

            level.chooseRating(2000);
            assertThat(awaitStopped(corpus).phase()).isEqualTo(PuzzleCorpus.Phase.VERIFIED);
            assertThat(level.removeUnused()).isEqualTo(PuzzleCorpus.StartResult.STARTED);
            assertThat(awaitStopped(corpus).phase()).isEqualTo(PuzzleCorpus.Phase.VERIFIED);

            assertThat(corpusIds(jdbc)).containsExactly("W1400", "W1449", "W2000");
            Woodpecker.SetEntry set = woodpecker.overview("owner-id").kinds().getFirst().current();
            assertThat(set.size()).isEqualTo(picked.size());
            assertThat(jdbc.queryForList(members, String.class)).isEqualTo(picked);
            assertThat(woodpecker.open("owner-id", set.id()).outcome()).isEqualTo(Woodpecker.OpenOutcome.OPENED);

            // Its own rating brings only its 50 points, not a whole level. While the database is
            // compacted after the removal, no import can start.
            awaitCompacted(corpus);
            level.chooseFeatureRating(PuzzleFeature.WOODPECKER, 1700);
            assertThat(awaitStopped(corpus).phase()).isEqualTo(PuzzleCorpus.Phase.VERIFIED);
            assertThat(corpus.status().filter().extra()).containsExactly(new PuzzleLibraryFilter.Range(1450, 1500));
            assertThat(corpusIds(jdbc)).containsExactly("W1400", "W1449", "W1450", "W2000");
        }
    }

    /** One variation place, and one in each of the 1400-1599 and 1600-1799 bands. */
    private static void insertPlaces(JdbcTemplate jdbc) {
        jdbc.update("""
                INSERT INTO training_puzzle_variation_progress (
                    account_id, category_id, phase, last_rating, last_puzzle_id, presented, updated_at_ms)
                SELECT 'owner-id', id, 'opening', 1500, 1, 1, 0 FROM training_puzzle_category LIMIT 1
                """);
        for (int band : new int[] {1400, 1600}) {
            insertForkPlace(jdbc, band);
        }
    }

    private static List<String> corpusIds(JdbcTemplate jdbc) {
        return jdbc.queryForList("""
                SELECT p.external_id FROM training_puzzle p
                JOIN training_puzzle_current c ON c.puzzle_id = p.id
                WHERE c.corpus_import_id IS NOT NULL
                  AND p.external_id NOT IN ('lDWH9', 'xrHJJ', 't2mmB') ORDER BY 1
                """, String.class);
    }

    @Test
    void selectsRandomAndCategoryPuzzlesWithIndexSeeksOnly() {
        try (var application = start(database(), List.of())) {
            JdbcTemplate jdbc = application.getBean(JdbcTemplate.class);
            List<String> random = plan(jdbc, """
                    SELECT puzzle_id FROM training_puzzle_current
                    WHERE puzzle_id >= 5 ORDER BY puzzle_id LIMIT 1
                    """);
            List<String> randomBound = plan(jdbc,
                    "SELECT max(puzzle_id) FROM training_puzzle_current");
            List<String> category = plan(jdbc, """
                    SELECT puzzle_id FROM training_puzzle_category_member
                    WHERE category_id = 3 AND puzzle_id >= 5 ORDER BY puzzle_id LIMIT 1
                    """);
            List<String> categoryBound = plan(jdbc, """
                    SELECT max(puzzle_id) FROM training_puzzle_category_member
                    WHERE category_id = 3
                    """);
            List<String> removal = plan(jdbc, """
                    SELECT puzzle_id FROM training_puzzle_current
                    WHERE (corpus_import_id, puzzle_id) > (0, 0) AND corpus_import_id < 2
                    ORDER BY corpus_import_id, puzzle_id LIMIT 10
                    """);
            assertThat(random).anyMatch(line -> line.contains("INTEGER PRIMARY KEY"));
            assertThat(category).anyMatch(line -> line.contains("PRIMARY KEY"));
            assertThat(categoryBound).anyMatch(line -> line.contains("PRIMARY KEY"));
            assertThat(removal).anyMatch(line -> line.contains("training_puzzle_current_import"));
            for (List<String> plan : List.of(random, randomBound, category, categoryBound, removal)) {
                assertThat(plan).noneMatch(line -> line.contains("TEMP B-TREE"));
                assertThat(plan).noneMatch(line -> line.matches(".*SCAN training_puzzle_\\w+$"));
            }
        }
    }

    private static List<String> plan(JdbcTemplate jdbc, String sql) {
        return jdbc.query("EXPLAIN QUERY PLAN " + sql, (row, number) -> row.getString("detail"));
    }

    private static PuzzleCorpus.ImportProgress progress(PuzzleCorpus corpus) {
        return corpus.status().latestImport();
    }

    private static PuzzleCorpus.ImportProgress awaitStopped(PuzzleCorpus corpus)
            throws InterruptedException {
        long deadline = System.nanoTime() + Duration.ofSeconds(60).toNanos();
        while (true) {
            PuzzleCorpus.ImportProgress progress = progress(corpus);
            // The worker ends just after the final state commits; until then a cancel finds it running.
            if (progress != null && switch (progress.phase()) {
                case PAUSED, FAILED, VERIFIED -> !corpus.cancelImport();
                default -> false;
            }) {
                return progress;
            }
            assertThat(System.nanoTime()).isLessThan(deadline);
            Thread.sleep(10);
        }
    }

    private static PuzzleCorpus.Compaction awaitCompacted(PuzzleCorpus corpus)
            throws InterruptedException {
        long deadline = System.nanoTime() + Duration.ofSeconds(60).toNanos();
        while (true) {
            PuzzleCorpus.Compaction compaction = corpus.status().compaction();
            // After a removal it starts a moment later.
            if (compaction != null && compaction.finishedAt() != null) {
                return compaction;
            }
            assertThat(System.nanoTime()).isLessThan(deadline);
            Thread.sleep(10);
        }
    }

    private static int count(JdbcTemplate jdbc, String sql) {
        return jdbc.queryForObject(sql, Integer.class);
    }

    private List<Path> corpusFiles() throws IOException {
        Path files = directory.resolve("corpus");
        if (!Files.exists(files)) {
            return List.of();
        }
        try (var listing = Files.list(files)) {
            return listing.toList();
        }
    }

    private Path database() {
        return directory.resolve("runtime/chess-tweek.db");
    }

    private ConfigurableApplicationContext start(Path database, List<String> extra) {
        List<String> arguments = new ArrayList<>(List.of(
                "--chess-tweek.database.path=" + MigratedDatabase.at(database),
                "--chess-tweek.puzzle-corpus.source-url=" + lichess.url(),
                "--chess-tweek.puzzle-corpus.directory=" + directory.resolve("corpus"),
                "--chess-tweek.puzzle-corpus.required-free-bytes=0",
                "--chess-tweek.puzzle-corpus.minimum-free-bytes=0",
                "--chess-tweek.puzzle-corpus.download-stall-seconds=1",
                "--logging.level.root=OFF"));
        for (String override : extra) {
            String key = override.substring(0, override.indexOf('=') + 1);
            arguments.removeIf(argument -> argument.startsWith(key));
            arguments.add(override);
        }
        return new SpringApplicationBuilder(ChessTweekApplication.class)
                .web(WebApplicationType.NONE)
                .run(arguments.toArray(String[]::new));
    }

    private static int themeCount(PuzzleLibrary library, String theme) {
        return library.categories().stream()
                .filter(entry -> entry.category().kind() == PuzzleLibrary.CategoryKind.THEME
                        && entry.category().key().equals(theme))
                .mapToInt(PuzzleLibrary.CategoryEntry::puzzles)
                .findFirst()
                .orElse(0);
    }

    /** Built-in course Puzzles in a Theme, which are not part of the corpus snapshots. */
    private static int builtInMembers(ConfigurableApplicationContext application, String theme) {
        return application.getBean(JdbcTemplate.class).queryForObject("""
                SELECT COUNT(*) FROM training_puzzle_category_member m
                JOIN training_puzzle_category c ON c.id = m.category_id
                JOIN training_puzzle_current p ON p.puzzle_id = m.puzzle_id
                WHERE c.kind = 'theme' AND c.classification_key = ? AND p.corpus_import_id IS NULL
                """, Integer.class, theme);
    }

    private static String record(String id, int rating, String themes, String openings) {
        return "%s,%s,%s,%d,70,95,500,%s,https://lichess.org/game%s,%s,"
                .formatted(id, FEN, MOVES, rating, themes, id, openings);
    }

    /** Compressed as the zstd program does by default: one frame with a content checksum. */
    private static byte[] snapshot(String... records) throws IOException {
        var compressed = new ByteArrayOutputStream();
        try (var output = new ZstdOutputStream(compressed)) {
            output.setChecksum(true);
            output.write((HEADER + "\n" + String.join("\n", records) + "\n")
                    .getBytes(StandardCharsets.UTF_8));
        }
        return compressed.toByteArray();
    }

    /** A loopback stand-in for the official file: HEAD metadata, GET, and byte ranges. */
    private static final class FakeLichess implements AutoCloseable {
        private final HttpServer server;
        private final AtomicInteger heads = new AtomicInteger();
        private final AtomicInteger gets = new AtomicInteger();
        private final AtomicBoolean truncateNextGet = new AtomicBoolean();
        private final List<String> ranges = new CopyOnWriteArrayList<>();
        private volatile byte[] body = new byte[0];
        private volatile String etag = "\"none\"";
        private volatile String lastModified = "";

        FakeLichess() throws IOException {
            server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
            server.createContext("/lichess_db_puzzle.csv.zst", this::handle);
            server.start();
        }

        String url() {
            return "http://127.0.0.1:" + server.getAddress().getPort() + "/lichess_db_puzzle.csv.zst";
        }

        void publish(byte[] snapshot, String newEtag, String modified) {
            body = snapshot;
            etag = newEtag;
            lastModified = DateTimeFormatter.RFC_1123_DATE_TIME.format(
                    ZonedDateTime.parse(modified).withZoneSameInstant(ZoneOffset.UTC));
        }

        private void handle(HttpExchange exchange) throws IOException {
            byte[] current = body;
            exchange.getResponseHeaders().set("ETag", etag);
            exchange.getResponseHeaders().set("Last-Modified", lastModified);
            exchange.getResponseHeaders().set("Accept-Ranges", "bytes");
            if ("HEAD".equals(exchange.getRequestMethod())) {
                heads.incrementAndGet();
                exchange.getResponseHeaders().set("Content-Length", String.valueOf(current.length));
                exchange.sendResponseHeaders(200, -1);
                exchange.close();
                return;
            }
            gets.incrementAndGet();
            String range = exchange.getRequestHeaders().getFirst("Range");
            String ifRange = exchange.getRequestHeaders().getFirst("If-Range");
            int offset = 0;
            int status = 200;
            if (range != null) {
                ranges.add(range);
                if (etag.equals(ifRange)) {
                    offset = Integer.parseInt(range.substring("bytes=".length(), range.length() - 1));
                    status = 206;
                    exchange.getResponseHeaders().set("Content-Range",
                            "bytes %d-%d/%d".formatted(offset, current.length - 1, current.length));
                }
            }
            int length = current.length - offset;
            exchange.sendResponseHeaders(status, length);
            try (OutputStream output = exchange.getResponseBody()) {
                if (truncateNextGet.getAndSet(false)) {
                    output.write(current, offset, length / 2);
                    output.flush();
                    throw new IOException("Simulated connection loss");
                }
                output.write(current, offset, length);
            } catch (IOException exception) {
                exchange.close();
            }
        }

        @Override
        public void close() {
            server.stop(0);
        }
    }
}
