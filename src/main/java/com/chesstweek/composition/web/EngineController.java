package com.chesstweek.composition.web;

import java.nio.file.InvalidPathException;
import java.nio.file.Path;
import java.util.regex.Pattern;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.dao.DataAccessException;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.accounts.api.StockfishChoice;
import com.chesstweek.gamereview.EngineBenchmark;
import com.chesstweek.gamereview.EngineHealth;
import com.chesstweek.gamereview.EngineProfile;
import com.chesstweek.gamereview.EngineStatus;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.web.LichessSessionCookies;
import com.chesstweek.web.LoopbackRequestPolicy;

@RestController
public final class EngineController {

    /** Control characters, including NUL, never belong in a path the owner types. */
    private static final Pattern CONTROL = Pattern.compile("\\p{Cntrl}");

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final EngineHealth engineHealth;
    private final EngineBenchmark engineBenchmark;
    private final StockfishChoice stockfishChoice;

    EngineController(
            LichessSessionAuthorizer sessionAuthorizer,
            EngineHealth engineHealth,
            EngineBenchmark engineBenchmark,
            StockfishChoice stockfishChoice) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.engineHealth = engineHealth;
        this.engineBenchmark = engineBenchmark;
        this.stockfishChoice = stockfishChoice;
    }

    @GetMapping("/api/engine")
    public ResponseEntity<?> status(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession) {
        ResponseEntity<EngineError> denied = deny(sessionAuthorizer.authorize(sealedSession));
        if (denied != null) {
            return denied;
        }
        try {
            return ok(engineHealth.status(), engineBenchmark.currentProfile().orElse(null));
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
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }
        ResponseEntity<EngineError> denied = deny(sessionAuthorizer.authorize(sealedSession));
        if (denied != null) {
            return denied;
        }
        EngineStatus status = engineHealth.check();
        if (status.state() == EngineStatus.State.BUSY) {
            return error(HttpStatus.CONFLICT, "engine_busy");
        }
        try {
            return ok(status, engineBenchmark.currentProfile().orElse(null));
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
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }
        ResponseEntity<EngineError> denied = deny(sessionAuthorizer.authorize(sealedSession));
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
        try {
            return ok(status, result.profile());
        } catch (DataAccessException exception) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, "engine_profile_unavailable");
        }
    }

    /**
     * Chooses the Stockfish file the owner typed in Settings (Part 3.2). The file is run once for
     * the handshake and kept only when it answers as Stockfish; otherwise nothing changes and the
     * answer names the state the check ended in.
     */
    @PutMapping("/api/engine/location")
    public ResponseEntity<?> choose(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @RequestBody(required = false) LocationRequest body) {
        if (!LoopbackRequestPolicy.isSameOrigin(request)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }
        ResponseEntity<EngineError> denied = deny(sessionAuthorizer.authorize(sealedSession));
        if (denied != null) {
            return denied;
        }
        Path file = requestedPath(body);
        if (file == null) {
            return error(HttpStatus.BAD_REQUEST, "invalid_path");
        }
        try {
            EngineStatus status = engineHealth.choose(file);
            if (status.state() == EngineStatus.State.BUSY) {
                return error(HttpStatus.CONFLICT, "engine_busy");
            }
            if (status.state() != EngineStatus.State.READY) {
                return ResponseEntity.unprocessableContent()
                        .cacheControl(CacheControl.noStore())
                        .body(new LocationRejection("location_rejected", state(status.state())));
            }
            return ok(status, engineBenchmark.currentProfile().orElse(null));
        } catch (DataAccessException exception) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, "engine_profile_unavailable");
        }
    }

    /** Forgets the chosen file, so the app finds Stockfish itself again. */
    @DeleteMapping("/api/engine/location")
    public ResponseEntity<?> forget(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession) {
        if (!LoopbackRequestPolicy.isSameOrigin(request)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }
        ResponseEntity<EngineError> denied = deny(sessionAuthorizer.authorize(sealedSession));
        if (denied != null) {
            return denied;
        }
        try {
            return ok(engineHealth.forgetChoice(), engineBenchmark.currentProfile().orElse(null));
        } catch (DataAccessException exception) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, "engine_profile_unavailable");
        }
    }

    private static ResponseEntity<EngineError> deny(LichessSessionAuthorization authorization) {
        return switch (authorization.type()) {
            case CONNECTED, LOCAL -> null;
            case DISCONNECTED -> {
                var response = ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                        .cacheControl(CacheControl.noStore());
                if (authorization.clearCookie()) {
                    response.header(
                            HttpHeaders.SET_COOKIE, LichessSessionCookies.cleared().toString());
                }
                yield response.body(new EngineError("not_connected"));
            }
            case RATE_LIMITED, UPSTREAM_UNAVAILABLE -> error(
                    HttpStatus.SERVICE_UNAVAILABLE, "session_unavailable");
        };
    }

    private ResponseEntity<EngineResponse> ok(EngineStatus status, EngineProfile profile) {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(new EngineResponse(
                        state(status.state()),
                        status.path(),
                        status.engineName(),
                        stockfishChoice.chosen().isPresent(),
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

    private static String state(EngineStatus.State state) {
        return switch (state) {
            case NOT_CHECKED -> "not_checked";
            case READY -> "ready";
            case NOT_INSTALLED -> "not_installed";
            case NOT_EXECUTABLE -> "not_executable";
            case UNSUPPORTED_ENGINE -> "unsupported_engine";
            case NOT_RESPONDING -> "not_responding";
            case BUSY -> "busy";
        };
    }

    /** The absolute, normalized path the owner typed, or null when it cannot be one. */
    private static Path requestedPath(LocationRequest request) {
        if (request == null || request.path() == null) {
            return null;
        }
        String text = request.path().strip();
        if (text.isEmpty() || text.length() > StockfishChoice.MAX_PATH_LENGTH
                || CONTROL.matcher(text).find()) {
            return null;
        }
        try {
            Path file = Path.of(text).normalize();
            return StockfishChoice.isValidPath(file) ? file : null;
        } catch (InvalidPathException exception) {
            return null;
        }
    }

    private static ResponseEntity<EngineError> error(HttpStatus status, String code) {
        return ResponseEntity.status(status)
                .cacheControl(CacheControl.noStore())
                .body(new EngineError(code));
    }

    /** {@code chosen} says whether the located file is the one chosen in Settings. */
    public record EngineResponse(
            String state, String path, String engineName, boolean chosen, ProfileResponse profile) {}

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

    public record EngineError(String error) {}

    public record LocationRequest(String path) {}

    /** A file that was not chosen, with the state its check ended in. */
    public record LocationRejection(String error, String state) {}
}
