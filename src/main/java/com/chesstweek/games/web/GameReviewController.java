package com.chesstweek.games.web;

import java.util.ArrayList;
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
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.games.api.EngineProfile;
import com.chesstweek.games.api.GameAnalysisSummaries;
import com.chesstweek.games.api.GameRef;
import com.chesstweek.games.api.GameReviews;
import com.chesstweek.games.api.GameCard;
import com.chesstweek.games.api.SolvedGames;
import com.chesstweek.games.api.TimePressure;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.shared.chess.OpeningTable;
import com.chesstweek.web.ApiError;
import com.chesstweek.web.GameJson;
import com.chesstweek.web.LichessSessionCookies;

/** Reads one stored game and the newest analysis of one side for review. */
@RestController
public final class GameReviewController {

    /** Transpositions can reach a named position a few plies later than its own line. */
    private static final int OPENING_PLY_MARGIN = 10;

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final GameReviews gameReviews;
    private final SolvedGames solvedGames;

    GameReviewController(
            LichessSessionAuthorizer sessionAuthorizer, GameReviews gameReviews, SolvedGames solvedGames) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.gameReviews = gameReviews;
        this.solvedGames = solvedGames;
    }

    @GetMapping("/api/games/{source}/{gameId}/review")
    public ResponseEntity<?> review(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @PathVariable("source") String sourceText,
            @PathVariable("gameId") String gameId,
            @RequestParam(name = "side", defaultValue = "") String sideText) {
        GameReviews.Side side = switch (sideText) {
            case "" -> null;
            case "my_moves" -> GameReviews.Side.MY_MOVES;
            case "opponent_moves" -> GameReviews.Side.OPPONENT_MOVES;
            default -> null;
        };
        GameRef game = GameRef.parse(sourceText, gameId).orElse(null);
        if (game == null || (side == null && !sideText.isEmpty())) {
            return error(HttpStatus.BAD_REQUEST, "invalid_review_request");
        }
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
        boolean solved;
        try {
            review = gameReviews.review(authorization.accountId(), game, side).orElse(null);
            solved = solvedGames.isSolved(authorization.accountId(), game);
        } catch (DataAccessException | IllegalArgumentException | IllegalStateException exception) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, "review_unavailable");
        } catch (RuntimeException exception) {
            // Any other failure reading stored evidence is reported the same safe way.
            return error(HttpStatus.SERVICE_UNAVAILABLE, "review_unavailable");
        }
        if (review == null) {
            return error(HttpStatus.NOT_FOUND, "game_not_found");
        }
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(response(review, solved));
    }

    private static ReviewResponse response(GameReviews.GameReview review, boolean solved) {
        var summary = review.myMoves() == null && review.opponentMoves() == null
                ? null
                : new GameAnalysisSummaries.Summary(
                        summaryVersion(review.myMoves()), summaryVersion(review.opponentMoves()), solved);
        return new ReviewResponse(
                GameCard.of(review.game(), summary),
                review.initialFen(),
                review.plies(),
                openings(review),
                review.phases(),
                TimePressure.of(review.game()),
                version(review.myMoves()),
                version(review.opponentMoves()),
                selected(review.selected()));
    }

    /**
     * The positions the bundled Lichess opening table names, by position index (0 is the start).
     * Only the first plies are looked up: a game cannot reach a named position much later than the
     * table's deepest line.
     */
    static List<OpeningResponse> openings(GameReviews.GameReview review) {
        List<GameReviews.Ply> plies = review.plies() == null ? List.of() : review.plies();
        if (plies.isEmpty()) {
            return List.of();
        }
        OpeningTable table = OpeningTable.bundled();
        int last = Math.min(plies.size(), table.deepestPly() + OPENING_PLY_MARGIN);
        var openings = new ArrayList<OpeningResponse>();
        for (int index = 0; index <= last; index++) {
            String fen = index == 0 ? review.initialFen() : plies.get(index - 1).fen();
            int ply = index;
            ExplorerPosition.parse(fen)
                    .flatMap(table::at)
                    .ifPresent(opening -> openings.add(new OpeningResponse(ply, opening.eco(), opening.name())));
        }
        return openings;
    }

    private static GameAnalysisSummaries.Version summaryVersion(GameReviews.VersionInfo info) {
        return info == null ? null : new GameAnalysisSummaries.Version(
                info.id(), info.completedAt(), info.currentProfile(),
                info.moves(), info.inaccuracies(), info.mistakes(), info.blunders());
    }

    private static VersionResponse version(GameReviews.VersionInfo info) {
        return info == null ? null
                : new VersionResponse(info.id(), info.completedAt().toString(), info.currentProfile(),
                        EngineProfile.isBrowserEngine(info.engineName()));
    }

    private static SelectedResponse selected(GameReviews.SideReview side) {
        if (side == null) {
            return null;
        }
        return new SelectedResponse(
                ReviewSide.from(side.side()),
                side.versionId(),
                GameJson.PlayerColor.of(side.analyzedColor()),
                side.engineName(),
                side.quickNodes(),
                side.deepNodes(),
                side.completedAt().toString(),
                side.currentProfile(),
                side.statistics(),
                side.evaluations(),
                side.moves());
    }

    private static ResponseEntity<ApiError> error(HttpStatus status, String code) {
        return ApiError.of(status, code);
    }

    /** A named position: {@code ply} is its position index, 0 for the start. */
    public record OpeningResponse(int ply, String eco, String name) {}

    /** {@code lowClocks} are the owner's moves made in time pressure ({@link TimePressure}). */
    public record ReviewResponse(
            GameCard game,
            String initialFen,
            List<GameReviews.Ply> plies,
            List<OpeningResponse> openings,
            GameReviews.@Nullable Phases phases,
            List<TimePressure.LowClock> lowClocks,
            @Nullable VersionResponse myMoves,
            @Nullable VersionResponse opponentMoves,
            @Nullable SelectedResponse selected) {}

    /** {@code browserMade} reviews can be made again with the Mac's Stockfish. */
    public record VersionResponse(long id, String completedAt, boolean currentProfile, boolean browserMade) {}

    public record SelectedResponse(
            ReviewSide side,
            long versionId,
            GameJson.PlayerColor analyzedColor,
            String engineName,
            long quickNodes,
            long deepNodes,
            String completedAt,
            boolean currentProfile,
            GameReviews.Statistics statistics,
            List<GameReviews.PositionEvaluation> evaluations,
            List<GameReviews.JudgedMove> moves) {}

    /** Whose moves a review judges, written in lower case. */
    public enum ReviewSide {
        MY_MOVES,
        OPPONENT_MOVES;

        /** The value for GameReviews.Side; the compiler requires a case for each of its values. */
        static ReviewSide from(GameReviews.Side value) {
            return switch (value) {
                case MY_MOVES -> MY_MOVES;
                case OPPONENT_MOVES -> OPPONENT_MOVES;
            };
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }
}
