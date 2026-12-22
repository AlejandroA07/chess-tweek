package com.chesstweek.accounts.web;

import java.io.UncheckedIOException;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.function.Supplier;

import jakarta.servlet.http.HttpServletRequest;

import com.fasterxml.jackson.annotation.JsonValue;
import org.jspecify.annotations.Nullable;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.shared.database.DatabaseBackups;
import com.chesstweek.web.TrainingRequests;

/**
 * The owner's backups in Settings (docs/specs/backup-restore.md): listing them, making one, and
 * choosing one to restore at the next start, or cancelling that. Like every Settings action, each
 * request needs the owner's profile or Lichess session, and a change must come from the app's own
 * page. A request names a backup only by a name the server listed; files are never addressed by path.
 */
@RestController
public final class BackupController {

    static final String BACKUP_RUNNING = "backup_running";
    static final String BACKUP_NOT_FOUND = "backup_not_found";
    static final String INSUFFICIENT_DISK = "insufficient_disk";
    static final String BACKUP_UNAVAILABLE = "backup_unavailable";

    private final LichessSessionAuthorizer sessions;
    private final DatabaseBackups backups;

    BackupController(LichessSessionAuthorizer sessions, DatabaseBackups backups) {
        this.sessions = sessions;
        this.backups = backups;
    }

    @GetMapping("/api/backups")
    public ResponseEntity<?> list(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession) {
        return TrainingRequests.read(sessions, sealedSession, account -> answer(() -> TrainingRequests.ok(state())));
    }

    @PostMapping("/api/backups")
    public ResponseEntity<?> create(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession) {
        return TrainingRequests.write(request, sessions, sealedSession, true, account -> answer(() -> {
            try {
                backups.create();
                return TrainingRequests.created(state());
            } catch (DatabaseBackups.BackupException exception) {
                return switch (exception.failure()) {
                    case BUSY -> TrainingRequests.error(HttpStatus.CONFLICT, BACKUP_RUNNING);
                    case INSUFFICIENT_DISK -> TrainingRequests.error(HttpStatus.INSUFFICIENT_STORAGE, INSUFFICIENT_DISK);
                    case FAILED -> TrainingRequests.error(HttpStatus.SERVICE_UNAVAILABLE, BACKUP_UNAVAILABLE);
                };
            }
        }));
    }

    /** Chooses the backup to restore at the next start; nothing changes until then. */
    @PutMapping("/api/backups/restore")
    public ResponseEntity<?> requestRestore(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @RequestBody(required = false) RestoreRequest body) {
        boolean valid = body != null && body.backup() != null && body.backup().length() <= 80;
        return TrainingRequests.write(request, sessions, sealedSession, valid, account -> answer(() ->
                backups.requestRestore(body.backup())
                        ? TrainingRequests.ok(state())
                        : TrainingRequests.error(HttpStatus.NOT_FOUND, BACKUP_NOT_FOUND)));
    }

    @DeleteMapping("/api/backups/restore")
    public ResponseEntity<?> cancelRestore(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession) {
        return TrainingRequests.write(request, sessions, sealedSession, true, account -> answer(() -> {
            backups.cancelRestore();
            return TrainingRequests.ok(state());
        }));
    }

    /** A backup folder that cannot be read or written is reported without its detail. */
    private static ResponseEntity<?> answer(Supplier<ResponseEntity<?>> action) {
        try {
            return action.get();
        } catch (UncheckedIOException exception) {
            return TrainingRequests.error(HttpStatus.SERVICE_UNAVAILABLE, BACKUP_UNAVAILABLE);
        }
    }

    private BackupsResponse state() {
        return new BackupsResponse(
                backups.list().stream().map(BackupResponse::from).toList(),
                backups.kept(),
                backups.pendingRestore().orElse(null),
                backups.lastRestore().map(LastRestoreResponse::from).orElse(null));
    }

    public record RestoreRequest(@Nullable String backup) {}

    /** {@code pendingRestore} names the backup that replaces the database at the next start. */
    public record BackupsResponse(
            List<BackupResponse> backups,
            int kept,
            @Nullable String pendingRestore,
            @Nullable LastRestoreResponse lastRestore) {}

    /** {@code beforeRestore} marks the safety backup made just before a restore. */
    public record BackupResponse(String name, Instant createdAt, long bytes, boolean beforeRestore) {

        static BackupResponse from(DatabaseBackups.Backup backup) {
            return new BackupResponse(backup.name(), backup.createdAt(), backup.bytes(), backup.beforeRestore());
        }
    }

    /** {@code failure} is null when the restore replaced the database. */
    public record LastRestoreResponse(
            String backup,
            @Nullable String safetyBackup,
            Instant at,
            @Nullable RestoreFailure failure) {

        static LastRestoreResponse from(DatabaseBackups.RestoreReport report) {
            return new LastRestoreResponse(
                    report.backup(),
                    report.safetyBackup(),
                    report.at(),
                    report.failure() == null ? null : RestoreFailure.from(report.failure()));
        }
    }

    public enum RestoreFailure {
        BACKUP_MISSING,
        BACKUP_DAMAGED,
        BACKUP_NEWER,
        SAFETY_BACKUP_FAILED,
        REPLACE_FAILED;

        static RestoreFailure from(DatabaseBackups.RestoreFailure failure) {
            return switch (failure) {
                case BACKUP_MISSING -> BACKUP_MISSING;
                case BACKUP_DAMAGED -> BACKUP_DAMAGED;
                case BACKUP_NEWER -> BACKUP_NEWER;
                case SAFETY_BACKUP_FAILED -> SAFETY_BACKUP_FAILED;
                case REPLACE_FAILED -> REPLACE_FAILED;
            };
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }
}
