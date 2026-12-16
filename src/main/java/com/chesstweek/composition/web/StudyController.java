package com.chesstweek.composition.web;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.function.Function;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.dao.DataAccessException;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.gamereview.PositionAnalysis;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.training.OpeningExplorer;
import com.chesstweek.web.LichessSessionCookies;
import com.chesstweek.web.LoopbackRequestPolicy;

/**
 * "Study this variation" (Stage 10 Part 4): the variation's main line from Lichess Masters, the
 * Masters games that reached it, a Masters game's full moves, and Stockfish's continuation after
 * theory. Each one makes outbound requests or runs the engine, so each is a same-origin POST. The
 * request is validated before the session is checked, and the Lichess token stays on the server.
 */
@RestController
public final class StudyController {

    private static final String START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final OpeningExplorer openingExplorer;
    private final PositionAnalysis positionAnalysis;

    StudyController(
            LichessSessionAuthorizer sessionAuthorizer,
            OpeningExplorer openingExplorer,
            PositionAnalysis positionAnalysis) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.openingExplorer = openingExplorer;
        this.positionAnalysis = positionAnalysis;
    }

    /** The variation from {@code from} (the standard start when null) through {@code moves}. */
    @PostMapping("/api/study/variation")
    public ResponseEntity<?> variation(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @RequestBody(required = false) VariationRequest body) {
        if (!LoopbackRequestPolicy.isSameOrigin(request)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }
        Optional<ExplorerLine> line = body == null ? Optional.empty() : variationLine(body);
        if (line.isEmpty()) {
            return error(HttpStatus.BAD_REQUEST, "invalid_study_request");
        }
        return withSession(sealedSession, authorization -> {
            StudyMainLine.Outcome outcome;
            try {
                outcome = StudyMainLine.walk(
                        line.get().end(),
                        position -> authorization.useAccessToken(token -> openingExplorer.masters(token, position)));
            } catch (DataAccessException exception) {
                return error(HttpStatus.SERVICE_UNAVAILABLE, "lichess_unavailable");
            }
            return switch (outcome) {
                case StudyMainLine.Failed failed -> lichessFailure(
                        failed.answer().status(), failed.answer().retryAfterSeconds());
                case StudyMainLine.Walked walked -> ok(VariationResponse.from(line.get(), walked.walk()));
            };
        });
    }

    /** Stockfish's best line from a position, after the main line runs out of theory. */
    @PostMapping("/api/study/engine-line")
    public ResponseEntity<?> engineLine(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @RequestBody(required = false) EngineLineRequest body) {
        if (!LoopbackRequestPolicy.isSameOrigin(request)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }
        Optional<ExplorerPosition> position = body == null ? Optional.empty() : ExplorerPosition.parse(body.fen());
        if (position.isEmpty()) {
            return error(HttpStatus.BAD_REQUEST, "invalid_study_request");
        }
        return withAccount(sealedSession, authorization -> {
            PositionAnalysis.Result result = positionAnalysis.bestLine(position.get());
            return switch (result.status()) {
                case READY -> {
                    List<MoveResponse> moves = legalPrefix(position.get(), result.moves());
                    yield moves.isEmpty()
                            ? error(HttpStatus.SERVICE_UNAVAILABLE, "engine_failed")
                            : ok(new EngineLineResponse(moves, result.centipawns(), result.mate()));
                }
                case NO_PROFILE -> error(HttpStatus.CONFLICT, "engine_profile_missing");
                case PROFILE_OUTDATED -> error(HttpStatus.CONFLICT, "engine_profile_outdated");
                case ENGINE_BUSY -> error(HttpStatus.SERVICE_UNAVAILABLE, "engine_busy");
                case ENGINE_UNAVAILABLE -> error(HttpStatus.SERVICE_UNAVAILABLE, "engine_unavailable");
                case FAILED -> error(HttpStatus.SERVICE_UNAVAILABLE, "engine_failed");
            };
        });
    }

    /** The moves of one Lichess Masters game, downloaded once and saved after that. */
    @PostMapping("/api/study/masters-games/{gameId}")
    public ResponseEntity<?> mastersGame(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @PathVariable("gameId") String gameId) {
        if (!LoopbackRequestPolicy.isSameOrigin(request)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }
        if (!OpeningExplorer.validGameId(gameId)) {
            return error(HttpStatus.BAD_REQUEST, "invalid_study_request");
        }
        return withSession(sealedSession, authorization -> {
            OpeningExplorer.GameAnswer answer = authorization.useAccessToken(
                    token -> openingExplorer.mastersGame(token, gameId));
            return switch (answer.status()) {
                case SUCCESS -> {
                    OpeningExplorer.MastersGame game = answer.game();
                    ExplorerPosition start = ExplorerPosition.parse(START_FEN).orElseThrow();
                    List<String> shown = game.movesUci().subList(
                            0, Math.min(game.movesUci().size(), ExplorerLine.MAX_MOVES));
                    Optional<ExplorerLine> line = ExplorerLine.play(start, shown);
                    yield line.isEmpty()
                            ? error(HttpStatus.BAD_GATEWAY, "invalid_lichess_response")
                            : ok(MastersGameResponse.from(game, line.get()));
                }
                case NOT_FOUND -> error(HttpStatus.NOT_FOUND, "masters_game_not_found");
                case UNAUTHORIZED -> lichessFailure(OpeningExplorer.Answer.Status.UNAUTHORIZED, null);
                case RATE_LIMITED -> lichessFailure(
                        OpeningExplorer.Answer.Status.RATE_LIMITED, answer.retryAfterSeconds());
                case INVALID_RESPONSE -> lichessFailure(OpeningExplorer.Answer.Status.INVALID_RESPONSE, null);
                case UNAVAILABLE -> lichessFailure(OpeningExplorer.Answer.Status.UNAVAILABLE, null);
            };
        });
    }

    private static Optional<ExplorerLine> variationLine(VariationRequest body) {
        Optional<ExplorerPosition> start = ExplorerPosition.parse(body.from() == null ? START_FEN : body.from());
        if (start.isEmpty() || body.moves() == null || body.moves().size() > ExplorerLine.MAX_MOVES) {
            return Optional.empty();
        }
        return ExplorerLine.play(start.get(), body.moves());
    }

    /** Engine output is untrusted: only the legal moves at the start of its line are kept. */
    private static List<MoveResponse> legalPrefix(ExplorerPosition start, List<String> moves) {
        var legal = new ArrayList<MoveResponse>();
        ExplorerPosition position = start;
        for (String uci : moves) {
            Optional<ExplorerLine> step = ExplorerLine.play(position, List.of(uci));
            if (step.isEmpty()) {
                break;
            }
            ExplorerLine.Step played = step.get().steps().getFirst();
            legal.add(MoveResponse.from(played));
            position = played.position();
        }
        return legal;
    }

    /** For a request that uses Lichess itself, such as its token. */
    private ResponseEntity<?> withSession(
            String sealedSession, Function<LichessSessionAuthorization, ResponseEntity<?>> connected) {
        return answer(sessionAuthorizer.authorizeConnected(sealedSession), true, connected);
    }

    /** For a request that needs only the account, which the local profile names without Lichess. */
    private ResponseEntity<?> withAccount(
            String sealedSession, Function<LichessSessionAuthorization, ResponseEntity<?>> action) {
        return answer(sessionAuthorizer.authorize(sealedSession), false, action);
    }

    private ResponseEntity<?> answer(
            LichessSessionAuthorization authorization,
            boolean needsLichess, Function<LichessSessionAuthorization, ResponseEntity<?>> connected) {
        return switch (authorization.type()) {
            case CONNECTED -> connected.apply(authorization);
            case LOCAL -> needsLichess ? notConnectedLocal() : connected.apply(authorization);
            case DISCONNECTED -> {
                var response = ResponseEntity.status(HttpStatus.UNAUTHORIZED).cacheControl(CacheControl.noStore());
                if (authorization.clearCookie()) {
                    response.header(HttpHeaders.SET_COOKIE, LichessSessionCookies.cleared().toString());
                }
                yield response.body(new ErrorResponse("not_connected"));
            }
            case RATE_LIMITED, UPSTREAM_UNAVAILABLE -> error(HttpStatus.SERVICE_UNAVAILABLE, "session_unavailable");
        };
    }

    private static ResponseEntity<?> lichessFailure(OpeningExplorer.Answer.Status status, Long retryAfterSeconds) {
        return switch (status) {
            case RATE_LIMITED -> ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .cacheControl(CacheControl.noStore())
                    .header(HttpHeaders.RETRY_AFTER, Long.toString(retryAfterSeconds == null ? 60 : retryAfterSeconds))
                    .body(new ErrorResponse("lichess_rate_limited"));
            case UNAUTHORIZED -> error(HttpStatus.BAD_GATEWAY, "lichess_explorer_refused");
            case INVALID_RESPONSE -> error(HttpStatus.BAD_GATEWAY, "invalid_lichess_response");
            case UNAVAILABLE, SUCCESS -> error(HttpStatus.SERVICE_UNAVAILABLE, "lichess_unavailable");
        };
    }

    /** The account is known, but Lichess is not connected for a request that needs it. */
    private static ResponseEntity<?> notConnectedLocal() {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED).cacheControl(CacheControl.noStore())
                .body(new ErrorResponse("not_connected"));
    }

    private static ResponseEntity<?> ok(Object body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }

    private static ResponseEntity<?> error(HttpStatus status, String code) {
        return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).body(new ErrorResponse(code));
    }

    public record VariationRequest(String from, List<String> moves) {}

    public record EngineLineRequest(String fen) {}

    public record ErrorResponse(String error) {}

    public record MoveResponse(String uci, String san, String fen) {

        static MoveResponse from(ExplorerLine.Step step) {
            return new MoveResponse(step.uci(), step.san(), step.position().fen());
        }
    }

    public record MainLineMoveResponse(String uci, String san, String fen, long games) {}

    public record PlayerResponse(String name, Integer rating, String title) {

        static PlayerResponse from(OpeningExplorer.Player player) {
            return new PlayerResponse(player.name(), player.rating(), player.title());
        }
    }

    public record GameSummaryResponse(String id, PlayerResponse white, PlayerResponse black, String winner, Integer year) {}

    public record OpeningResponse(String eco, String name) {}

    /**
     * {@code ending} is "left_theory", "repetition", "ply_limit", or "interrupted"; {@code games} are the Masters
     * games that reached the variation's position, most relevant first.
     */
    public record VariationResponse(
            String start,
            List<MoveResponse> variation,
            String fen,
            OpeningResponse opening,
            long positionGames,
            List<MainLineMoveResponse> mainLine,
            String ending,
            List<GameSummaryResponse> games,
            boolean stale) {

        static VariationResponse from(ExplorerLine line, StudyMainLine.Walk walk) {
            return new VariationResponse(
                    line.start().fen(),
                    line.steps().stream()
                            .map(MoveResponse::from)
                            .toList(),
                    line.end().fen(),
                    walk.opening() == null ? null : new OpeningResponse(walk.opening().eco(), walk.opening().name()),
                    walk.positionGames(),
                    walk.steps().stream()
                            .map(step -> new MainLineMoveResponse(step.uci(), step.san(), step.fen(), step.games()))
                            .toList(),
                    switch (walk.ending()) {
                        case LEFT_THEORY -> "left_theory";
                        case REPETITION -> "repetition";
                        case PLY_LIMIT -> "ply_limit";
                        case INTERRUPTED -> "interrupted";
                    },
                    walk.games().stream()
                            .map(game -> new GameSummaryResponse(
                                    game.id(),
                                    PlayerResponse.from(game.white()),
                                    PlayerResponse.from(game.black()),
                                    game.winner(),
                                    game.year()))
                            .toList(),
                    walk.stale());
        }
    }

    /** The score is from White's side: centipawns or moves to mate, never both. */
    public record EngineLineResponse(List<MoveResponse> moves, Integer centipawns, Integer mate) {}

    /** {@code moves} holds at most the first {@value ExplorerLine#MAX_MOVES} of {@code totalPlies}. */
    public record MastersGameResponse(
            String id,
            PlayerResponse white,
            PlayerResponse black,
            String result,
            Integer year,
            String event,
            List<MoveResponse> moves,
            int totalPlies) {

        static MastersGameResponse from(OpeningExplorer.MastersGame game, ExplorerLine line) {
            return new MastersGameResponse(
                    game.id(),
                    PlayerResponse.from(game.white()),
                    PlayerResponse.from(game.black()),
                    game.result(),
                    game.year(),
                    game.event(),
                    line.steps().stream()
                            .map(MoveResponse::from)
                            .toList(),
                    game.movesUci().size());
        }
    }
}
