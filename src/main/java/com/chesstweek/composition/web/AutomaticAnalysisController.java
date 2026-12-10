package com.chesstweek.composition.web;

import java.util.Locale;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.dao.DataAccessException;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.gamereview.AutomaticAnalysis;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;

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
        ResponseEntity<ErrorBody> denied = deny(authorization);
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
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }
        var authorization = sessionAuthorizer.authorize(sealedSession);
        ResponseEntity<ErrorBody> denied = deny(authorization);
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
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }
        var authorization = sessionAuthorizer.authorize(sealedSession);
        ResponseEntity<ErrorBody> denied = deny(authorization);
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
                        lower(status.state()),
                        status.eligible(),
                        status.analyzed(),
                        status.skipped(),
                        status.current() == null ? null : status.current().source().value(),
                        status.current() == null ? null : status.current().id(),
                        lower(status.pass()),
                        status.judged(),
                        status.total(),
                        lower(status.waitReason()),
                        status.resumesAt() == null ? null : status.resumesAt().toString(),
                        lower(status.problem())));
    }

    private static String lower(Enum<?> value) {
        return value == null ? null : value.name().toLowerCase(Locale.ROOT);
    }

    private static ResponseEntity<ErrorBody> deny(LichessSessionAuthorization authorization) {
        return switch (authorization.type()) {
            case CONNECTED -> null;
            case DISCONNECTED -> {
                var response = ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                        .cacheControl(CacheControl.noStore());
                if (authorization.clearCookie()) {
                    response.header(
                            HttpHeaders.SET_COOKIE, LichessSessionCookies.cleared().toString());
                }
                yield response.body(new ErrorBody("not_connected"));
            }
            case RATE_LIMITED, UPSTREAM_UNAVAILABLE -> error(
                    HttpStatus.SERVICE_UNAVAILABLE, "session_unavailable");
        };
    }

    private static ResponseEntity<ErrorBody> error(HttpStatus status, String code) {
        return ResponseEntity.status(status)
                .cacheControl(CacheControl.noStore())
                .body(new ErrorBody(code));
    }

    public record StatusResponse(
            String state,
            int eligible,
            int analyzed,
            int skipped,
            String currentSource,
            String currentGameId,
            String pass,
            int judged,
            int total,
            String waitReason,
            String resumesAt,
            String problem) {}

    public record ErrorBody(String error) {}
}
