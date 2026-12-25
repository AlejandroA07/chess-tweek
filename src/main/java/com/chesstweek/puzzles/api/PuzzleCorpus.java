package com.chesstweek.puzzles.api;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/**
 * The manual Admin lifecycle of the complete official Lichess Puzzle corpus. Nothing here runs at
 * startup, in the background, or on a schedule: an update check sends one metadata request, and a
 * separate explicit start downloads, verifies, and imports the checked snapshot.
 */
public interface PuzzleCorpus {

    Status status();

    /** Sends one metadata request to the official source. It never downloads a snapshot. */
    UpdateCheckResult checkForUpdate();

    /** Resumes the unfinished import, or starts the checked available update. */
    StartResult startImport();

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
            Compaction compaction) {}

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
        NO_UPDATE_AVAILABLE,
        INSUFFICIENT_DISK
    }
}
