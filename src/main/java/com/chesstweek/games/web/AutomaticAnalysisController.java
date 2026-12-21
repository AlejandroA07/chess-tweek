package com.chesstweek.games.web;

import java.util.Locale;

import jakarta.servlet.http.HttpServletRequest;

import com.fasterxml.jackson.annotation.JsonValue;
import org.jspecify.annotations.Nullable;

import org.springframework.dao.DataAccessException;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.games.api.AutomaticAnalysis;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.web.ApiError;
import com.chesstweek.web.LichessSessionCookies;
import com.chesstweek.web.LoopbackRequestPolicy;

/**
 * Turns the automatic analysis of the owner's Chess.com games on and off, and reports it. Every
 * request needs the sealed Lichess session; requests that change state also need the local
 * same-origin check.
 */
@RestController
public final class AutomaticAnalysisController {

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final AutomaticAnalysis automaticAnalysis;

    AutomaticAnalysisController(
            LichessSessionAuthorizer sessionAuthorizer, AutomaticAnalysis automaticAnalysis) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.automaticAnalysis = automaticAnalysis;
    }

    @GetMapping("/api/analysis/automatic")
    public ResponseEntity<?> status(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession) {
        var authorization = sessionAuthorizer.authorize(sealedSession);
        ResponseEntity<ApiError> denied = deny(authorization);
        if (denied != null) {
            return denied;
        }
        return statusResponse(authorization.accountId());
    }

    @PostMapping("/api/analysis/automatic/start")
    public ResponseEntity<?> start(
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
        if (automaticAnalysis.start(authorization.accountId())
                == AutomaticAnalysis.StartOutcome.BUSY) {
            return error(HttpStatus.CONFLICT, "automatic_analysis_busy");
        }
        return statusResponse(authorization.accountId());
    }

    @PostMapping("/api/analysis/automatic/stop")
    public ResponseEntity<?> stop(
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
        automaticAnalysis.stop(authorization.accountId());
        return statusResponse(authorization.accountId());
    }

    private ResponseEntity<?> statusResponse(String accountId) {
        AutomaticAnalysis.Status status;
        try {
            status = automaticAnalysis.status(accountId);
        } catch (DataAccessException exception) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, "analysis_unavailable");
        }
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(new StatusResponse(
                        AutomaticState.from(status.state()),
                        status.eligible(),
                        status.analyzed(),
                        status.skipped(),
                        status.current() == null ? null : status.current().id(),
                        status.pass() == null ? null : GameAnalysisController.JobPass.from(status.pass()),
                        status.judged(),
                        status.total(),
                        status.waitReason() == null ? null : AutomaticWaitReason.from(status.waitReason()),
                        status.resumesAt() == null ? null : status.resumesAt().toString(),
                        status.problem() == null ? null : AutomaticProblem.from(status.problem())));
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

    public record StatusResponse(
            AutomaticState state,
            int eligible,
            int analyzed,
            int skipped,
            @Nullable String currentGameId,
            GameAnalysisController.@Nullable JobPass pass,
            int judged,
            int total,
            @Nullable AutomaticWaitReason waitReason,
            @Nullable String resumesAt,
            @Nullable AutomaticProblem problem) {}

    /** Where the automatic analysis stands, written in lower case. */
    public enum AutomaticState {
        OFF,
        ANALYZING,
        WAITING,
        FINISHED,
        HALTED;

        /** The value for AutomaticAnalysis.State; the compiler requires a case for each of its values. */
        static AutomaticState from(AutomaticAnalysis.State value) {
            return switch (value) {
                case OFF -> OFF;
                case ANALYZING -> ANALYZING;
                case WAITING -> WAITING;
                case FINISHED -> FINISHED;
                case HALTED -> HALTED;
            };
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    /** Why the automatic analysis waits, written in lower case. */
    public enum AutomaticWaitReason {
        REST,
        OWNER_USING_ENGINE;

        /** The value for AutomaticAnalysis.WaitReason; the compiler requires a case for each of its values. */
        static AutomaticWaitReason from(AutomaticAnalysis.WaitReason value) {
            return switch (value) {
                case REST -> REST;
                case OWNER_USING_ENGINE -> OWNER_USING_ENGINE;
            };
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    /** Why the automatic analysis halted, written in lower case. */
    public enum AutomaticProblem {
        ENGINE_UNAVAILABLE,
        ENGINE_FAILED,
        NO_PROFILE,
        PROFILE_OUTDATED,
        STORAGE_FAILED;

        /** The value for AutomaticAnalysis.Problem; the compiler requires a case for each of its values. */
        static AutomaticProblem from(AutomaticAnalysis.Problem value) {
            return switch (value) {
                case ENGINE_UNAVAILABLE -> ENGINE_UNAVAILABLE;
                case ENGINE_FAILED -> ENGINE_FAILED;
                case NO_PROFILE -> NO_PROFILE;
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
