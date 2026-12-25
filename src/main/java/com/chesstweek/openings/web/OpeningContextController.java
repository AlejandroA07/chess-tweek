package com.chesstweek.openings.web;

import java.util.List;
import java.util.Locale;
import java.util.Set;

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
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.games.api.GameRef;
import com.chesstweek.games.api.GameReviews;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.openings.api.OpeningExplorer;
import com.chesstweek.openings.api.OpeningExplorer.RatingGroup;
import com.chesstweek.openings.api.OpeningExplorer.Speed;
import com.chesstweek.openings.api.Repertoires;
import com.chesstweek.web.ApiError;
import com.chesstweek.web.GameJson;
import com.chesstweek.web.LichessSessionCookies;
import com.chesstweek.web.LoopbackRequestPolicy;
import com.chesstweek.web.TrainingErrorCodes;
import com.chesstweek.web.TrainingRequests;

/**
 * Where a stored game left theory (docs/specs/game-test-mode.md, decision 12). The first move, by
 * either side, that left known theory comes from the Lichess explorer at the owner's rating, or from
 * Masters games without a connected Lichess account. It runs only on an explicit owner action, so it
 * is a same-origin POST; each position is asked through the cached explorer, at most
 * {@value LeftTheory#MAX_PLIES} times. The move that left the owner's repertoires is read locally.
 */
@RestController
public final class OpeningContextController {

    /** Bullet is left out: its openings say little about theory. */
    private static final Set<Speed> SPEEDS = Set.of(Speed.BLITZ, Speed.RAPID, Speed.CLASSICAL);

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final GameReviews gameReviews;
    private final OpeningExplorer openingExplorer;
    private final Repertoires repertoires;

    OpeningContextController(
            LichessSessionAuthorizer sessionAuthorizer,
            GameReviews gameReviews,
            OpeningExplorer openingExplorer,
            Repertoires repertoires) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.gameReviews = gameReviews;
        this.openingExplorer = openingExplorer;
        this.repertoires = repertoires;
    }

    /** The move that left the owner's repertoires of the colour they played, if any was entered. */
    @GetMapping("/api/games/{source}/{gameId}/repertoire-check")
    public ResponseEntity<?> repertoireCheck(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @PathVariable("source") String sourceText,
            @PathVariable("gameId") String gameId) {
        GameRef game = GameRef.parse(sourceText, gameId).orElse(null);
        if (game == null) {
            return error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
        }
        return TrainingRequests.read(sessionAuthorizer, sealedSession, accountId ->
                gameReviews.review(accountId, game, null)
                        .<ResponseEntity<?>>map(review -> TrainingRequests.ok(
                                new RepertoireCheckResponse(departure(accountId, review))))
                        .orElseGet(() -> error(HttpStatus.NOT_FOUND, TrainingErrorCodes.GAME_NOT_FOUND)));
    }

    private @Nullable RepertoireDepartureResponse departure(String accountId, GameReviews.GameReview review) {
        if (review.plies() == null || review.plies().isEmpty()) {
            return null;
        }
        String color = review.game().ownerColor().value();
        List<Repertoires.Detail> ofColor = repertoires.list(accountId).stream()
                .filter(summary -> summary.color().value().equals(color))
                .flatMap(summary -> repertoires.detail(accountId, summary.id()).stream())
                .toList();
        return RepertoireCheck.of(review.initialFen(), review.plies(), ofColor)
                .map(departure -> new RepertoireDepartureResponse(
                        departure.repertoireId(), departure.name(), departure.lineEnded(),
                        departure.ply().ply(), departure.ply().color().equals(color), departure.ply().san(),
                        departure.prepared().stream().map(Repertoires.Move::san).toList()))
                .orElse(null);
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
        RatingGroup group = authorization.type() == LichessSessionAuthorization.Type.CONNECTED
                ? group(review.game().ownerRating())
                : null;
        TheoryDatabase database = group == null ? TheoryDatabase.MASTERS : TheoryDatabase.LICHESS;
        Integer rating = group == null ? null : group.lowest();
        LeftTheory.Outcome outcome;
        try {
            outcome = LeftTheory.search(
                    review.initialFen(),
                    review.plies(),
                    group == null
                            ? openingExplorer::masters
                            : position -> authorization.useAccessToken(token ->
                                    openingExplorer.lichess(token, position, SPEEDS, Set.of(group))),
                    group == null ? LeftTheory.MASTERS : LeftTheory.RARE);
        } catch (DataAccessException | IllegalStateException exception) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, "review_unavailable");
        }
        return switch (outcome) {
            case LeftTheory.StayedInTheory stayed -> ok(new LeftTheoryResponse(
                    TheoryStatus.IN_THEORY, database, rating, stayed.checkedPlies(), stayed.stale(), null));
            case LeftTheory.Left left -> ok(new LeftTheoryResponse(
                    TheoryStatus.LEFT_THEORY, database, rating, left.checkedPlies(), left.stale(), new LeftMoveResponse(
                            left.ply(), GameJson.PlayerColor.of(left.color()), left.color().equals(review.game().ownerColor().value()),
                            left.san(), left.uci(), left.fenBefore(), left.playedGames(),
                            left.positionGames(),
                            left.mainMoves().stream()
                                    .map(move -> new MainMoveResponse(move.uci(), move.san(), move.games()))
                                    .toList())));
            case LeftTheory.Failed failed -> lichessFailure(failed.answer());
        };
    }

    /** The explorer's rating group of the owner's rating in the game, or null for an unrated player. */
    private static @Nullable RatingGroup group(@Nullable Integer rating) {
        if (rating == null) {
            return null;
        }
        RatingGroup found = RatingGroup.R0;
        for (RatingGroup group : RatingGroup.values()) {
            if (group.lowest() <= rating) {
                found = group;
            }
        }
        return found;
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

    /**
     * {@code move} is there when {@code status} is left_theory. {@code ratingGroup} is the lowest
     * rating of the Lichess games asked, null for Masters games.
     */
    public record LeftTheoryResponse(
            TheoryStatus status,
            TheoryDatabase database,
            @Nullable Integer ratingGroup,
            int checkedPlies, boolean stale, @Nullable LeftMoveResponse move) {}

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

    /** {@code departure} is null when the game never entered a repertoire of the owner's colour. */
    public record RepertoireCheckResponse(@Nullable RepertoireDepartureResponse departure) {}

    /**
     * The move that was not prepared, with the prepared moves instead; or, when {@code lineEnded},
     * the last prepared move, after which the repertoire has nothing.
     */
    public record RepertoireDepartureResponse(
            long repertoireId,
            String name,
            boolean lineEnded,
            int ply,
            boolean byOwner,
            String san,
            List<String> prepared) {}

    public record MainMoveResponse(String uci, String san, long games) {}

    /** The games theory was read from, written in lower case. */
    public enum TheoryDatabase {
        LICHESS,
        MASTERS;

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    /** Whether the game stayed in theory as far as it was checked, written in lower case. */
    public enum TheoryStatus {
        IN_THEORY,
        LEFT_THEORY;

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }
}
