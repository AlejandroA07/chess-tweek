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

import com.chesstweek.games.api.EngineBenchmark;
import com.chesstweek.games.api.EngineHealth;
import com.chesstweek.games.api.EngineProfile;
import com.chesstweek.games.api.EngineStatus;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.web.ApiError;
import com.chesstweek.web.LichessSessionCookies;
import com.chesstweek.web.LoopbackRequestPolicy;

@RestController
public final class EngineController {

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final EngineHealth engineHealth;
    private final EngineBenchmark engineBenchmark;

    EngineController(
            LichessSessionAuthorizer sessionAuthorizer,
            EngineHealth engineHealth,
            EngineBenchmark engineBenchmark) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.engineHealth = engineHealth;
        this.engineBenchmark = engineBenchmark;
    }

    @GetMapping("/api/engine")
    public ResponseEntity<?> status(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession) {
        ResponseEntity<ApiError> denied = deny(sessionAuthorizer.authorize(sealedSession));
        if (denied != null) {
            return denied;
        }
        try {
            return ok(engineHealth.status(), engineHealth.browserStandsIn(), engineBenchmark.currentProfile().orElse(null));
        } catch (DataAccessException exception) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, "engine_profile_unavailable");
        }
    }

    @PostMapping("/api/engine/health-checks")
    public ResponseEntity<?> check(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession) {
        if (!LoopbackRequestPolicy.isSameOrigin(request)) {
            return ApiError.refused();
        }
        ResponseEntity<ApiError> denied = deny(sessionAuthorizer.authorize(sealedSession));
        if (denied != null) {
            return denied;
        }
        EngineStatus status = engineHealth.check();
        if (status.state() == EngineStatus.State.BUSY) {
            return error(HttpStatus.CONFLICT, "engine_busy");
        }
        try {
            return ok(status, engineHealth.browserStandsIn(), engineBenchmark.currentProfile().orElse(null));
        } catch (DataAccessException exception) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, "engine_profile_unavailable");
        }
    }

    @PostMapping("/api/engine/benchmarks")
    public ResponseEntity<?> benchmark(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession) {
        if (!LoopbackRequestPolicy.isSameOrigin(request)) {
            return ApiError.refused();
        }
        ResponseEntity<ApiError> denied = deny(sessionAuthorizer.authorize(sealedSession));
        if (denied != null) {
            return denied;
        }
        EngineBenchmark.BenchmarkResult result;
        try {
            result = engineBenchmark.run();
        } catch (DataAccessException exception) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, "engine_profile_unavailable");
        }
        EngineStatus status = result.engine();
        if (status.state() == EngineStatus.State.BUSY) {
            return error(HttpStatus.CONFLICT, "engine_busy");
        }
        if (status.state() != EngineStatus.State.READY) {
            return error(HttpStatus.CONFLICT, "engine_not_ready");
        }
        if (result.profile() == null) {
            return error(HttpStatus.BAD_GATEWAY, "benchmark_failed");
        }
        // The browser's engine is measured only while it stands in; the Mac's state is still told.
        boolean standsIn = EngineProfile.isBrowserEngine(status.engineName());
        return ok(standsIn ? engineHealth.status() : status, standsIn, result.profile());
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

    private static ResponseEntity<EngineResponse> ok(
            EngineStatus status, boolean browserStandsIn, EngineProfile profile) {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(new EngineResponse(
                        EngineState.from(status.state()),
                        status.path(),
                        status.engineName(),
                        browserStandsIn,
                        profile == null ? null : new ProfileResponse(
                                profile.id(),
                                profile.engineName(),
                                profile.threads(),
                                profile.hashMb(),
                                profile.multiPv(),
                                profile.benchmarkPositions(),
                                profile.benchmarkNodesPerPosition(),
                                profile.nodesPerSecond(),
                                profile.quickTargetMs(),
                                profile.deepTargetMs(),
                                profile.quickNodes(),
                                profile.deepNodes(),
                                profile.createdAt().toString())));
    }

    private static ResponseEntity<ApiError> error(HttpStatus status, String code) {
        return ApiError.of(status, code);
    }

    /** The state is the Mac's own Stockfish's; the profile is of whichever engine answers now. */
    public record EngineResponse(
            EngineState state,
            @Nullable String path,
            @Nullable String engineName,
            boolean browserStandsIn,
            @Nullable ProfileResponse profile) {}

    public record ProfileResponse(
            long id,
            String engineName,
            int threads,
            int hashMb,
            int multiPv,
            int benchmarkPositions,
            long benchmarkNodesPerPosition,
            long nodesPerSecond,
            int quickTargetMs,
            int deepTargetMs,
            long quickNodes,
            long deepNodes,
            String createdAt) {}

    /** What the last engine check found, written in lower case. */
    public enum EngineState {
        NOT_CHECKED,
        READY,
        NOT_INSTALLED,
        NOT_EXECUTABLE,
        UNSUPPORTED_ENGINE,
        NOT_RESPONDING,
        BUSY;

        /** The value for EngineStatus.State; the compiler requires a case for each of its values. */
        static EngineState from(EngineStatus.State value) {
            return switch (value) {
                case NOT_CHECKED -> NOT_CHECKED;
                case READY -> READY;
                case NOT_INSTALLED -> NOT_INSTALLED;
                case NOT_EXECUTABLE -> NOT_EXECUTABLE;
                case UNSUPPORTED_ENGINE -> UNSUPPORTED_ENGINE;
                case NOT_RESPONDING -> NOT_RESPONDING;
                case BUSY -> BUSY;
            };
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }
}
