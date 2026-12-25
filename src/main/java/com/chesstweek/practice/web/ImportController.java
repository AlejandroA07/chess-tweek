package com.chesstweek.practice.web;

import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

import com.fasterxml.jackson.annotation.JsonValue;
import jakarta.servlet.http.HttpServletRequest;
import org.jspecify.annotations.Nullable;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.practice.api.Imports;
import com.chesstweek.web.TrainingErrorCodes;
import com.chesstweek.web.TrainingRequests;

import static com.chesstweek.web.TrainingRequests.created;
import static com.chesstweek.web.TrainingRequests.error;
import static com.chesstweek.web.TrainingRequests.ok;

/**
 * The Imported page (docs/specs/imported-page.md). Every endpoint is scoped to the authorized
 * account, and every write requires the same local origin and valid input first. The text is
 * untrusted: its length is checked here and its content by the reader.
 */
@RestController
@RequestMapping("/api/imports")
public final class ImportController {

    private static final Pattern GAME_ID = Pattern.compile("[a-z0-9]{16}");
    private static final Pattern UCI = Pattern.compile("[a-h][1-8][a-h][1-8][qrbn]?");
    /** The preview lists this many skipped entries; the count covers all of them. */
    private static final int LISTED_SKIPPED = 50;

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final Imports imports;

    ImportController(LichessSessionAuthorizer sessionAuthorizer, Imports imports) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.imports = imports;
    }

    @GetMapping
    public ResponseEntity<?> list(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession) {
        return TrainingRequests.read(sessionAuthorizer, sealedSession, account -> ok(new ImportListResponse(
                imports.list(account).stream()
                        .map(item -> new ImportSummaryResponse(item.id(), item.title(), item.createdAt(),
                                item.games(), item.positions(), item.done()))
                        .toList())));
    }

    @PostMapping("/preview")
    public ResponseEntity<?> preview(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @RequestBody(required = false) PreviewRequest body) {
        boolean valid = body != null && validText(body.text());
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid, account -> {
            Imports.Preview preview = imports.preview(body.text());
            if (preview.outcome() == Imports.ReadOutcome.TOO_MANY) {
                return error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.IMPORT_TOO_LARGE);
            }
            return ok(new ImportPreviewResponse(preview.games(), preview.positions(), preview.withSolution(),
                    preview.skipped().size(), preview.skipped().stream()
                            .limit(LISTED_SKIPPED)
                            .map(item -> new SkippedImportResponse(item.number(), item.label(),
                                    ImportSkipReason.valueOf(item.reason().name()), item.detail()))
                            .toList()));
        });
    }

    @PostMapping
    public ResponseEntity<?> create(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @RequestBody(required = false) CreateImportRequest body) {
        boolean valid = body != null && Imports.validTitle(body.title()) && validText(body.text());
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid, account -> {
            Imports.CreateResult result = imports.create(account, body.title(), body.text());
            return switch (result.outcome()) {
                case CREATED -> created(new ImportCreatedResponse(result.importId()));
                case EMPTY -> error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.IMPORT_EMPTY);
                case TOO_MANY -> error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.IMPORT_TOO_LARGE);
                case FULL -> error(HttpStatus.CONFLICT, TrainingErrorCodes.TOO_MANY_IMPORTS);
            };
        });
    }

    @GetMapping("/{importId}")
    public ResponseEntity<?> detail(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("importId") long importId) {
        return TrainingRequests.read(sessionAuthorizer, sealedSession, account -> imports.detail(account, importId)
                .<ResponseEntity<?>>map(detail -> ok(new ImportDetailResponse(
                        detail.id(), detail.title(), detail.createdAt(),
                        detail.games().stream().map(ImportController::game).toList(),
                        detail.positions().stream().map(ImportController::position).toList())))
                .orElseGet(ImportController::notFound));
    }

    @DeleteMapping("/{importId}")
    public ResponseEntity<?> delete(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("importId") long importId) {
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, importId > 0, account ->
                switch (imports.delete(account, importId)) {
                    case DELETED -> noContent();
                    case NOT_FOUND -> notFound();
                    case ANALYSIS_RUNNING -> error(HttpStatus.CONFLICT, TrainingErrorCodes.ANALYSIS_BUSY);
                });
    }

    @GetMapping("/games/{gameId}")
    public ResponseEntity<?> importedGame(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("gameId") String gameId) {
        if (!GAME_ID.matcher(gameId).matches()) {
            return error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
        }
        return TrainingRequests.read(sessionAuthorizer, sealedSession, account -> imports.game(account, gameId)
                .<ResponseEntity<?>>map(detail -> ok(new ImportedGameDetailResponse(
                        detail.importId(), detail.importTitle(), game(detail.game()))))
                .orElseGet(ImportController::notFound));
    }

    @PostMapping("/{importId}/positions/{number}/moves/{ply}")
    public ResponseEntity<?> move(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("importId") long importId,
            @PathVariable("number") int number,
            @PathVariable("ply") int ply,
            @RequestBody(required = false) ImportMoveRequest body) {
        boolean valid = importId > 0 && number > 0 && ply >= 0
                && body != null && body.move() != null && UCI.matcher(body.move()).matches();
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid, account -> {
            Imports.MoveResult result = imports.move(account, importId, number, ply, body.move());
            return switch (result.outcome()) {
                case CORRECT -> ok(new ImportMoveResponse(ImportMoveOutcome.CORRECT, result.reply()));
                case SOLVED -> ok(new ImportMoveResponse(ImportMoveOutcome.SOLVED, result.reply()));
                case WRONG -> ok(new ImportMoveResponse(ImportMoveOutcome.WRONG, null));
                case ILLEGAL -> error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.ILLEGAL_MOVE);
                case NOT_FOUND -> notFound();
            };
        });
    }

    @PostMapping("/{importId}/positions/{number}/solution")
    public ResponseEntity<?> solution(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("importId") long importId,
            @PathVariable("number") int number) {
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, importId > 0 && number > 0, account ->
                imports.showSolution(account, importId, number)
                        .<ResponseEntity<?>>map(moves -> ok(new ImportSolutionResponse(moves)))
                        .orElseGet(ImportController::notFound));
    }

    @PostMapping("/{importId}/positions/{number}/seen")
    public ResponseEntity<?> seen(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("importId") long importId,
            @PathVariable("number") int number) {
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, importId > 0 && number > 0, account ->
                imports.markSeen(account, importId, number) ? noContent() : notFound());
    }

    @PostMapping("/{importId}/restart")
    public ResponseEntity<?> restart(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("importId") long importId) {
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, importId > 0, account ->
                imports.restart(account, importId) ? noContent() : notFound());
    }

    private static boolean validText(@Nullable String text) {
        return text != null && !text.isBlank() && text.length() <= Imports.MAX_TEXT;
    }

    private static ResponseEntity<?> noContent() {
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    private static ResponseEntity<?> notFound() {
        return error(HttpStatus.NOT_FOUND, TrainingErrorCodes.IMPORT_NOT_FOUND);
    }

    private static ImportedGameResponse game(Imports.Game game) {
        return new ImportedGameResponse(game.gameId(), game.white(), game.black(), game.whiteRating(),
                game.blackRating(), game.event(), game.playedOn(), game.result(), game.moves());
    }

    private static ImportedPositionResponse position(Imports.Position position) {
        return new ImportedPositionResponse(position.number(), position.fen(), position.name(), position.comment(),
                position.solverMoves(),
                position.progress() == null ? null : ImportProgress.valueOf(position.progress().name()));
    }

    public record PreviewRequest(String text) {}

    public record CreateImportRequest(String title, String text) {}

    public record ImportMoveRequest(String move) {}

    public record ImportListResponse(List<ImportSummaryResponse> imports) {}

    public record ImportSummaryResponse(
            long id, String title, Instant createdAt, int games, int positions, int done) {}

    /** {@code skipped} lists the first of the {@code skippedCount} entries that cannot be imported. */
    public record ImportPreviewResponse(
            int games, int positions, int withSolution, int skippedCount, List<SkippedImportResponse> skipped) {}

    public record SkippedImportResponse(int number, String label, ImportSkipReason reason, @Nullable String detail) {}

    public record ImportCreatedResponse(long id) {}

    public record ImportDetailResponse(
            long id,
            String title,
            Instant createdAt,
            List<ImportedGameResponse> games,
            List<ImportedPositionResponse> positions) {}

    public record ImportedGameDetailResponse(long importId, String importTitle, ImportedGameResponse game) {}

    public record ImportedGameResponse(
            String gameId,
            String white,
            String black,
            @Nullable Integer whiteRating,
            @Nullable Integer blackRating,
            @Nullable String event,
            @Nullable String playedOn,
            String result,
            int moves) {}

    /** The solution stays on the server: {@code solverMoves} is 0 for a position that is only shown. */
    public record ImportedPositionResponse(
            int number,
            String fen,
            @Nullable String name,
            @Nullable String comment,
            int solverMoves,
            @Nullable ImportProgress progress) {}

    public record ImportMoveResponse(ImportMoveOutcome outcome, @Nullable String reply) {}

    public record ImportSolutionResponse(List<String> moves) {}

    /** Why an entry is skipped, written in lower case. */
    public enum ImportSkipReason {
        ILLEGAL_MOVE,
        UNREADABLE_POSITION,
        OTHER_VARIANT,
        NO_MOVES,
        TOO_LONG;

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    /** How the owner left a position, written in lower case. */
    public enum ImportProgress {
        SOLVED,
        SHOWN,
        SEEN;

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    /** What a legal move was, written in lower case. */
    public enum ImportMoveOutcome {
        CORRECT,
        SOLVED,
        WRONG;

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }
}
