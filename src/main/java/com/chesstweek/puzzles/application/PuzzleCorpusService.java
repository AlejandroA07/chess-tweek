package com.chesstweek.puzzles.application;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import com.chesstweek.puzzles.api.PuzzleCorpus;
import com.chesstweek.puzzles.api.PuzzleLevel;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;
import com.chesstweek.puzzles.application.PuzzleCorpusStore.ImportRow;
import com.chesstweek.puzzles.application.PuzzleCorpusStore;
import com.chesstweek.shared.database.DatabaseCompaction;
import com.chesstweek.shared.database.MaintenanceLock;

/**
 * Runs the manual full-corpus lifecycle on one worker thread: download with resume, integrity and
 * checksum verification, chunked idempotent import with a durable cursor, removal of unreferenced
 * Puzzles missing from the new snapshot or outside the library's filter, and final verification.
 * The newest verified snapshot is kept, so the filter can change without another download.
 * The same thread checks and compacts the database, so that never overlaps an import.
 * Startup only pauses an import that was interrupted; it never contacts Lichess.
 */
@Service
public final class PuzzleCorpusService implements PuzzleCorpus, DisposableBean {

    static final String IMPORTER_VERSION = "puzzle-corpus-v1";
    private static final String STARTER_RESOURCE = "/training/starter-puzzles.csv.zst";
    private static final String STARTER_URL = "https://database.lichess.org/lichess_db_puzzle.csv.zst";
    /** The snapshot scripts/starter-pack.mjs made the pack from. */
    private static final LocalDate STARTER_DATE = LocalDate.of(2026, 12, 1);
    static final long GIB = 1024L * 1024 * 1024;

    private static final Logger LOGGER = LoggerFactory.getLogger(PuzzleCorpusService.class);
    private static final String FILTER_NEEDED = "filter_needed";
    private static final int REMOVAL_BATCH = 2_000;
    private static final int ISSUE_LIMIT = 20;

    private final PuzzleCorpusStore store;
    private final CorpusSource source;
    private final CorpusFiles files;
    private final CorpusDownload downloads;
    private final CorpusRecordImport records;
    private final Clock clock;
    private final MaintenanceLock maintenance;
    private final LibraryPreview previews;
    private final DatabaseCompaction compactor;
    private final PatternFamilyRefresher families;
    private final ExecutorService worker;
    private final AtomicReference<Checked> lastCheck = new AtomicReference<>();
    private volatile ActiveImport active;
    private final AtomicBoolean rebuilding = new AtomicBoolean();
    private volatile Compaction compaction;
    private volatile boolean shuttingDown;

    @Autowired
    PuzzleCorpusService(
            PuzzleCorpusStore store,
            CorpusSource source,
            @Value("${chess-tweek.puzzle-corpus.directory:var/puzzle-corpus}") String directory,
            @Value("${chess-tweek.puzzle-corpus.required-free-bytes:6442450944}") long requiredFreeBytes,
            @Value("${chess-tweek.puzzle-corpus.minimum-free-bytes:1073741824}") long minimumFreeBytes,
            @Value("${chess-tweek.puzzle-corpus.maximum-rejected-records:1000}") long maximumRejectedRecords,
            @Value("${chess-tweek.puzzle-corpus.chunk-records:5000}") int chunkRecords,
            @Value("${chess-tweek.puzzle-corpus.download-stall-seconds:60}") int stallSeconds,
            MaintenanceLock maintenance,
            DatabaseCompaction compactor,
            PatternFamilyRefresher families) {
        this(store, source, Path.of(directory), requiredFreeBytes, minimumFreeBytes,
                maximumRejectedRecords, chunkRecords, stallSeconds, Clock.systemUTC(), maintenance, compactor, families);
    }

    PuzzleCorpusService(
            PuzzleCorpusStore store,
            CorpusSource source,
            Path directory,
            long requiredFreeBytes,
            long minimumFreeBytes,
            long maximumRejectedRecords,
            int chunkRecords,
            int stallSeconds,
            Clock clock,
            MaintenanceLock maintenance,
            DatabaseCompaction compactor,
            PatternFamilyRefresher families) {
        if (requiredFreeBytes < 0 || minimumFreeBytes < 0 || maximumRejectedRecords < 0
                || chunkRecords < 1 || chunkRecords > 50_000
                || stallSeconds < 1 || stallSeconds > 3_600) {
            throw new IllegalArgumentException("Puzzle corpus limits are invalid");
        }
        this.store = store;
        this.source = source;
        this.files = new CorpusFiles(directory, requiredFreeBytes, minimumFreeBytes);
        this.downloads = new CorpusDownload(
                store, source, files, TimeUnit.SECONDS.toMillis(stallSeconds), clock);
        this.records = new CorpusRecordImport(
                store, files, chunkRecords, maximumRejectedRecords, clock);
        this.previews = new LibraryPreview(store, files);
        this.clock = clock;
        this.maintenance = maintenance;
        this.compactor = compactor;
        this.families = families;
        this.worker = Executors.newSingleThreadExecutor(runnable -> {
            Thread thread = new Thread(runnable, "puzzle-corpus-import");
            thread.setDaemon(true);
            return thread;
        });
        int interrupted = store.markInterrupted(now());
        if (interrupted > 0) {
            LOGGER.info("Paused {} interrupted Puzzle corpus import", interrupted);
            store.unfinished().filter(PuzzleCorpusService::starter).ifPresent(row -> failStarter(row.id(), "interrupted"));
        }
        deleteOldSources();
    }

    // Public lifecycle ----------------------------------------------------------------------

    @Override
    public Status status() {
        // The starter pack is not an import the owner has to follow or resume.
        Optional<ImportRow> latest = store.latest().filter(row -> !starter(row) || row.id() == activeId());
        Optional<ImportRow> verified = store.latestVerified();
        ActiveImport running = active;
        long databaseBytes = store.databaseBytes();
        long reclaimableBytes = store.reclaimableBytes();
        return new Status(
                new Storage(databaseBytes, files.usableBytes(), files.requiredFreeBytes(),
                        reclaimableBytes,
                        DatabaseCompaction.requiredFreeBytes(databaseBytes - reclaimableBytes)),
                verified.map(PuzzleCorpusService::stored).orElse(null),
                checkView(lastCheck.get(), verified),
                latest.map(row -> progress(row, running)).orElse(null),
                latest.map(row -> store.issues(row.id(), ISSUE_LIMIT).stream()
                                .map(issue -> new Issue(
                                        issue.recordNumber(),
                                        "conflict".equals(issue.kind())
                                                ? IssueKind.CONFLICT : IssueKind.REJECTED,
                                        issue.externalId(), issue.reason()))
                                .toList())
                        .orElse(List.of()),
                compaction,
                store.filter().orElse(null),
                verified.filter(this::kept).isPresent());
    }

    @Override
    public UpdateCheckResult checkForUpdate() {
        try {
            CorpusSource.RemoteSnapshot remote = source.head();
            Checked checked = new Checked(clock.instant(), remote);
            lastCheck.set(checked);
            return new UpdateCheckResult(
                    UpdateCheckOutcome.CHECKED, checkView(checked, store.latestVerified()));
        } catch (CorpusSource.SourceException exception) {
            LOGGER.info("Puzzle corpus update check failed: {}", exception.code());
            return new UpdateCheckResult(UpdateCheckOutcome.UNAVAILABLE, null);
        }
    }

    @Override
    public Preview preview(PuzzleLibraryFilter filter) {
        return previews.of(filter);
    }

    @Override
    public synchronized boolean installStarter() {
        if (active != null || shuttingDown || compacting() || store.latest().isPresent()) {
            return false;
        }
        byte[] pack;
        try (InputStream input = PuzzleCorpusService.class.getResourceAsStream(STARTER_RESOURCE)) {
            if (input == null) {
                throw new IllegalStateException("The starter pack is missing");
            }
            pack = input.readAllBytes();
        } catch (IOException exception) {
            throw new IllegalStateException("The starter pack could not be read", exception);
        }
        ImportRow row = store.create(new PuzzleCorpusStore.NewImport(
                STARTER_URL, "starter-pack", STARTER_DATE.atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli(),
                STARTER_DATE, pack.length, STARTER_VERSION,
                PuzzleLibraryFilter.standard(PuzzleLevel.range(PuzzleLevel.DEFAULT_RATING)), now()));
        try {
            files.prepareDirectory();
            Files.write(files.sourceFile(row.id()), pack);
            store.downloaded(row.id(), CorpusFiles.sha256(files.sourceFile(row.id())), now());
        } catch (IOException | ImportStop exception) {
            failStarter(row.id(), "storage_unavailable");
            return false;
        }
        launch(row.id());
        return true;
    }

    @Override
    public synchronized void switchTo(PuzzleLibraryFilter filter) {
        if (active != null || shuttingDown || compacting() || !rebuilding.compareAndSet(false, true)) {
            return;
        }
        worker.execute(() -> {
            try {
                long started = System.nanoTime();
                maintenance.run(() -> {
                    families.prepare(filter, () -> shuttingDown);
                    store.switchTo(filter);
                });
                LOGGER.info("Switched the Puzzle library to {} in {} ms", filter,
                        TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started));
            } catch (RuntimeException exception) {
                // The features keep their earlier packages; the next check tries again.
                LOGGER.warn("Could not switch the Puzzle library: {}", exception.getClass().getSimpleName());
            } finally {
                rebuilding.set(false);
            }
        });
    }

    @Override
    public synchronized StartResult startRemoval(PuzzleLibraryFilter filter) {
        StartResult result = startImport(filter);
        if (result == StartResult.STARTED || result == StartResult.RESUMED) {
            active.compactAfter = true;
        }
        return result;
    }

    private static boolean starter(ImportRow row) {
        return STARTER_VERSION.equals(row.importerVersion());
    }

    /** A starter pack that did not finish is left for the full library to replace. */
    private void failStarter(long id, String code) {
        safely(() -> store.transition(id, "failed", code, now()));
        deleteSource(id);
    }

    private long activeId() {
        ActiveImport running = active;
        return running == null ? -1 : running.importId;
    }

    @Override
    public synchronized StartResult startImport(@Nullable PuzzleLibraryFilter filter) {
        if (active != null || shuttingDown) {
            return StartResult.ALREADY_RUNNING;
        }
        if (compacting()) {
            return StartResult.COMPACTING;
        }
        Optional<ImportRow> unfinished = store.unfinished();
        if (unfinished.isPresent()) {
            ImportRow row = unfinished.get();
            if (filter == null && waitsForFilter(row)) {
                return StartResult.FILTER_NEEDED;
            }
            if (filter != null && !filter.equals(row.filter()) && row.processedRecords() > 0) {
                return replace(row, filter);
            }
            long remaining = row.downloadChecksum() == null
                    ? row.sourceBytes() - Math.max(
                            CorpusFiles.existingBytes(files.partFile(row.id())),
                            CorpusFiles.existingBytes(files.sourceFile(row.id())))
                    : 0;
            if (!files.enoughSpace(remaining)) {
                return StartResult.INSUFFICIENT_DISK;
            }
            if (filter != null && !filter.equals(row.filter())) {
                store.choose(row.id(), filter, now());
            }
            store.transition(row.id(), resumePhase(row), null, now());
            launch(row.id());
            return StartResult.RESUMED;
        }
        Optional<ImportRow> verified = store.latestVerified();
        // The library's filter, not the import's: switching ranges changes only the first.
        boolean changed = filter != null
                && (verified.isEmpty() || !filter.equals(store.filter().orElse(null)));
        if (changed && verified.filter(this::kept).isPresent()) {
            return replace(verified.get(), filter);
        }
        Checked checked = lastCheck.get();
        if (checked == null || !(changed || updateAvailable(checked.remote(), verified))) {
            return StartResult.NO_UPDATE_AVAILABLE;
        }
        if (!files.enoughSpace(checked.remote().bytes())) {
            return StartResult.INSUFFICIENT_DISK;
        }
        CorpusSource.RemoteSnapshot remote = checked.remote();
        ImportRow row = store.create(new PuzzleCorpusStore.NewImport(
                remote.url(), remote.etag(), remote.lastModified().toEpochMilli(),
                remote.snapshotDate(), remote.bytes(), IMPORTER_VERSION,
                filter == null ? store.filter().orElse(null) : filter, now()));
        launch(row.id());
        return StartResult.STARTED;
    }

    /** Imports the same snapshot again through another filter, reusing what is already downloaded. */
    private StartResult replace(ImportRow earlier, PuzzleLibraryFilter filter) {
        if (!files.enoughSpace(kept(earlier) ? 0 : earlier.sourceBytes())) {
            return StartResult.INSUFFICIENT_DISK;
        }
        if (!"verified".equals(earlier.state())) {
            store.transition(earlier.id(), "failed", "replaced", now());
        }
        ImportRow row = store.create(new PuzzleCorpusStore.NewImport(
                earlier.sourceUrl(), earlier.sourceEtag(), earlier.sourceLastModifiedMs(),
                earlier.snapshotDate(), earlier.sourceBytes(), IMPORTER_VERSION, filter, now()));
        files.adopt(earlier.id(), row.id());
        store.markSourceDeleted(earlier.id());
        launch(row.id());
        return StartResult.STARTED;
    }

    /** Whether an import's complete snapshot is still on this Mac. */
    private boolean kept(ImportRow row) {
        return CorpusFiles.existingBytes(files.sourceFile(row.id())) == row.sourceBytes();
    }

    @Override
    public boolean cancelImport() {
        ActiveImport running = active;
        if (running == null) {
            return false;
        }
        running.cancelled.set(true);
        InputStream body = running.body;
        if (body != null) {
            try {
                body.close();
            } catch (IOException ignored) {
                // The worker observes cancellation on its next read.
            }
        }
        return true;
    }

    @Override
    public synchronized CompactResult compactDatabase() {
        if (active != null) {
            return CompactResult.IMPORT_RUNNING;
        }
        if (compacting() || shuttingDown) {
            return CompactResult.ALREADY_RUNNING;
        }
        long before = store.databaseBytes();
        long live = before - store.reclaimableBytes();
        if (files.usableBytes() < DatabaseCompaction.requiredFreeBytes(live)) {
            return CompactResult.INSUFFICIENT_DISK;
        }
        compaction = new Compaction(CompactionPhase.CHECKING, before, null, null);
        worker.execute(() -> compact(before));
        return CompactResult.STARTED;
    }

    @Override
    public void destroy() throws InterruptedException {
        shuttingDown = true;
        cancelImport();
        compactor.stop();
        worker.shutdown();
        if (!worker.awaitTermination(30, TimeUnit.SECONDS)) {
            worker.shutdownNow();
        }
    }

    // Worker --------------------------------------------------------------------------------

    private void launch(long importId) {
        ActiveImport running = new ActiveImport(importId);
        active = running;
        worker.execute(() -> run(running));
    }

    private void run(ActiveImport running) {
        long id = running.importId;
        boolean finished = false;
        try {
            ImportRow row = store.get(id).orElseThrow();
            if ("downloading".equals(row.state())) {
                downloads.download(running, row);
                row = store.get(id).orElseThrow();
            }
            if (row.filter() == null) {
                throw new ImportStop(FILTER_NEEDED, false);
            }
            if ("importing".equals(row.state())) {
                records.importRecords(running, row);
                store.transition(id, "finalizing", null, now());
                row = store.get(id).orElseThrow();
            }
            if ("finalizing".equals(row.state())) {
                finalizeImport(running, row);
                finished = true;
            }
        } catch (ImportStop stop) {
            if (store.get(id).filter(PuzzleCorpusService::starter).isPresent()) {
                LOGGER.info("The starter pack was not stored: {}", stop.code);
                failStarter(id, stop.code);
                return;
            }
            String state = stop.terminal ? "failed" : "paused";
            String code = !stop.terminal && shuttingDown ? "interrupted" : stop.code;
            LOGGER.info("Puzzle corpus import {} {}: {}", id, state, code);
            safely(() -> store.transition(id, state, code, now()));
            if (stop.terminal) {
                deleteSource(id);
            }
        } catch (RuntimeException exception) {
            LOGGER.warn("Puzzle corpus import {} stopped unexpectedly: {}",
                    id, exception.getClass().getSimpleName());
            if (store.get(id).filter(PuzzleCorpusService::starter).isPresent()) {
                failStarter(id, "import_error");
            } else {
                safely(() -> store.transition(id, "paused", "import_error", now()));
            }
        } finally {
            synchronized (this) {
                active = null;
            }
        }
        if (finished && running.compactAfter) {
            LOGGER.info("Compacting after the removal: {}", compactDatabase());
        }
    }

    private void compact(long before) {
        CompactionPhase phase = CompactionPhase.FAILED;
        Long after = null;
        try {
            // Waits for a background index rebuild, which would otherwise hold SQLite's one writer.
            DatabaseCompaction.Outcome outcome = maintenance.call(() -> compactor.run(() ->
                    compaction = new Compaction(CompactionPhase.COMPACTING, before, null, null)));
            phase = switch (outcome) {
                case COMPACTED -> CompactionPhase.COMPACTED;
                case DAMAGED -> CompactionPhase.DAMAGED;
                case FAILED -> CompactionPhase.FAILED;
            };
            if (phase == CompactionPhase.COMPACTED) {
                after = store.databaseBytes();
                LOGGER.info("Compacted the database from {} to {} bytes", before, after);
            }
        } catch (RuntimeException exception) {
            LOGGER.warn("Compacting the database stopped unexpectedly: {}",
                    exception.getClass().getSimpleName());
        } finally {
            compaction = new Compaction(phase, before, after, clock.instant());
        }
    }

    private boolean compacting() {
        Compaction current = compaction;
        return current != null && current.finishedAt() == null;
    }

    private void finalizeImport(ActiveImport running, ImportRow row) throws ImportStop {
        long started = System.nanoTime();
        long afterImport = 0;
        long afterPuzzle = 0;
        PuzzleCorpusStore.RemovalBatch batch;
        do {
            if (running.cancelled.get()) {
                throw new ImportStop("cancelled", false);
            }
            batch = store.removeMissing(row.id(), afterImport, afterPuzzle, REMOVAL_BATCH);
            afterImport = batch.lastImportId();
            afterPuzzle = batch.lastPuzzleId();
        } while (!batch.done());
        ImportRow verified;
        try {
            // Verifying rebuilds the derived indexes, so it waits for a background rebuild to finish.
            verified = maintenance.call(() -> {
                families.prepare(row.filter(), running.cancelled::get);
                return running.cancelled.get() ? null : store.verify(row.id(), now());
            });
        } catch (IllegalStateException exception) {
            throw new ImportStop("verification_failed", false);
        }
        if (verified == null) {
            throw new ImportStop("cancelled", false);
        }
        deleteOldSources();
        if (starter(row)) {
            deleteSource(row.id());
        }
        LOGGER.info(
                "Puzzle corpus import {} verified {} Puzzles ({} inserted, {} updated, {} unchanged, "
                        + "{} rejected, {} conflicts, {} filtered, {} removed, {} retained) in {} ms; "
                        + "database {} bytes",
                row.id(), verified.recordCount(), verified.insertedPuzzles(),
                verified.updatedPuzzles(), verified.unchangedPuzzles(), verified.rejectedRecords(),
                verified.conflictingRecords(), verified.filteredRecords(), verified.removedPuzzles(), verified.retainedPuzzles(),
                elapsedMillis(started), store.databaseBytes());
    }

    // Views ---------------------------------------------------------------------------------

    private static StoredSnapshot stored(ImportRow row) {
        return new StoredSnapshot(
                row.id(), row.snapshotDate(), row.sourceUrl(), row.downloadChecksum(),
                row.importerVersion(), row.recordCount(), Instant.ofEpochMilli(row.completedAtMs()));
    }

    private static UpdateCheck checkView(Checked checked, Optional<ImportRow> verified) {
        if (checked == null) {
            return null;
        }
        return new UpdateCheck(
                checked.checkedAt(), checked.remote().snapshotDate(), checked.remote().bytes(),
                updateAvailable(checked.remote(), verified));
    }

    private static boolean updateAvailable(
            CorpusSource.RemoteSnapshot remote, Optional<ImportRow> verified) {
        return verified.map(row -> !row.sourceEtag().equals(remote.etag())
                        || row.sourceBytes() != remote.bytes()
                        || row.sourceLastModifiedMs() != remote.lastModified().toEpochMilli())
                .orElse(true);
    }

    private static ImportProgress progress(ImportRow row, ActiveImport running) {
        boolean live = running != null && running.importId == row.id();
        long downloaded = live && "downloading".equals(row.state())
                ? Math.max(row.downloadedBytes(), running.downloaded.get())
                : row.downloadedBytes();
        long consumed = live && "importing".equals(row.state()) ? running.consumed.get() : 0;
        return new ImportProgress(
                row.id(),
                switch (row.state()) {
                    case "downloading" -> Phase.DOWNLOADING;
                    case "importing" -> Phase.IMPORTING;
                    case "finalizing" -> Phase.FINALIZING;
                    case "paused" -> Phase.PAUSED;
                    case "failed" -> Phase.FAILED;
                    case "verified" -> Phase.VERIFIED;
                    default -> throw new IllegalStateException("Unknown Puzzle corpus import state");
                },
                // Also after a stop between the end of the download and the pause for the choice.
                "paused".equals(row.state()) && waitsForFilter(row) ? FILTER_NEEDED : row.failureCode(),
                row.snapshotDate(), row.sourceBytes(),
                Math.min(downloaded, row.sourceBytes()), Math.min(consumed, row.sourceBytes()),
                row.processedRecords(), row.insertedPuzzles(), row.updatedPuzzles(),
                row.unchangedPuzzles(), row.rejectedRecords(), row.conflictingRecords(),
                row.filteredRecords(), row.removedPuzzles(), row.retainedPuzzles(), row.sourceDeleted(),
                Instant.ofEpochMilli(row.startedAtMs()), Instant.ofEpochMilli(row.updatedAtMs()),
                row.completedAtMs() == null ? null : Instant.ofEpochMilli(row.completedAtMs()));
    }

    /** Whether an import is downloaded, but the owner has not chosen which Puzzles to keep. */
    private static boolean waitsForFilter(ImportRow row) {
        return row.filter() == null && row.downloadChecksum() != null;
    }

    private static String resumePhase(ImportRow row) {
        if (row.downloadChecksum() == null) {
            return "downloading";
        }
        return row.recordsComplete() ? "finalizing" : "importing";
    }

    // Local files ---------------------------------------------------------------------------

    /** Keeps only the newest verified snapshot's file, and an unfinished import's. */
    private void deleteOldSources() {
        long newest = store.latestVerified().map(ImportRow::id).orElse(-1L);
        for (ImportRow row : store.finishedWithSource()) {
            if (row.id() != newest) {
                deleteSource(row.id());
            }
        }
    }

    private void deleteSource(long importId) {
        if (files.deleteSource(importId)) {
            safely(() -> store.markSourceDeleted(importId));
        }
    }

    private long now() {
        return clock.millis();
    }

    private static long elapsedMillis(long startedNanos) {
        return TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedNanos);
    }

    private static void safely(Runnable action) {
        try {
            action.run();
        } catch (RuntimeException exception) {
            LOGGER.warn("Puzzle corpus import state could not be recorded: {}",
                    exception.getClass().getSimpleName());
        }
    }

    private record Checked(Instant checkedAt, CorpusSource.RemoteSnapshot remote) {}
}
