package com.chesstweek.openings.web;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.function.Supplier;
import java.util.regex.Pattern;

import com.fasterxml.jackson.annotation.JsonValue;
import jakarta.servlet.http.HttpServletRequest;
import org.jspecify.annotations.Nullable;

import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.openings.api.OpeningNotes;
import com.chesstweek.openings.api.Repertoires.RepertoireException;
import com.chesstweek.openings.api.Repertoires;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.web.TrainingErrorCodes;
import com.chesstweek.web.TrainingRequests;

/**
 * Opening repertoires (docs/specs/my-repertoires.md): the list, creating, renaming, and deleting a
 * repertoire, one repertoire with its moves, saving the moves the owner plays on the board and
 * deleting them, PGN export, and coverage. Writes are same-origin only and validate their input
 * before the session check; every repertoire is scoped to the connected account. The coverage
 * check asks the Lichess explorer with the owner's token on the server; the token never reaches
 * the page.
 */
@RestController
public final class RepertoireController {

    private static final Pattern ID = Pattern.compile("[1-9][0-9]{0,17}");
    /** Room for the longest line, in UCI with commas. */
    private static final int MAX_LINE_PARAMETER = ExplorerLine.MAX_MOVES * 6;
    private static final Pattern UCI = Pattern.compile("[a-h][1-8][a-h][1-8][qrbn]?");

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final Repertoires repertoires;

    RepertoireController(LichessSessionAuthorizer sessionAuthorizer, Repertoires repertoires) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.repertoires = repertoires;
    }

    @GetMapping("/api/repertoires")
    public ResponseEntity<?> list(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession) {
        return TrainingRequests.read(sessionAuthorizer, sealedSession, accountId -> TrainingRequests.ok(
                new ListResponse(
                        repertoires.list(accountId).stream().map(SummaryBody::from).toList(),
                        Repertoires.MAX_REPERTOIRES)));
    }

    @PostMapping("/api/repertoires")
    public ResponseEntity<?> create(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @RequestBody(required = false) CreateRequest body) {
        Optional<Repertoires.Color> color = body == null ? Optional.empty() : Repertoires.Color.fromValue(body.color());
        boolean valid = body != null
                && validTitle(body.name(), body.subname(), body.note())
                && color.isPresent()
                && validLine(body.startMoves(), Repertoires.MAX_START_MOVES)
                && validLine(body.moves(), ExplorerLine.MAX_MOVES);
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid, accountId -> refused(() ->
                TrainingRequests.created(DetailBody.from(
                        repertoires.create(accountId, new Repertoires.Title(body.name(), body.subname(), body.note()),
                                color.get(), body.startMoves(), body.moves())))));
    }

    @GetMapping("/api/repertoires/{id}")
    public ResponseEntity<?> detail(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("id") String id) {
        if (!ID.matcher(id).matches()) {
            return invalid();
        }
        return TrainingRequests.read(sessionAuthorizer, sealedSession, accountId ->
                repertoires.detail(accountId, Long.parseLong(id))
                        .<ResponseEntity<?>>map(detail -> TrainingRequests.ok(DetailBody.from(detail)))
                        .orElseGet(RepertoireController::notFound));
    }

    @PutMapping("/api/repertoires/{id}")
    public ResponseEntity<?> update(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("id") String id,
            @RequestBody(required = false) UpdateRequest body) {
        boolean valid = ID.matcher(id).matches()
                && body != null
                && validTitle(body.name(), body.subname(), body.note())
                && body.coverageTarget() != null
                && body.coverageTarget() >= 1
                && body.coverageTarget() <= Repertoires.MAX_TARGET;
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid, accountId -> refused(() ->
                TrainingRequests.ok(DetailBody.from(
                        repertoires.update(accountId, Long.parseLong(id),
                                new Repertoires.Title(body.name(), body.subname(), body.note()), body.coverageTarget())))));
    }

    /** Saves the moves of a line from the repertoire's start. */
    @PostMapping("/api/repertoires/{id}/moves")
    public ResponseEntity<?> addLine(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("id") String id,
            @RequestBody(required = false) AddLineRequest body) {
        boolean valid = ID.matcher(id).matches()
                && body != null
                && validLine(body.line(), ExplorerLine.MAX_MOVES)
                && !body.line().isEmpty();
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid, accountId -> refused(() ->
                TrainingRequests.ok(DetailBody.from(
                        repertoires.addLine(accountId, Long.parseLong(id), body.line(), body.replace())))));
    }

    /** Deletes the last move of a line from the repertoire's start, with the moves only it led to. */
    @DeleteMapping("/api/repertoires/{id}/moves")
    public ResponseEntity<?> removeMove(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("id") String id,
            @RequestParam(name = "line", defaultValue = "") String text) {
        List<String> line = text.length() > MAX_LINE_PARAMETER ? List.of() : List.of(text.split(",", -1));
        boolean valid = ID.matcher(id).matches() && !line.isEmpty() && validLine(line, ExplorerLine.MAX_MOVES);
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid, accountId -> refused(() ->
                TrainingRequests.ok(DetailBody.from(repertoires.removeMove(accountId, Long.parseLong(id), line)))));
    }

    @DeleteMapping("/api/repertoires/{id}")
    public ResponseEntity<?> delete(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("id") String id) {
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, ID.matcher(id).matches(), accountId ->
                refused(() -> {
                    repertoires.delete(accountId, Long.parseLong(id));
                    return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
                }));
    }

    @GetMapping("/api/repertoires/{id}/export")
    public ResponseEntity<?> exportPgn(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("id") String id) {
        if (!ID.matcher(id).matches()) {
            return invalid();
        }
        return TrainingRequests.read(sessionAuthorizer, sealedSession, accountId ->
                repertoires.exportPgn(accountId, Long.parseLong(id))
                        .<ResponseEntity<?>>map(pgn -> ResponseEntity.ok()
                                .cacheControl(CacheControl.noStore())
                                .contentType(new MediaType("application", "x-chess-pgn", StandardCharsets.UTF_8))
                                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment()
                                        .filename("repertoire-" + id + ".pgn")
                                        .build()
                                        .toString())
                                .header("X-Content-Type-Options", "nosniff")
                                .body(pgn))
                        .orElseGet(RepertoireController::notFound));
    }

    @GetMapping("/api/repertoires/{id}/coverage")
    public ResponseEntity<?> coverage(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("id") String id) {
        if (!ID.matcher(id).matches()) {
            return invalid();
        }
        return TrainingRequests.readConnected(sessionAuthorizer, sealedSession, authorization -> refused(() ->
                TrainingRequests.ok(CoverageBody.from(authorization.useAccessToken(token ->
                        repertoires.coverage(authorization.accountId(), Long.parseLong(id), token))))));
    }

    private static boolean validTitle(String name, String subname, String note) {
        return Repertoires.validName(name) && Repertoires.validSubname(subname) && OpeningNotes.validText(note);
    }

    private static boolean validLine(List<String> line, int longest) {
        return line != null
                && line.size() <= longest
                && line.stream().allMatch(move -> move != null && UCI.matcher(move).matches());
    }

    private static ResponseEntity<?> refused(Supplier<ResponseEntity<?>> action) {
        try {
            return action.get();
        } catch (RepertoireException exception) {
            return switch (exception.reason()) {
                case NOT_FOUND -> notFound();
                case NAME_TAKEN -> TrainingRequests.error(HttpStatus.CONFLICT, TrainingErrorCodes.REPERTOIRE_NAME_TAKEN);
                case TOO_MANY_REPERTOIRES -> TrainingRequests.error(HttpStatus.CONFLICT, TrainingErrorCodes.TOO_MANY_REPERTOIRES);
                case TOO_MANY_MOVES -> TrainingRequests.error(HttpStatus.CONFLICT, TrainingErrorCodes.TOO_MANY_REPERTOIRE_MOVES);
                case MOVE_CONFLICT -> TrainingRequests.error(HttpStatus.CONFLICT, TrainingErrorCodes.REPERTOIRE_MOVE_CONFLICT);
                case ILLEGAL_MOVE -> TrainingRequests.error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.ILLEGAL_MOVE);
            };
        }
    }

    private static ResponseEntity<?> notFound() {
        return TrainingRequests.error(HttpStatus.NOT_FOUND, TrainingErrorCodes.REPERTOIRE_NOT_FOUND);
    }

    private static ResponseEntity<?> invalid() {
        return TrainingRequests.error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
    }

    public record CreateRequest(
            String name, String subname, String note, String color, List<String> startMoves, List<String> moves) {}

    public record UpdateRequest(String name, String subname, String note, Long coverageTarget) {}

    public record AddLineRequest(List<String> line, boolean replace) {}

    public record ListResponse(List<SummaryBody> repertoires, int limit) {}

    public record SummaryBody(
            long id,
            String name,
            String subname,
            String note,
            RepertoireColor color,
            List<String> startMoves,
            int moveCount,
            long coverageTarget,
            Instant updatedAt) {

        static SummaryBody from(Repertoires.Summary summary) {
            return new SummaryBody(
                    summary.id(),
                    summary.name(),
                    summary.subname(),
                    summary.note(),
                    RepertoireColor.from(summary.color()),
                    summary.startSan(),
                    summary.moveCount(),
                    summary.coverageTarget(),
                    summary.updatedAt());
        }
    }

    public record MoveBody(String from, String uci, String san, String to, boolean ownerMove) {}

    public record DetailBody(SummaryBody repertoire, String startFen, List<String> startUci, List<MoveBody> moves) {

        static DetailBody from(Repertoires.Detail detail) {
            return new DetailBody(
                    SummaryBody.from(detail.summary()),
                    detail.startFen(),
                    detail.startUci(),
                    detail.moves().stream()
                            .map(move -> new MoveBody(move.fromFen(), move.uci(), move.san(), move.toFen(), move.ownerMove()))
                            .toList());
        }
    }

    public record GapBody(
            GapKind kind, List<String> path, String fen, @Nullable String afterSan, @Nullable String uci, @Nullable String san,
            long games) {}

    public record CoverageBody(
            long target,
            long startGames,
            int coveredPercent,
            CoverageStop stop,
            @Nullable Long retryAfterSeconds,
            int checkedPositions,
            List<GapBody> gaps) {

        static CoverageBody from(Repertoires.Coverage coverage) {
            return new CoverageBody(
                    coverage.target(),
                    coverage.startGames(),
                    coverage.coveredPercent(),
                    CoverageStop.from(coverage.stop()),
                    coverage.retryAfterSeconds(),
                    coverage.checkedPositions(),
                    coverage.gaps().stream()
                            .map(gap -> new GapBody(
                                    GapKind.from(gap.kind()),
                                    gap.path(),
                                    gap.fen(),
                                    gap.afterSan(),
                                    gap.uci(),
                                    gap.san(),
                                    gap.games()))
                            .toList());
        }
    }

    /** The side a repertoire is for, written in lower case. */
    public enum RepertoireColor {
        WHITE,
        BLACK;

        /** The value for Repertoires.Color; the compiler requires a case for each of its values. */
        static RepertoireColor from(Repertoires.Color value) {
            return switch (value) {
                case WHITE -> WHITE;
                case BLACK -> BLACK;
            };
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    /** What a coverage gap is missing, written in lower case. */
    public enum GapKind {
        OWN_MOVE,
        REPLY,
        UNLISTED;

        /** The value for Repertoires.GapKind; the compiler requires a case for each of its values. */
        static GapKind from(Repertoires.GapKind value) {
            return switch (value) {
                case OWN_MOVE -> OWN_MOVE;
                case REPLY -> REPLY;
                case UNLISTED -> UNLISTED;
            };
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    /** Why a coverage check stopped, written in lower case. */
    public enum CoverageStop {
        COMPLETE,
        RATE_LIMITED,
        UNAVAILABLE,
        UNFINISHED;

        /** The value for Repertoires.CoverageStop; the compiler requires a case for each of its values. */
        static CoverageStop from(Repertoires.CoverageStop value) {
            return switch (value) {
                case COMPLETE -> COMPLETE;
                case RATE_LIMITED -> RATE_LIMITED;
                case UNAVAILABLE -> UNAVAILABLE;
                case UNFINISHED -> UNFINISHED;
            };
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }
}
