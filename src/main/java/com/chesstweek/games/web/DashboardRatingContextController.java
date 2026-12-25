package com.chesstweek.games.web;

import java.util.List;
import java.util.Locale;

import com.fasterxml.jackson.annotation.JsonValue;
import org.jspecify.annotations.Nullable;

import org.springframework.dao.DataAccessException;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.games.api.GameRatingContext;
import com.chesstweek.games.api.GameRef;
import com.chesstweek.games.api.RatingContext;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.web.ApiError;
import com.chesstweek.web.GameJson;
import com.chesstweek.web.LichessSessionCookies;

@RestController
public final class DashboardRatingContextController {

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final GameRatingContext ratingContext;

    DashboardRatingContextController(
            LichessSessionAuthorizer sessionAuthorizer,
            GameRatingContext ratingContext) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.ratingContext = ratingContext;
    }

    @GetMapping("/api/dashboard/rating-context")
    public ResponseEntity<?> ratingContext(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @RequestParam(name = "source", defaultValue = "lichess") String sourceText) {
        GameRef.Source source = GameRef.Source.fromValue(sourceText).orElse(null);
        // Bot games and imported games have no ratings of the owner's (docs/specs/bot-games.md,
        // decision 6; docs/specs/imported-page.md, decision 3).
        if (source == null || source == GameRef.Source.BOT || source == GameRef.Source.IMPORT) {
            return error(HttpStatus.BAD_REQUEST, "invalid_rating_context_request");
        }
        var authorization = sessionAuthorizer.authorize(sealedSession);
        return switch (authorization.type()) {
            case CONNECTED, LOCAL -> connected(authorization.accountId(), source);
            case DISCONNECTED -> disconnected(authorization.clearCookie());
            case RATE_LIMITED, UPSTREAM_UNAVAILABLE -> error(
                    HttpStatus.SERVICE_UNAVAILABLE, "session_unavailable");
        };
    }

    private ResponseEntity<?> connected(String accountId, GameRef.Source source) {
        try {
            return ResponseEntity.ok()
                    .cacheControl(CacheControl.noStore())
                    .body(toResponse(ratingContext.ratingContext(accountId, source)));
        } catch (DataAccessException | IllegalArgumentException exception) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, "rating_context_unavailable");
        }
    }

    private static RatingContextResponse toResponse(RatingContext context) {
        List<SpeedRatingResponse> ratings = context.histories().stream()
                .map(history -> new SpeedRatingResponse(
                        GameJson.GameSpeed.of(history.speed().value()),
                        history.gamesCounted(),
                        history.latestChange(),
                        history.points().stream()
                                .map(point -> new RatingPointResponse(
                                        point.playedAt().toString(), point.rating()))
                                .toList()))
                .toList();
        RatingContext.BotRecord record = context.botRecord();
        List<BotGroupResponse> groups = record.groups().stream()
                .map(group -> new BotGroupResponse(
                        BotGroupType.from(group.kind()),
                        group.ratingFrom(),
                        group.ratingTo(),
                        group.aiLevel(),
                        group.tally().wins(),
                        group.tally().draws(),
                        group.tally().losses(),
                        group.tally().games()))
                .toList();
        return new RatingContextResponse(
                ratings,
                new BotRecordResponse(
                        record.total().wins(),
                        record.total().draws(),
                        record.total().losses(),
                        record.total().games(),
                        record.lowestRating(),
                        record.highestRating(),
                        groups));
    }

    private static ResponseEntity<ApiError> disconnected(boolean clearCookie) {
        var response = ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .cacheControl(CacheControl.noStore());
        if (clearCookie) {
            response.header(HttpHeaders.SET_COOKIE, LichessSessionCookies.cleared().toString());
        }
        return response.body(new ApiError("not_connected"));
    }

    private static ResponseEntity<ApiError> error(HttpStatus status, String code) {
        return ApiError.of(status, code);
    }

    public record RatingContextResponse(
            List<SpeedRatingResponse> ratings,
            BotRecordResponse botRecord) {}

    public record SpeedRatingResponse(
            GameJson.GameSpeed speed,
            int gamesCounted,
            @Nullable Integer latestChange,
            List<RatingPointResponse> points) {}

    public record RatingPointResponse(String playedAt, int rating) {}

    public record BotRecordResponse(
            int wins,
            int draws,
            int losses,
            int games,
            @Nullable Integer lowestRating,
            @Nullable Integer highestRating,
            List<BotGroupResponse> groups) {}

    public record BotGroupResponse(
            BotGroupType type,
            @Nullable Integer ratingFrom,
            @Nullable Integer ratingTo,
            @Nullable Integer aiLevel,
            int wins,
            int draws,
            int losses,
            int games) {}

    /** The kind of a group of games against computers, written in lower case. */
    public enum BotGroupType {
        LICHESS_AI,
        BOT_RATING_BAND,
        BOT_UNRATED;

        /** The value for RatingContext.BotGroup.Kind; the compiler requires a case for each of its values. */
        static BotGroupType from(RatingContext.BotGroup.Kind value) {
            return switch (value) {
                case LICHESS_AI -> LICHESS_AI;
                case BOT_RATING_BAND -> BOT_RATING_BAND;
                case BOT_UNRATED -> BOT_UNRATED;
            };
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }
}
