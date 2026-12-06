package com.chesstweek.composition.web;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.function.Supplier;
import java.util.regex.Pattern;

import jakarta.servlet.http.HttpServletRequest;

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
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.training.Repertoires;
import com.chesstweek.training.Repertoires.RepertoireException;

/**
 * Opening repertoires (Stage 11): the list, one repertoire with its moves, adding and removing
 * moves, PGN import and export, and coverage. Writes are same-origin only and validate their input
 * before the session check; every repertoire is scoped to the connected account. The coverage
 * check asks the Lichess explorer with the owner's token on the server; the token never reaches
 * the page.
 */
@RestController
public final class RepertoireController {

    private static final Pattern ID = Pattern.compile("[1-9][0-9]{0,17}");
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
                && Repertoires.validName(body.name())
                && color.isPresent()
                && body.startMoves() != null
                && body.startMoves().size() <= Repertoires.MAX_START_MOVES
                && body.startMoves().stream().allMatch(move -> move != null && UCI.matcher(move).matches());
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid, accountId -> refused(() ->
                TrainingRequests.created(DetailBody.from(
                        repertoires.create(accountId, body.name(), color.get(), body.startMoves())))));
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
                && Repertoires.validName(body.name())
                && body.coverageTarget() != null
                && body.coverageTarget() >= 1
                && body.coverageTarget() <= Repertoires.MAX_TARGET;
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid, accountId -> refused(() ->
                TrainingRequests.ok(DetailBody.from(
                        repertoires.update(accountId, Long.parseLong(id), body.name(), body.coverageTarget())))));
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

    @PostMapping("/api/repertoires/{id}/moves")
    public ResponseEntity<?> addMove(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("id") String id,
            @RequestBody(required = false) MoveRequest body) {
        boolean valid = ID.matcher(id).matches()
                && body != null
                && ExplorerPosition.parse(body.fen()).isPresent()
                && body.uci() != null
                && UCI.matcher(body.uci()).matches();
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid, accountId -> refused(() ->
                TrainingRequests.ok(DetailBody.from(
                        repertoires.addMove(accountId, Long.parseLong(id), new Repertoires.MoveAt(body.fen(), body.uci()))))));
    }

    @DeleteMapping("/api/repertoires/{id}/moves")
    public ResponseEntity<?> removeMove(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("id") String id,
            @RequestParam(name = "fen", defaultValue = "") String fen,
            @RequestParam(name = "uci", defaultValue = "") String uci) {
        boolean valid = ID.matcher(id).matches()
                && ExplorerPosition.parse(fen).isPresent()
                && UCI.matcher(uci).matches();
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid, accountId -> refused(() ->
                TrainingRequests.ok(DetailBody.from(
                        repertoires.removeMove(accountId, Long.parseLong(id), new Repertoires.MoveAt(fen, uci))))));
    }

    @PostMapping("/api/repertoires/{id}/import")
    public ResponseEntity<?> importPgn(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("id") String id,
            @RequestBody(required = false) ImportRequest body) {
        boolean valid = ID.matcher(id).matches()
                && body != null
                && body.pgn() != null
                && !body.pgn().isBlank()
                && body.pgn().length() <= Repertoires.MAX_PGN_LENGTH;
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid, accountId -> refused(() ->
                TrainingRequests.ok(ImportBody.from(
                        repertoires.importPgn(accountId, Long.parseLong(id), body.pgn())))));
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

    private static ResponseEntity<?> refused(Supplier<ResponseEntity<?>> action) {
        try {
            return action.get();
        } catch (RepertoireException exception) {
            return switch (exception.reason()) {
                case NOT_FOUND -> notFound();
                case NAME_TAKEN -> TrainingRequests.error(HttpStatus.CONFLICT, TrainingErrorCodes.REPERTOIRE_NAME_TAKEN);
                case TOO_MANY_REPERTOIRES -> TrainingRequests.error(HttpStatus.CONFLICT, TrainingErrorCodes.TOO_MANY_REPERTOIRES);
                case TOO_MANY_MOVES -> TrainingRequests.error(HttpStatus.CONFLICT, TrainingErrorCodes.TOO_MANY_REPERTOIRE_MOVES);
                case NOT_IN_REPERTOIRE -> TrainingRequests.error(HttpStatus.CONFLICT, TrainingErrorCodes.NOT_IN_REPERTOIRE);
                case ALREADY_PREPARED -> TrainingRequests.error(HttpStatus.CONFLICT, TrainingErrorCodes.MOVE_ALREADY_PREPARED);
                case ILLEGAL_MOVE -> TrainingRequests.error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.ILLEGAL_MOVE);
                case UNREADABLE_PGN -> TrainingRequests.error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.UNREADABLE_PGN);
            };
        }
    }

    private static ResponseEntity<?> notFound() {
        return TrainingRequests.error(HttpStatus.NOT_FOUND, TrainingErrorCodes.REPERTOIRE_NOT_FOUND);
    }

    private static ResponseEntity<?> invalid() {
        return TrainingRequests.error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
    }

    public record CreateRequest(String name, String color, List<String> startMoves) {}

    public record UpdateRequest(String name, Long coverageTarget) {}

    public record MoveRequest(String fen, String uci) {}

    public record ImportRequest(String pgn) {}

    public record ListResponse(List<SummaryBody> repertoires, int limit) {}

    public record SummaryBody(
            long id,
            String name,
            String color,
            List<String> startMoves,
            int moveCount,
            long coverageTarget,
            Instant updatedAt) {

        static SummaryBody from(Repertoires.Summary summary) {
            return new SummaryBody(
                    summary.id(),
                    summary.name(),
                    summary.color().value(),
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

    public record ImportBody(
            DetailBody detail,
            int games,
            int added,
            int alreadyThere,
            int skippedAlternatives,
            int notesAdded,
            int notesKept,
            int illegalLines,
            boolean truncated) {

        static ImportBody from(Repertoires.ImportResult result) {
            return new ImportBody(
                    DetailBody.from(result.detail()),
                    result.games(),
                    result.added(),
                    result.alreadyThere(),
                    result.skippedAlternatives(),
                    result.notesAdded(),
                    result.notesKept(),
                    result.illegalLines(),
                    result.truncated());
        }
    }

    public record GapBody(String kind, List<String> path, String fen, String uci, String san, long games) {}

    public record CoverageBody(
            long target,
            long startGames,
            int coveredPercent,
            String stop,
            Long retryAfterSeconds,
            int checkedPositions,
            List<GapBody> gaps) {

        static CoverageBody from(Repertoires.Coverage coverage) {
            return new CoverageBody(
                    coverage.target(),
                    coverage.startGames(),
                    coverage.coveredPercent(),
                    coverage.stop().name().toLowerCase(java.util.Locale.ROOT),
                    coverage.retryAfterSeconds(),
                    coverage.checkedPositions(),
                    coverage.gaps().stream()
                            .map(gap -> new GapBody(
                                    gap.kind().name().toLowerCase(java.util.Locale.ROOT),
                                    gap.path(),
                                    gap.fen(),
                                    gap.uci(),
                                    gap.san(),
                                    gap.games()))
                            .toList());
        }
    }
}
