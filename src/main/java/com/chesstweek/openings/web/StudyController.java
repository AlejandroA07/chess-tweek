package com.chesstweek.openings.web;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.function.Function;

import jakarta.servlet.http.HttpServletRequest;
import org.jspecify.annotations.Nullable;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.games.api.PositionAnalysis;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.web.ApiError;
import com.chesstweek.web.LichessSessionCookies;
import com.chesstweek.web.LoopbackRequestPolicy;

/**
 * Stockfish's best line from one position, for repertoire training. It runs the engine, so it is a
 * same-origin POST, and the request is validated before the session is checked.
 */
@RestController
public final class StudyController {

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final PositionAnalysis positionAnalysis;

    StudyController(
            LichessSessionAuthorizer sessionAuthorizer,
            PositionAnalysis positionAnalysis) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.positionAnalysis = positionAnalysis;
    }

    /** Stockfish's best line from a position. */
    @PostMapping("/api/study/engine-line")
    public ResponseEntity<?> engineLine(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @RequestBody(required = false) EngineLineRequest body) {
        if (!LoopbackRequestPolicy.isSameOrigin(request)) {
            return ApiError.refused();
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

    /** The request needs only the account, which the local profile names without Lichess. */
    private ResponseEntity<?> withAccount(
            String sealedSession, Function<LichessSessionAuthorization, ResponseEntity<?>> action) {
        LichessSessionAuthorization authorization = sessionAuthorizer.authorize(sealedSession);
        return switch (authorization.type()) {
            case CONNECTED, LOCAL -> action.apply(authorization);
            case DISCONNECTED -> {
                var response = ResponseEntity.status(HttpStatus.UNAUTHORIZED).cacheControl(CacheControl.noStore());
                if (authorization.clearCookie()) {
                    response.header(HttpHeaders.SET_COOKIE, LichessSessionCookies.cleared().toString());
                }
                yield response.body(new ApiError("not_connected"));
            }
            case RATE_LIMITED, UPSTREAM_UNAVAILABLE -> error(HttpStatus.SERVICE_UNAVAILABLE, "session_unavailable");
        };
    }

    private static ResponseEntity<?> ok(Object body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }

    private static ResponseEntity<?> error(HttpStatus status, String code) {
        return ApiError.of(status, code);
    }

    public record EngineLineRequest(String fen) {}

    public record MoveResponse(String uci, String san, String fen) {

        static MoveResponse from(ExplorerLine.Step step) {
            return new MoveResponse(step.uci(), step.san(), step.position().fen());
        }
    }

    /** The score is from White's side: centipawns or moves to mate, never both. */
    public record EngineLineResponse(List<MoveResponse> moves, @Nullable Integer centipawns, @Nullable Integer mate) {}
}
