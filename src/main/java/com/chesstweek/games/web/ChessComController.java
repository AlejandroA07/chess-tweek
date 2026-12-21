package com.chesstweek.games.web;

import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;

import jakarta.servlet.http.HttpServletRequest;

import com.fasterxml.jackson.annotation.JsonValue;
import org.jspecify.annotations.Nullable;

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

import com.chesstweek.games.api.ChessComPlayers;
import com.chesstweek.games.api.ChessComRetrieval;
import com.chesstweek.games.api.ChessComRetrievalResult;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.web.ApiError;
import com.chesstweek.web.LichessSessionCookies;
import com.chesstweek.web.LoopbackRequestPolicy;

/**
 * The account's chess.com username and manual chess.com game retrieval. Every request needs the
 * sealed Lichess session of the active account; requests that change state also need the local
 * same-origin check. Input is validated before the session is checked.
 */
@RestController
public final class ChessComController {

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final ChessComPlayers players;
    private final ChessComRetrieval retrieval;

    ChessComController(
            LichessSessionAuthorizer sessionAuthorizer,
            ChessComPlayers players,
            ChessComRetrieval retrieval) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.players = players;
        this.retrieval = retrieval;
    }

    @GetMapping("/api/chesscom/player")
    public ResponseEntity<?> player(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession) {
        var authorization = sessionAuthorizer.authorize(sealedSession);
        ResponseEntity<ApiError> denied = deny(authorization);
        if (denied != null) {
            return denied;
        }
        try {
            return ok(new PlayerResponse(players.username(authorization.accountId()).orElse(null)));
        } catch (DataAccessException exception) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, "catalog_unavailable");
        }
    }

    @PutMapping("/api/chesscom/player")
    public ResponseEntity<?> savePlayer(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @RequestBody(required = false) PlayerRequest body) {
        if (!LoopbackRequestPolicy.isSameOrigin(request)) {
            return ApiError.refused();
        }
        String username = body == null ? null : body.username();
        if (!ChessComPlayers.isValidUsername(username)) {
            return error(HttpStatus.BAD_REQUEST, "invalid_chesscom_username");
        }
        var authorization = sessionAuthorizer.authorize(sealedSession);
        ResponseEntity<ApiError> denied = deny(authorization);
        if (denied != null) {
            return denied;
        }
        try {
            players.save(authorization.accountId(), username);
            return ok(new PlayerResponse(username));
        } catch (DataAccessException exception) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, "catalog_unavailable");
        }
    }

    @DeleteMapping("/api/chesscom/player")
    public ResponseEntity<?> removePlayer(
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
        try {
            players.remove(authorization.accountId());
            return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
        } catch (DataAccessException exception) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, "catalog_unavailable");
        }
    }

    @PostMapping("/api/chesscom/games/retrievals")
    public ResponseEntity<?> retrieve(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @RequestBody(required = false) RetrievalRequest body) {
        if (!LoopbackRequestPolicy.isSameOrigin(request)) {
            return ApiError.refused();
        }
        ValidatedRetrieval validated = validate(body);
        if (validated == null) {
            return error(HttpStatus.BAD_REQUEST, "invalid_retrieval_request");
        }
        var authorization = sessionAuthorizer.authorize(sealedSession);
        ResponseEntity<ApiError> denied = deny(authorization);
        if (denied != null) {
            return denied;
        }
        ChessComRetrievalResult result = validated.newGames()
                ? retrieval.retrieveNew(authorization.accountId())
                : retrieval.retrieve(
                        authorization.accountId(), validated.count(), validated.beforeInstant());
        return switch (result.status()) {
            case SUCCESS -> ok(new RetrievalResponse(
                    validated.count(),
                    result.received(),
                    result.rejected(),
                    result.created(),
                    result.updated(),
                    result.unchanged(),
                    validated.beforeText(),
                    validated.newGames() ? RetrievalMode.NEW : null,
                    result.moreAvailable()));
            case USERNAME_MISSING -> error(HttpStatus.CONFLICT, "chesscom_username_missing");
            case PLAYER_NOT_FOUND -> error(HttpStatus.NOT_FOUND, "chesscom_player_not_found");
            case RATE_LIMITED -> ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .cacheControl(CacheControl.noStore())
                    .header(HttpHeaders.RETRY_AFTER, String.valueOf(result.retryAfterSeconds()))
                    .body(new ApiError("chesscom_rate_limited"));
            case INVALID_RESPONSE -> error(HttpStatus.BAD_GATEWAY, "invalid_chesscom_response");
            case UPSTREAM_UNAVAILABLE -> error(HttpStatus.SERVICE_UNAVAILABLE, "chesscom_unavailable");
            case STORAGE_UNAVAILABLE -> error(HttpStatus.SERVICE_UNAVAILABLE, "catalog_unavailable");
            case BUSY -> error(HttpStatus.CONFLICT, "retrieval_already_running");
            case NO_STORED_GAMES -> error(HttpStatus.CONFLICT, "chesscom_no_stored_games");
        };
    }

    private static ValidatedRetrieval validate(RetrievalRequest body) {
        if (body != null && body.mode() != null) {
            // New games take neither a count nor a date: they run from the newest stored game.
            return RetrievalRequest.NEW_GAMES.equals(body.mode())
                    && body.count() == null && body.before() == null
                    ? new ValidatedRetrieval(ChessComRetrieval.MAX_NEW_GAMES, null, null, true)
                    : null;
        }
        if (body == null || body.count() == null
                || body.count() < 1 || body.count() > ChessComRetrieval.MAX_GAMES) {
            return null;
        }
        if (body.before() == null) {
            return new ValidatedRetrieval(body.count(), null, null, false);
        }
        if (body.before().length() != 10) {
            return null;
        }
        try {
            LocalDate before = LocalDate.parse(body.before());
            return new ValidatedRetrieval(
                    body.count(), before.toString(), before.atStartOfDay().toInstant(ZoneOffset.UTC),
                    false);
        } catch (DateTimeException exception) {
            return null;
        }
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

    private static <T> ResponseEntity<T> ok(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }

    private static ResponseEntity<ApiError> error(HttpStatus status, String code) {
        return ApiError.of(status, code);
    }

    public record PlayerRequest(String username) {}

    public record PlayerResponse(@Nullable String username) {}

    /** A batch by count and optional date, or, with mode {@code "new"}, every game since the newest stored one. */
    public record RetrievalRequest(Integer count, String before, String mode) {
        static final String NEW_GAMES = "new";
    }

    public record RetrievalResponse(
            int requested,
            int received,
            int rejected,
            int created,
            int updated,
            int unchanged,
            @Nullable String before,
            @Nullable RetrievalMode mode,
            boolean moreAvailable) {}

    private record ValidatedRetrieval(
            int count, String beforeText, Instant beforeInstant, boolean newGames) {}

    /** "new": every Chess.com game since the newest stored one. */
    public enum RetrievalMode {
        NEW;

        @JsonValue
        String json() {
            return RetrievalRequest.NEW_GAMES;
        }
    }
}
