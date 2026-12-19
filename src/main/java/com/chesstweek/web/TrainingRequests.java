package com.chesstweek.web;

import java.util.function.Function;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.dao.DataAccessException;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;

/**
 * The request checks every Puzzle training endpoint applies, in one order: a write checks the
 * same-origin request, then its validated input, then the account; a read checks the account.
 * The account is the local profile once it is settled, known without asking Lichess (platform
 * upgrade Part 2.1); a request that needs Lichess itself uses {@code readConnected} or
 * {@code writeConnected}. A storage or rule failure becomes {@code 503 training_unavailable}. Every response is
 * {@code no-store}.
 */
public final class TrainingRequests {

    private TrainingRequests() {}

    public static ResponseEntity<?> read(
            LichessSessionAuthorizer authorizer,
            String sealedSession,
            Function<String, ResponseEntity<?>> action) {
        LichessSessionAuthorization authorization = authorizer.authorize(sealedSession);
        ResponseEntity<TrainingError> denied = deny(authorization);
        if (denied != null) {
            return denied;
        }
        return run(authorization.accountId(), action);
    }

    /** A read that needs Lichess itself, such as its token: it asks Lichess on every call. */
    public static ResponseEntity<?> readConnected(
            LichessSessionAuthorizer authorizer,
            String sealedSession,
            Function<LichessSessionAuthorization, ResponseEntity<?>> action) {
        LichessSessionAuthorization authorization = authorizer.authorizeConnected(sealedSession);
        ResponseEntity<TrainingError> denied = authorization.type() == LichessSessionAuthorization.Type.LOCAL
                ? notConnected(false)
                : deny(authorization);
        if (denied != null) {
            return denied;
        }
        try {
            return action.apply(authorization);
        } catch (DataAccessException | IllegalArgumentException | IllegalStateException exception) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, TrainingErrorCodes.TRAINING_UNAVAILABLE);
        }
    }

    public static ResponseEntity<?> write(
            HttpServletRequest request,
            LichessSessionAuthorizer authorizer,
            String sealedSession,
            boolean valid,
            Function<String, ResponseEntity<?>> action) {
        if (!LoopbackRequestPolicy.isSameOrigin(request)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }
        if (!valid) {
            return error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
        }
        return read(authorizer, sealedSession, action);
    }

    /** A write that needs Lichess itself, such as its token: it asks Lichess on every call. */
    public static ResponseEntity<?> writeConnected(
            HttpServletRequest request,
            LichessSessionAuthorizer authorizer,
            String sealedSession,
            boolean valid,
            Function<LichessSessionAuthorization, ResponseEntity<?>> action) {
        if (!LoopbackRequestPolicy.isSameOrigin(request)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }
        if (!valid) {
            return error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
        }
        return readConnected(authorizer, sealedSession, action);
    }

    /**
     * A write that uses Lichess when it is connected and works without it otherwise: the action
     * gets a connected authorization, with the token, or the local profile's, without one.
     */
    public static ResponseEntity<?> writeLichessIfConnected(
            HttpServletRequest request,
            LichessSessionAuthorizer authorizer,
            String sealedSession,
            boolean valid,
            Function<LichessSessionAuthorization, ResponseEntity<?>> action) {
        if (!LoopbackRequestPolicy.isSameOrigin(request)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }
        if (!valid) {
            return error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
        }
        LichessSessionAuthorization connected = authorizer.authorizeConnected(sealedSession);
        LichessSessionAuthorization authorization = connected.type() == LichessSessionAuthorization.Type.CONNECTED
                ? connected
                : authorizer.authorize(sealedSession);
        ResponseEntity<TrainingError> denied = deny(authorization);
        if (denied != null) {
            return denied;
        }
        try {
            return action.apply(authorization);
        } catch (DataAccessException | IllegalArgumentException | IllegalStateException exception) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, TrainingErrorCodes.TRAINING_UNAVAILABLE);
        }
    }

    public static <T> ResponseEntity<T> ok(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }

    public static <T> ResponseEntity<T> created(T body) {
        return ResponseEntity.status(HttpStatus.CREATED).cacheControl(CacheControl.noStore()).body(body);
    }

    public static ResponseEntity<TrainingError> error(HttpStatus status, String code) {
        return ResponseEntity.status(status)
                .cacheControl(CacheControl.noStore())
                .body(new TrainingError(code));
    }

    private static ResponseEntity<?> run(
            String accountId, Function<String, ResponseEntity<?>> action) {
        try {
            return action.apply(accountId);
        } catch (DataAccessException | IllegalArgumentException | IllegalStateException exception) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, TrainingErrorCodes.TRAINING_UNAVAILABLE);
        }
    }

    private static ResponseEntity<TrainingError> deny(LichessSessionAuthorization authorization) {
        return switch (authorization.type()) {
            // A read or write needs only a known account; readConnected refuses LOCAL before this.
            case CONNECTED, LOCAL -> null;
            case DISCONNECTED -> notConnected(authorization.clearCookie());
            case RATE_LIMITED, UPSTREAM_UNAVAILABLE -> error(
                    HttpStatus.SERVICE_UNAVAILABLE, TrainingErrorCodes.SESSION_UNAVAILABLE);
        };
    }

    private static ResponseEntity<TrainingError> notConnected(boolean clearCookie) {
        var response = ResponseEntity.status(HttpStatus.UNAUTHORIZED).cacheControl(CacheControl.noStore());
        if (clearCookie) {
            response.header(HttpHeaders.SET_COOKIE, LichessSessionCookies.cleared().toString());
        }
        return response.body(new TrainingError(TrainingErrorCodes.NOT_CONNECTED));
    }

    public record TrainingError(String error) {}
}
