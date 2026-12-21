package com.chesstweek.games.web;

import java.util.List;
import java.util.Locale;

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
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.games.api.GameAnalysis;
import com.chesstweek.games.api.GameRef;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.web.ApiError;
import com.chesstweek.web.GameJson;
import com.chesstweek.web.LichessSessionCookies;
import com.chesstweek.web.LoopbackRequestPolicy;

/**
 * Starts, reports, and cancels the single running game analysis. Every request needs the
 * sealed Lichess session; requests that change state also need the local same-origin check.
 */
@RestController
public final class GameAnalysisController {

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final GameAnalysis gameAnalysis;

    GameAnalysisController(LichessSessionAuthorizer sessionAuthorizer, GameAnalysis gameAnalysis) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.gameAnalysis = gameAnalysis;
    }

    @PostMapping("/api/games/{source}/{gameId}/analyses")
    public ResponseEntity<?> start(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @PathVariable("source") String sourceText,
            @PathVariable("gameId") String gameId,
            @RequestBody(required = false) StartRequest body) {
        if (!LoopbackRequestPolicy.isSameOrigin(request)) {
            return ApiError.refused();
        }
        GameAnalysis.Perspective perspective = body == null ? null : perspective(body.perspective());
        GameRef game = GameRef.parse(sourceText, gameId).orElse(null);
        if (game == null || perspective == null) {
            return error(HttpStatus.BAD_REQUEST, "invalid_analysis_request");
        }
        var authorization = sessionAuthorizer.authorize(sealedSession);
        ResponseEntity<ApiError> denied = deny(authorization);
        if (denied != null) {
            return denied;
        }
        GameAnalysis.StartResult result;
        try {
            result = gameAnalysis.start(authorization.accountId(), game, perspective);
        } catch (DataAccessException exception) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, "analysis_unavailable");
        }
        return switch (result.outcome()) {
            case STARTED -> ResponseEntity.status(HttpStatus.ACCEPTED)
                    .cacheControl(CacheControl.noStore())
                    .body(new JobEnvelope(job(result.job())));
            case GAME_NOT_FOUND -> error(HttpStatus.NOT_FOUND, "game_not_found");
            case NOT_ELIGIBLE -> error(HttpStatus.CONFLICT, "analysis_not_supported");
            case BUSY -> error(HttpStatus.CONFLICT, "analysis_busy");
            case NO_PROFILE -> error(HttpStatus.CONFLICT, "engine_profile_missing");
            case ALREADY_ANALYZED -> error(HttpStatus.CONFLICT, "already_analyzed");
        };
    }

    @GetMapping("/api/analysis")
    public ResponseEntity<?> current(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession) {
        var authorization = sessionAuthorizer.authorize(sealedSession);
        ResponseEntity<ApiError> denied = deny(authorization);
        if (denied != null) {
            return denied;
        }
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(new JobEnvelope(
                        gameAnalysis.current(authorization.accountId()).map(GameAnalysisController::job).orElse(null)));
    }

    @PostMapping("/api/analysis/cancel")
    public ResponseEntity<?> cancel(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession) {
        if (!LoopbackRequestPolicy.isSameOrigin(request)) {
            return ApiError.refused();
        }
        var authorization = sessionAuthorizer.authorize(sealedSession);
        ResponseEntity<ApiError> denied = deny(authorization);
        if (denied != null) {
            return denied;
        }
        return gameAnalysis.cancel(authorization.accountId())
                .<ResponseEntity<?>>map(job -> ResponseEntity.ok()
                        .cacheControl(CacheControl.noStore())
                        .body(new JobEnvelope(job(job))))
                .orElseGet(() -> error(HttpStatus.CONFLICT, "no_running_analysis"));
    }

    private static GameAnalysis.Perspective perspective(String value) {
        if (value == null) {
            return null;
        }
        return switch (value) {
            case "my_moves" -> GameAnalysis.Perspective.MY_MOVES;
            case "opponent_moves" -> GameAnalysis.Perspective.OPPONENT_MOVES;
            case "both" -> GameAnalysis.Perspective.BOTH;
            default -> null;
        };
    }

    private static JobResponse job(GameAnalysis.Job job) {
        return new JobResponse(
                job.game().id(),
                GameJson.GameSite.of(job.game().source().value()),
                JobPerspective.from(job.perspective()),
                JobState.from(job.state()),
                JobPass.from(job.pass()),
                job.judged(),
                job.total(),
                job.failure() == null ? null : JobFailure.from(job.failure()),
                job.startedAt().toString(),
                job.finishedAt() == null ? null : job.finishedAt().toString(),
                job.versionIds());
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

    public record StartRequest(String perspective) {}

    public record JobEnvelope(JobResponse job) {}

    public record JobResponse(
            String gameId,
            GameJson.GameSite source,
            JobPerspective perspective,
            JobState state,
            JobPass pass,
            int judged,
            int total,
            @Nullable JobFailure failure,
            String startedAt,
            @Nullable String finishedAt,
            List<Long> versionIds) {}

    /** Whose moves an analysis judges, written in lower case. */
    public enum JobPerspective {
        MY_MOVES,
        OPPONENT_MOVES,
        BOTH;

        /** The value for GameAnalysis.Perspective; the compiler requires a case for each of its values. */
        static JobPerspective from(GameAnalysis.Perspective value) {
            return switch (value) {
                case MY_MOVES -> MY_MOVES;
                case OPPONENT_MOVES -> OPPONENT_MOVES;
                case BOTH -> BOTH;
            };
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    /** Where an analysis stands, written in lower case. */
    public enum JobState {
        RUNNING,
        COMPLETED,
        FAILED,
        CANCELED;

        /** The value for GameAnalysis.State; the compiler requires a case for each of its values. */
        static JobState from(GameAnalysis.State value) {
            return switch (value) {
                case RUNNING -> RUNNING;
                case COMPLETED -> COMPLETED;
                case FAILED -> FAILED;
                case CANCELED -> CANCELED;
            };
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    /** The pass an analysis is in, written in lower case. */
    public enum JobPass {
        STARTING,
        QUICK,
        DEEP,
        SAVING;

        /** The value for GameAnalysis.Pass; the compiler requires a case for each of its values. */
        static JobPass from(GameAnalysis.Pass value) {
            return switch (value) {
                case STARTING -> STARTING;
                case QUICK -> QUICK;
                case DEEP -> DEEP;
                case SAVING -> SAVING;
            };
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    /** Why an analysis failed, written in lower case. */
    public enum JobFailure {
        ENGINE_BUSY,
        ENGINE_UNAVAILABLE,
        ENGINE_FAILED,
        PROFILE_OUTDATED,
        STORAGE_FAILED;

        /** The value for GameAnalysis.Failure; the compiler requires a case for each of its values. */
        static JobFailure from(GameAnalysis.Failure value) {
            return switch (value) {
                case ENGINE_BUSY -> ENGINE_BUSY;
                case ENGINE_UNAVAILABLE -> ENGINE_UNAVAILABLE;
                case ENGINE_FAILED -> ENGINE_FAILED;
                case PROFILE_OUTDATED -> PROFILE_OUTDATED;
                case STORAGE_FAILED -> STORAGE_FAILED;
            };
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }
}
