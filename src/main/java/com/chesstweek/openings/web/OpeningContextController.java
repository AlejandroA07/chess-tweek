package com.chesstweek.openings.web;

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
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.games.api.GameRef;
import com.chesstweek.games.api.GameReviews;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.openings.api.OpeningExplorer;
import com.chesstweek.web.ApiError;
import com.chesstweek.web.GameJson;
import com.chesstweek.web.LichessSessionCookies;
import com.chesstweek.web.LoopbackRequestPolicy;

/**
 * The opening context of a stored game that needs Lichess: the first move, by either side, that
 * left Masters theory. It runs only on an explicit owner action, so it is a same-origin POST; each
 * position is asked through the cached explorer, at most {@value LeftTheory#MAX_PLIES} times.
 */
@RestController
public final class OpeningContextController {

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final GameReviews gameReviews;
    private final OpeningExplorer openingExplorer;

    OpeningContextController(
            LichessSessionAuthorizer sessionAuthorizer,
            GameReviews gameReviews,
            OpeningExplorer openingExplorer) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.gameReviews = gameReviews;
        this.openingExplorer = openingExplorer;
    }

    @PostMapping("/api/games/{source}/{gameId}/left-theory")
    public ResponseEntity<?> leftTheory(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @PathVariable("source") String sourceText,
            @PathVariable("gameId") String gameId) {
        if (!LoopbackRequestPolicy.isSameOrigin(request)) {
            return ApiError.refused();
        }
        GameRef game = GameRef.parse(sourceText, gameId).orElse(null);
        if (game == null) {
            return error(HttpStatus.BAD_REQUEST, "invalid_review_request");
        }
        // The Masters explorer answers without a login, so the local profile is enough (owner decision 19).
        LichessSessionAuthorization authorization = sessionAuthorizer.authorize(sealedSession);
        switch (authorization.type()) {
            case CONNECTED, LOCAL -> {
                // Continue below.
            }
            case DISCONNECTED -> {
                var response = ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                        .cacheControl(CacheControl.noStore());
                if (authorization.clearCookie()) {
                    response.header(HttpHeaders.SET_COOKIE, LichessSessionCookies.cleared().toString());
                }
                return response.body(new ApiError("not_connected"));
            }
            case RATE_LIMITED, UPSTREAM_UNAVAILABLE -> {
                return error(HttpStatus.SERVICE_UNAVAILABLE, "session_unavailable");
            }
        }
        GameReviews.GameReview review;
        try {
            review = gameReviews.review(authorization.accountId(), game, null).orElse(null);
        } catch (RuntimeException exception) {
            // Stored-evidence failures are reported the same safe way as the review itself.
            return error(HttpStatus.SERVICE_UNAVAILABLE, "review_unavailable");
        }
        if (review == null) {
            return error(HttpStatus.NOT_FOUND, "game_not_found");
        }
        if (review.plies() == null || review.plies().isEmpty()) {
            return error(HttpStatus.CONFLICT, "opening_context_unavailable");
        }
        LeftTheory.Outcome outcome;
        try {
            outcome = LeftTheory.search(
                    review.initialFen(),
                    review.plies(),
                    openingExplorer::masters);
        } catch (DataAccessException | IllegalStateException exception) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, "review_unavailable");
        }
        return switch (outcome) {
            case LeftTheory.StayedInTheory stayed -> ok(new LeftTheoryResponse(
                    TheoryStatus.IN_THEORY, stayed.checkedPlies(), stayed.stale(), null));
            case LeftTheory.Left left -> ok(new LeftTheoryResponse(
                    TheoryStatus.LEFT_THEORY, left.checkedPlies(), left.stale(), new LeftMoveResponse(
                            left.ply(), GameJson.PlayerColor.of(left.color()), left.color().equals(review.game().ownerColor().value()),
                            left.san(), left.uci(), left.fenBefore(), left.playedGames(),
                            left.positionGames(),
                            left.mainMoves().stream()
                                    .map(move -> new MainMoveResponse(move.uci(), move.san(), move.games()))
                                    .toList())));
            case LeftTheory.Failed failed -> lichessFailure(failed.answer());
        };
    }

    private static ResponseEntity<?> lichessFailure(OpeningExplorer.Answer answer) {
        return switch (answer.status()) {
            case RATE_LIMITED -> ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .cacheControl(CacheControl.noStore())
                    .header(HttpHeaders.RETRY_AFTER, Long.toString(
                            answer.retryAfterSeconds() == null ? 60 : answer.retryAfterSeconds()))
                    .body(new ApiError("lichess_rate_limited"));
            case UNAUTHORIZED -> error(HttpStatus.BAD_GATEWAY, "lichess_explorer_refused");
            case INVALID_RESPONSE -> error(HttpStatus.BAD_GATEWAY, "invalid_lichess_response");
            case UNAVAILABLE, SUCCESS -> error(HttpStatus.SERVICE_UNAVAILABLE, "lichess_unavailable");
        };
    }

    private static ResponseEntity<?> ok(LeftTheoryResponse body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }

    private static ResponseEntity<?> error(HttpStatus status, String code) {
        return ApiError.of(status, code);
    }

    /** {@code move} is there when {@code status} is left_theory. */
    public record LeftTheoryResponse(
            TheoryStatus status, int checkedPlies, boolean stale, @Nullable LeftMoveResponse move) {}

    /** {@code byOwner} is true when the owner played the move that left theory. */
    public record LeftMoveResponse(
            int ply,
            GameJson.PlayerColor color,
            boolean byOwner,
            String san,
            String uci,
            String fenBefore,
            @Nullable Long playedGames,
            long positionGames,
            List<MainMoveResponse> mainMoves) {}

    public record MainMoveResponse(String uci, String san, long games) {}

    /** Whether the game stayed in Masters theory as far as it was checked, written in lower case. */
    public enum TheoryStatus {
        IN_THEORY,
        LEFT_THEORY;

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }
}
