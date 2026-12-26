package com.chesstweek.puzzles.web;

import java.util.List;
import java.util.Locale;
import java.util.Optional;

import com.fasterxml.jackson.annotation.JsonValue;
import jakarta.servlet.http.HttpServletRequest;
import org.jspecify.annotations.Nullable;

import org.springframework.dao.DataAccessException;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.puzzles.api.PuzzleCorpus;
import com.chesstweek.puzzles.api.PuzzleLevel;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;
import com.chesstweek.web.ApiError;
import com.chesstweek.web.LichessSessionCookies;
import com.chesstweek.web.LoopbackRequestPolicy;

/**
 * Admin operations for the full Lichess Puzzle corpus. Every operation requires the connected
 * owner session; state-changing operations also require a same-origin loopback request.
 */
@RestController
@RequestMapping("/api/admin/puzzle-corpus")
public final class PuzzleCorpusController {

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final PuzzleCorpus corpus;
    private final PuzzleLevel level;

    PuzzleCorpusController(LichessSessionAuthorizer sessionAuthorizer, PuzzleCorpus corpus, PuzzleLevel level) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.corpus = corpus;
        this.level = level;
    }

    @GetMapping
    public ResponseEntity<?> status(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession) {
        ResponseEntity<ApiError> denied = deny(sessionAuthorizer.authorize(sealedSession));
        if (denied != null) {
            return denied;
        }
        return current();
    }

    /** Sends one metadata request to Lichess. It never downloads or imports. */
    @PostMapping("/update-checks")
    public ResponseEntity<?> checkForUpdate(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession) {
        ResponseEntity<?> rejected = authorizeChange(request, sealedSession);
        if (rejected != null) {
            return rejected;
        }
        PuzzleCorpus.UpdateCheckResult result;
        try {
            result = corpus.checkForUpdate();
        } catch (DataAccessException exception) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, "puzzle_corpus_unavailable");
        }
        if (result.outcome() == PuzzleCorpus.UpdateCheckOutcome.UNAVAILABLE) {
            return error(HttpStatus.BAD_GATEWAY, "update_check_failed");
        }
        return current();
    }

    @PostMapping("/imports")
    public ResponseEntity<?> startImport(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @RequestBody(required = false) FilterRequest body) {
        ResponseEntity<?> rejected = authorizeChange(request, sealedSession);
        if (rejected != null) {
            return rejected;
        }
        Optional<PuzzleLibraryFilter> filter = body == null ? Optional.empty() : filter(body);
        if (body != null && filter.isEmpty()) {
            return error(HttpStatus.BAD_REQUEST, ApiError.INVALID_REQUEST);
        }
        PuzzleCorpus.StartResult result;
        try {
            result = filter.isEmpty() ? corpus.startImport(null)
                    : level.choose(Boolean.TRUE.equals(body.automatic()), filter.get());
        } catch (IllegalArgumentException exception) {
            return error(HttpStatus.BAD_REQUEST, ApiError.INVALID_REQUEST);
        } catch (DataAccessException | IllegalStateException exception) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, "puzzle_corpus_unavailable");
        }
        return switch (result) {
            case STARTED, RESUMED -> current();
            case ALREADY_RUNNING -> error(HttpStatus.CONFLICT, "import_running");
            case COMPACTING -> error(HttpStatus.CONFLICT, "compaction_running");
            case FILTER_NEEDED -> error(HttpStatus.CONFLICT, "filter_needed");
            case NO_UPDATE_AVAILABLE -> error(HttpStatus.CONFLICT, "no_update_available");
            case INSUFFICIENT_DISK -> error(HttpStatus.CONFLICT, "insufficient_disk");
        };
    }

    /**
     * Reads the connected owner's Lichess puzzle rating, which the automatic level follows. The
     * rating comes from the Lichess session, never from the request; another Lichess account's is
     * not used.
     */
    @PostMapping("/level/checks")
    public ResponseEntity<?> checkLevel(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession) {
        if (!LoopbackRequestPolicy.isSameOrigin(request)) {
            return ApiError.refused();
        }
        LichessSessionAuthorization connected = sessionAuthorizer.authorizeConnected(sealedSession);
        if (connected.type() == LichessSessionAuthorization.Type.LOCAL) {
            return error(HttpStatus.UNAUTHORIZED, "not_connected");
        }
        ResponseEntity<ApiError> denied = deny(connected);
        if (denied != null) {
            return denied;
        }
        Integer rating = connected.puzzleRating();
        if (rating != null
                && connected.accountId().equals(sessionAuthorizer.authorize(sealedSession).accountId())) {
            try {
                level.ratingRead(rating);
            } catch (DataAccessException | IllegalStateException exception) {
                return error(HttpStatus.SERVICE_UNAVAILABLE, "puzzle_corpus_unavailable");
            }
        }
        return current();
    }

    /** Makes the current Lichess puzzle rating the one the level follows, even when it is lower. */
    @PostMapping("/level/current-rating")
    public ResponseEntity<?> useCurrentRating(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession) {
        ResponseEntity<?> rejected = authorizeChange(request, sealedSession);
        if (rejected != null) {
            return rejected;
        }
        try {
            level.useCurrentRating();
        } catch (DataAccessException | IllegalStateException exception) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, "puzzle_corpus_unavailable");
        }
        return current();
    }

    /** Counts what a filter would keep and remove; counting a snapshot can take some seconds. */
    @GetMapping("/preview")
    public ResponseEntity<?> preview(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            FilterRequest query) {
        ResponseEntity<ApiError> denied = deny(sessionAuthorizer.authorize(sealedSession));
        if (denied != null) {
            return denied;
        }
        Optional<PuzzleLibraryFilter> filter = filter(query);
        if (filter.isEmpty()) {
            return error(HttpStatus.BAD_REQUEST, ApiError.INVALID_REQUEST);
        }
        try {
            PuzzleCorpus.Preview preview = corpus.preview(filter.get());
            return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new PreviewResponse(
                    preview.puzzles(), preview.databaseBytes(), preview.removedPuzzles(),
                    preview.keptForHistory(), preview.placesReset()));
        } catch (DataAccessException exception) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, "puzzle_corpus_unavailable");
        }
    }

    /** The filter a request names, or empty when a value is missing or out of bounds. */
    private static Optional<PuzzleLibraryFilter> filter(FilterRequest request) {
        if (request.maxDeviation() == null || request.minPopularity() == null || request.minPlays() == null) {
            return Optional.empty();
        }
        try {
            return Optional.of(new PuzzleLibraryFilter(request.lowRating(), request.highRating(),
                    request.maxDeviation(), request.minPopularity(), request.minPlays()));
        } catch (IllegalArgumentException exception) {
            return Optional.empty();
        }
    }

    @PostMapping("/imports/cancel")
    public ResponseEntity<?> cancelImport(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession) {
        ResponseEntity<?> rejected = authorizeChange(request, sealedSession);
        if (rejected != null) {
            return rejected;
        }
        if (!corpus.cancelImport()) {
            return error(HttpStatus.CONFLICT, "no_active_import");
        }
        return current();
    }

    /** Starts Check and compact; its progress is read from the status. */
    @PostMapping("/compactions")
    public ResponseEntity<?> compactDatabase(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession) {
        ResponseEntity<?> rejected = authorizeChange(request, sealedSession);
        if (rejected != null) {
            return rejected;
        }
        PuzzleCorpus.CompactResult result;
        try {
            result = corpus.compactDatabase();
        } catch (DataAccessException exception) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, "puzzle_corpus_unavailable");
        }
        return switch (result) {
            case STARTED -> current();
            case ALREADY_RUNNING -> error(HttpStatus.CONFLICT, "compaction_running");
            case IMPORT_RUNNING -> error(HttpStatus.CONFLICT, "import_running");
            case INSUFFICIENT_DISK -> error(HttpStatus.CONFLICT, "insufficient_disk");
        };
    }

    private ResponseEntity<?> authorizeChange(HttpServletRequest request, String sealedSession) {
        if (!LoopbackRequestPolicy.isSameOrigin(request)) {
            return ApiError.refused();
        }
        return deny(sessionAuthorizer.authorize(sealedSession));
    }

    private ResponseEntity<?> current() {
        try {
            return ResponseEntity.ok()
                    .cacheControl(CacheControl.noStore())
                    .body(response(corpus.status(), level.state()));
        } catch (DataAccessException exception) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, "puzzle_corpus_unavailable");
        }
    }

    private static CorpusResponse response(PuzzleCorpus.Status status, PuzzleLevel.State level) {
        PuzzleLevel.Rating rating = level.rating();
        PuzzleCorpus.StoredSnapshot stored = status.stored();
        PuzzleCorpus.UpdateCheck check = status.lastCheck();
        PuzzleCorpus.ImportProgress progress = status.latestImport();
        PuzzleCorpus.Compaction compaction = status.compaction();
        return new CorpusResponse(
                new StorageResponse(
                        status.storage().databaseBytes(),
                        status.storage().usableBytes(),
                        status.storage().requiredFreeBytes(),
                        status.storage().reclaimableBytes(),
                        status.storage().compactFreeBytes()),
                stored == null ? null : new StoredResponse(
                        stored.snapshotDate().toString(),
                        stored.sourceUrl(),
                        stored.downloadChecksum(),
                        stored.importerVersion(),
                        stored.recordCount(),
                        stored.importedAt().toString()),
                check == null ? null : new CheckResponse(
                        check.checkedAt().toString(),
                        check.remoteSnapshotDate().toString(),
                        check.remoteBytes(),
                        check.updateAvailable()),
                progress == null ? null : new ImportResponse(
                        progress.importId(),
                        Phase.from(progress.phase()),
                        progress.failureCode(),
                        progress.snapshotDate().toString(),
                        progress.sourceBytes(),
                        progress.downloadedBytes(),
                        progress.consumedBytes(),
                        progress.processedRecords(),
                        progress.insertedPuzzles(),
                        progress.updatedPuzzles(),
                        progress.unchangedPuzzles(),
                        progress.rejectedRecords(),
                        progress.conflictingRecords(),
                        progress.filteredRecords(),
                        progress.removedPuzzles(),
                        progress.retainedPuzzles(),
                        progress.sourceDeleted(),
                        progress.startedAt().toString(),
                        progress.updatedAt().toString(),
                        progress.completedAt() == null ? null : progress.completedAt().toString()),
                status.issues().stream()
                        .map(issue -> new IssueResponse(
                                issue.recordNumber(),
                                IssueKind.from(issue.kind()),
                                issue.externalId(),
                                issue.reason()))
                        .toList(),
                compaction == null ? null : new CompactionResponse(
                        CompactionPhase.from(compaction.phase()),
                        compaction.bytesBefore(),
                        compaction.bytesAfter(),
                        compaction.finishedAt() == null ? null : compaction.finishedAt().toString()),
                status.filter() == null ? null : new FilterResponse(
                        status.filter().lowRating(), status.filter().highRating(),
                        status.filter().maxDeviation(), status.filter().minPopularity(),
                        status.filter().minPlays()),
                status.fileKept(),
                new LevelResponse(level.automatic(), level.waiting(), rating == null ? null : new LevelRatingResponse(
                        rating.best(), rating.current(), rating.checkedAt().toString(),
                        rating.range().low(), rating.range().high())));
    }

    private static ResponseEntity<ApiError> deny(LichessSessionAuthorization authorization) {
        return switch (authorization.type()) {
            case CONNECTED, LOCAL -> null;
            case DISCONNECTED -> {
                var response = ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                        .cacheControl(CacheControl.noStore());
                if (authorization.clearCookie()) {
                    response.header(
                            HttpHeaders.SET_COOKIE, LichessSessionCookies.cleared().toString());
                }
                yield response.body(new ApiError("not_connected"));
            }
            case RATE_LIMITED, UPSTREAM_UNAVAILABLE -> error(
                    HttpStatus.SERVICE_UNAVAILABLE, "session_unavailable");
        };
    }

    private static ResponseEntity<ApiError> error(HttpStatus status, String code) {
        return ApiError.of(status, code);
    }

    public record CorpusResponse(
            StorageResponse storage,
            @Nullable StoredResponse stored,
            @Nullable CheckResponse lastCheck,
            @Nullable ImportResponse latestImport,
            List<IssueResponse> issues,
            @Nullable CompactionResponse compaction,
            @Nullable FilterResponse filter,
            boolean fileKept,
            LevelResponse level) {}

    /** {@code waiting}: the library does not have the level's ratings yet. {@code rating} is null until Lichess gave one. */
    public record LevelResponse(boolean automatic, boolean waiting, @Nullable LevelRatingResponse rating) {}

    /** The Lichess puzzle rating the level follows, and the ratings it keeps; {@code high} is exclusive. */
    public record LevelRatingResponse(int best, int current, String checkedAt, int low, int high) {}

    /**
     * Both ratings are null for every rating; {@code highRating} is exclusive. {@code automatic}
     * follows the Lichess puzzle rating instead of the given ratings; missing means false.
     */
    public record FilterRequest(
            @Nullable Integer lowRating,
            @Nullable Integer highRating,
            @Nullable Integer maxDeviation,
            @Nullable Integer minPopularity,
            @Nullable Integer minPlays,
            @Nullable Boolean automatic) {}

    /** The library's filter, as {@link FilterRequest} names it. */
    public record FilterResponse(
            @Nullable Integer lowRating,
            @Nullable Integer highRating,
            int maxDeviation,
            int minPopularity,
            int minPlays) {}

    /** {@code puzzles} and {@code databaseBytes} are null when no snapshot on this Mac can tell. */
    public record PreviewResponse(
            @Nullable Long puzzles,
            @Nullable Long databaseBytes,
            long removedPuzzles,
            long keptForHistory,
            long placesReset) {}

    public record StorageResponse(
            long databaseBytes,
            long usableBytes,
            long requiredFreeBytes,
            long reclaimableBytes,
            long compactFreeBytes) {}

    /** {@code finishedAt} is null while it runs; {@code bytesAfter} is null unless it compacted. */
    public record CompactionResponse(
            CompactionPhase phase,
            long bytesBefore,
            @Nullable Long bytesAfter,
            @Nullable String finishedAt) {}

    public record StoredResponse(
            String snapshotDate,
            String sourceUrl,
            String downloadChecksum,
            String importerVersion,
            long recordCount,
            String importedAt) {}

    public record CheckResponse(
            String checkedAt, String remoteSnapshotDate, long remoteBytes, boolean updateAvailable) {}

    public record ImportResponse(
            long id,
            Phase phase,
            @Nullable String failureCode,
            String snapshotDate,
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
            String startedAt,
            String updatedAt,
            @Nullable String completedAt) {}

    public record IssueResponse(
            long recordNumber, IssueKind kind, @Nullable String externalId, String reason) {}

    /** An import's phase, written in lower case. */
    public enum Phase {
        DOWNLOADING,
        IMPORTING,
        FINALIZING,
        PAUSED,
        FAILED,
        VERIFIED;

        /** The value for PuzzleCorpus.Phase; the compiler requires a case for each of its values. */
        static Phase from(PuzzleCorpus.Phase value) {
            return switch (value) {
                case DOWNLOADING -> DOWNLOADING;
                case IMPORTING -> IMPORTING;
                case FINALIZING -> FINALIZING;
                case PAUSED -> PAUSED;
                case FAILED -> FAILED;
                case VERIFIED -> VERIFIED;
            };
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    /** What Check and compact is doing or how it ended, written in lower case. */
    public enum CompactionPhase {
        CHECKING,
        COMPACTING,
        COMPACTED,
        DAMAGED,
        FAILED;

        /** The value for PuzzleCorpus.CompactionPhase; the compiler requires a case for each. */
        static CompactionPhase from(PuzzleCorpus.CompactionPhase value) {
            return switch (value) {
                case CHECKING -> CHECKING;
                case COMPACTING -> COMPACTING;
                case COMPACTED -> COMPACTED;
                case DAMAGED -> DAMAGED;
                case FAILED -> FAILED;
            };
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    /** Why a source record was not applied, written in lower case. */
    public enum IssueKind {
        REJECTED,
        CONFLICT;

        /** The value for PuzzleCorpus.IssueKind; the compiler requires a case for each of its values. */
        static IssueKind from(PuzzleCorpus.IssueKind value) {
            return switch (value) {
                case REJECTED -> REJECTED;
                case CONFLICT -> CONFLICT;
            };
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }
}
