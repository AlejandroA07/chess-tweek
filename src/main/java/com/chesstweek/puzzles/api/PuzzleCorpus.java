package com.chesstweek.puzzles.api;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import org.jspecify.annotations.Nullable;

/**
 * The manual Admin lifecycle of the official Lichess Puzzle corpus, stored whole or through the
 * owner's {@link PuzzleLibraryFilter}. Nothing here runs at
 * startup, in the background, or on a schedule: an update check sends one metadata request, and a
 * separate explicit start downloads, verifies, and imports the checked snapshot.
 */
public interface PuzzleCorpus {

    /** The importer version of a library that holds only the starter pack. */
    String STARTER_VERSION = "starter-pack-v1";

    /**
     * Stores the starter pack that ships with the app, unless anything was ever imported. False when
     * it was not started. Once it ends it is no longer the latest import, and never pauses.
     */
    boolean installStarter();

    /** About the size of one Puzzle in the database with its indexes (issue #238). */
    long BYTES_PER_PUZZLE = 600;

    /**
     * Makes a filter the library's without reading the snapshot, and rebuilds every feature's packages
     * in the background; every rating it names must be stored already. It does nothing while an
     * import, a compaction or another switch is under way.
     */
    void switchTo(PuzzleLibraryFilter filter);

    /** {@link #startImport} with a filter that leaves Puzzles out, then compacts the database. */
    StartResult startRemoval(PuzzleLibraryFilter filter);

    Status status();

    /** Sends one metadata request to the official source. It never downloads a snapshot. */
    UpdateCheckResult checkForUpdate();

    /**
     * Without a filter: resumes the unfinished import, or starts the checked available update with
     * the library's filter; when none was ever chosen, the import waits after its download. With a
     * filter: stores the library through it, from the snapshot already on this Mac when there is
     * one, and gives an unfinished import that filter.
     */
    StartResult startImport(@Nullable PuzzleLibraryFilter filter);

    /** What storing the library through a filter would keep and remove. It changes nothing. */
    Preview preview(PuzzleLibraryFilter filter);

    /** Requests cancellation of the active import; its source file is kept for resume. */
    boolean cancelImport();

    /** Starts checking and compacting the whole database in the background, never during an import. */
    CompactResult compactDatabase();

    record Status(
            Storage storage,
            StoredSnapshot stored,
            UpdateCheck lastCheck,
            ImportProgress latestImport,
            List<Issue> issues,
            Compaction compaction,
            @Nullable PuzzleLibraryFilter filter,
            boolean fileKept) {}

    /**
     * {@code puzzles} and {@code databaseBytes} are about what the library would hold, null when no
     * snapshot on this Mac can tell. {@code keptForHistory} Puzzles stay although the filter leaves
     * them out, because the owner's history uses them. {@code placesReset} counts the Tactical
     * recognition sets that would be forgotten.
     */
    record Preview(
            @Nullable Long puzzles,
            @Nullable Long databaseBytes,
            long removedPuzzles,
            long keptForHistory,
            long placesReset) {}

    /**
     * {@code reclaimableBytes} is the part of the database that compacting gives back, and
     * {@code compactFreeBytes} the free space compacting needs.
     */
    record Storage(
            long databaseBytes,
            long usableBytes,
            long requiredFreeBytes,
            long reclaimableBytes,
            long compactFreeBytes) {}

    /**
     * The running or last compaction since the application started. {@code bytesAfter} is null
     * unless it finished, and {@code finishedAt} is null while it runs.
     */
    record Compaction(CompactionPhase phase, long bytesBefore, Long bytesAfter, Instant finishedAt) {}

    enum CompactionPhase {
        CHECKING,
        COMPACTING,
        COMPACTED,
        DAMAGED,
        FAILED
    }

    enum CompactResult {
        STARTED,
        ALREADY_RUNNING,
        IMPORT_RUNNING,
        INSUFFICIENT_DISK
    }

    /** The library's snapshot, or the starter pack ({@link #STARTER_VERSION}). */
    record StoredSnapshot(
            long importId,
            LocalDate snapshotDate,
            String sourceUrl,
            String downloadChecksum,
            String importerVersion,
            long recordCount,
            Instant importedAt) {}

    record UpdateCheck(
            Instant checkedAt,
            LocalDate remoteSnapshotDate,
            long remoteBytes,
            boolean updateAvailable) {}

    record ImportProgress(
            long importId,
            Phase phase,
            String failureCode,
            LocalDate snapshotDate,
            long sourceBytes,
            long downloadedBytes,
            long consumedBytes,
            long processedRecords,
            long insertedPuzzles,
            long updatedPuzzles,
            long unchangedPuzzles,
            long rejectedRecords,
            long conflictingRecords,
            long filteredRecords,
            long removedPuzzles,
            long retainedPuzzles,
            boolean sourceDeleted,
            Instant startedAt,
            Instant updatedAt,
            Instant completedAt) {}

    enum Phase {
        DOWNLOADING,
        IMPORTING,
        FINALIZING,
        PAUSED,
        FAILED,
        VERIFIED
    }

    record Issue(long recordNumber, IssueKind kind, String externalId, String reason) {}

    enum IssueKind {
        REJECTED,
        CONFLICT
    }

    record UpdateCheckResult(UpdateCheckOutcome outcome, UpdateCheck check) {}

    enum UpdateCheckOutcome {
        CHECKED,
        UNAVAILABLE
    }

    enum StartResult {
        STARTED,
        RESUMED,
        ALREADY_RUNNING,
        COMPACTING,
        /** The snapshot is downloaded and waits for a filter. */
        FILTER_NEEDED,
        NO_UPDATE_AVAILABLE,
        INSUFFICIENT_DISK
    }
}
