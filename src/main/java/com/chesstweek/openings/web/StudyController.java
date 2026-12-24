package com.chesstweek.openings.web;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.function.Function;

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
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.games.api.PositionAnalysis;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.openings.api.OpeningExplorer;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.shared.chess.OpeningTable;
import com.chesstweek.web.ApiError;
import com.chesstweek.web.GameJson;
import com.chesstweek.web.LichessSessionCookies;
import com.chesstweek.web.LoopbackRequestPolicy;

/**
 * "Study this variation" (Stage 10 Part 4): the variation's main line from Lichess Masters, the
 * Masters games that reached it, a Masters game's full moves, and Stockfish's continuation after
 * theory. Each one makes outbound requests or runs the engine, so each is a same-origin POST. The
 * request is validated before the session is checked, and the Lichess token stays on the server.
 */
@RestController
public final class StudyController {

    private static final String START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final OpeningExplorer openingExplorer;
    private final PositionAnalysis positionAnalysis;

    StudyController(
            LichessSessionAuthorizer sessionAuthorizer,
            OpeningExplorer openingExplorer,
            PositionAnalysis positionAnalysis) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.openingExplorer = openingExplorer;
        this.positionAnalysis = positionAnalysis;
    }

    /** The variation from {@code from} (the standard start when null) through {@code moves}. */
    @PostMapping("/api/study/variation")
    public ResponseEntity<?> variation(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @RequestBody(required = false) VariationRequest body) {
        if (!LoopbackRequestPolicy.isSameOrigin(request)) {
            return ApiError.refused();
        }
        Optional<ExplorerLine> line = body == null ? Optional.empty() : variationLine(body);
        if (line.isEmpty()) {
            return error(HttpStatus.BAD_REQUEST, "invalid_study_request");
        }
        return withAccount(sealedSession, authorization -> {
            StudyMainLine.Outcome outcome;
            try {
                outcome = StudyMainLine.walk(
                        line.get().end(),
                        openingExplorer::masters);
            } catch (DataAccessException exception) {
                return error(HttpStatus.SERVICE_UNAVAILABLE, "lichess_unavailable");
            }
            return switch (outcome) {
                case StudyMainLine.Failed failed -> lichessFailure(
                        failed.answer().status(), failed.answer().retryAfterSeconds());
                case StudyMainLine.Walked walked -> ok(VariationResponse.from(line.get(), walked.walk()));
            };
        });
    }

    /** Stockfish's best line from a position, after the main line runs out of theory. */
    @PostMapping("/api/study/engine-line")
    public ResponseEntity<?> engineLine(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @RequestBody(required = false) EngineLineRequest body) {
        if (!LoopbackRequestPolicy.isSameOrigin(request)) {
            return ApiError.refused();
        }
        Optional<ExplorerPosition> position = body == null ? Optional.empty() : ExplorerPosition.parse(body.fen());
        if (position.isEmpty()) {
            return error(HttpStatus.BAD_REQUEST, "invalid_study_request");
        }
        return withAccount(sealedSession, authorization -> {
            PositionAnalysis.Result result = positionAnalysis.bestLine(position.get());
            return switch (result.status()) {
                case READY -> {
                    List<MoveResponse> moves = legalPrefix(position.get(), result.moves());
                    yield moves.isEmpty()
                            ? error(HttpStatus.SERVICE_UNAVAILABLE, "engine_failed")
                            : ok(new EngineLineResponse(moves, result.centipawns(), result.mate()));
                }
                case NO_PROFILE -> error(HttpStatus.CONFLICT, "engine_profile_missing");
                case PROFILE_OUTDATED -> error(HttpStatus.CONFLICT, "engine_profile_outdated");
                case ENGINE_BUSY -> error(HttpStatus.SERVICE_UNAVAILABLE, "engine_busy");
                case ENGINE_UNAVAILABLE -> error(HttpStatus.SERVICE_UNAVAILABLE, "engine_unavailable");
                case FAILED -> error(HttpStatus.SERVICE_UNAVAILABLE, "engine_failed");
            };
        });
    }

    /** The moves of one Lichess Masters game, downloaded once and saved after that. */
    @PostMapping("/api/study/masters-games/{gameId}")
    public ResponseEntity<?> mastersGame(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @PathVariable("gameId") String gameId) {
        if (!LoopbackRequestPolicy.isSameOrigin(request)) {
            return ApiError.refused();
        }
        if (!OpeningExplorer.validGameId(gameId)) {
            return error(HttpStatus.BAD_REQUEST, "invalid_study_request");
        }
        return withAccount(sealedSession, authorization -> {
            OpeningExplorer.GameAnswer answer = openingExplorer.mastersGame(gameId);
            return switch (answer.status()) {
                case SUCCESS -> {
                    OpeningExplorer.MastersGame game = answer.game();
                    ExplorerPosition start = ExplorerPosition.parse(START_FEN).orElseThrow();
                    List<String> shown = game.movesUci().subList(
                            0, Math.min(game.movesUci().size(), ExplorerLine.MAX_MOVES));
                    Optional<ExplorerLine> line = ExplorerLine.play(start, shown);
                    yield line.isEmpty()
                            ? error(HttpStatus.BAD_GATEWAY, "invalid_lichess_response")
                            : ok(MastersGameResponse.from(game, line.get()));
                }
                case NOT_FOUND -> error(HttpStatus.NOT_FOUND, "masters_game_not_found");
                case UNAUTHORIZED -> lichessFailure(OpeningExplorer.Answer.Status.UNAUTHORIZED, null);
                case RATE_LIMITED -> lichessFailure(
                        OpeningExplorer.Answer.Status.RATE_LIMITED, answer.retryAfterSeconds());
                case INVALID_RESPONSE -> lichessFailure(OpeningExplorer.Answer.Status.INVALID_RESPONSE, null);
                case UNAVAILABLE -> lichessFailure(OpeningExplorer.Answer.Status.UNAVAILABLE, null);
            };
        });
    }

    private static Optional<ExplorerLine> variationLine(VariationRequest body) {
        Optional<ExplorerPosition> start = ExplorerPosition.parse(body.from() == null ? START_FEN : body.from());
        if (start.isEmpty() || body.moves() == null || body.moves().size() > ExplorerLine.MAX_MOVES) {
            return Optional.empty();
        }
        return ExplorerLine.play(start.get(), body.moves());
    }

    /** Engine output is untrusted: only the legal moves at the start of its line are kept. */
    private static List<MoveResponse> legalPrefix(ExplorerPosition start, List<String> moves) {
        var legal = new ArrayList<MoveResponse>();
        ExplorerPosition position = start;
        for (String uci : moves) {
            Optional<ExplorerLine> step = ExplorerLine.play(position, List.of(uci));
            if (step.isEmpty()) {
                break;
            }
            ExplorerLine.Step played = step.get().steps().getFirst();
            legal.add(MoveResponse.from(played));
            position = played.position();
        }
        return legal;
    }

    /**
     * Every request here needs only the account, which the local profile names without Lichess:
     * the Masters explorer answers without a login (owner decision 19).
     */
    private ResponseEntity<?> withAccount(
            String sealedSession, Function<LichessSessionAuthorization, ResponseEntity<?>> action) {
        LichessSessionAuthorization authorization = sessionAuthorizer.authorize(sealedSession);
        return switch (authorization.type()) {
            case CONNECTED, LOCAL -> action.apply(authorization);
            case DISCONNECTED -> {
                var response = ResponseEntity.status(HttpStatus.UNAUTHORIZED).cacheControl(CacheControl.noStore());
                if (authorization.clearCookie()) {
                    response.header(HttpHeaders.SET_COOKIE, LichessSessionCookies.cleared().toString());
                }
                yield response.body(new ApiError("not_connected"));
            }
            case RATE_LIMITED, UPSTREAM_UNAVAILABLE -> error(HttpStatus.SERVICE_UNAVAILABLE, "session_unavailable");
        };
    }

    private static ResponseEntity<?> lichessFailure(OpeningExplorer.Answer.Status status, Long retryAfterSeconds) {
        return switch (status) {
            case RATE_LIMITED -> ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .cacheControl(CacheControl.noStore())
                    .header(HttpHeaders.RETRY_AFTER, Long.toString(retryAfterSeconds == null ? 60 : retryAfterSeconds))
                    .body(new ApiError("lichess_rate_limited"));
            case UNAUTHORIZED -> error(HttpStatus.BAD_GATEWAY, "lichess_explorer_refused");
            case INVALID_RESPONSE -> error(HttpStatus.BAD_GATEWAY, "invalid_lichess_response");
            case UNAVAILABLE, SUCCESS -> error(HttpStatus.SERVICE_UNAVAILABLE, "lichess_unavailable");
        };
    }

    private static ResponseEntity<?> ok(Object body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }

    private static ResponseEntity<?> error(HttpStatus status, String code) {
        return ApiError.of(status, code);
    }

    public record VariationRequest(String from, List<String> moves) {}

    public record EngineLineRequest(String fen) {}

    public record MoveResponse(String uci, String san, String fen) {

        static MoveResponse from(ExplorerLine.Step step) {
            return new MoveResponse(step.uci(), step.san(), step.position().fen());
        }
    }

    public record MainLineMoveResponse(String uci, String san, String fen, long games) {}

    public record PlayerResponse(String name, @Nullable Integer rating, @Nullable String title) {

        static PlayerResponse from(OpeningExplorer.Player player) {
            return new PlayerResponse(player.name(), player.rating(), player.title());
        }
    }

    public record GameSummaryResponse(
            String id,
            PlayerResponse white,
            PlayerResponse black,
            GameJson.@Nullable PlayerColor winner,
            @Nullable Integer year) {}

    public record OpeningResponse(String eco, String name) {}

    /**
     * {@code opening} names the variation's own position: the deepest position along its moves that
     * the bundled Lichess opening table names, or null when none is named. {@code mainLineOpening}
     * is the deepest named opening the main line reaches, shown apart (owner decision, 2026-12-24,
     * docs/specs/study-variation.md). {@code games} are the Masters games that reached the
     * variation's position, most relevant first.
     */
    public record VariationResponse(
            String start,
            List<MoveResponse> variation,
            String fen,
            @Nullable OpeningResponse opening,
            @Nullable OpeningResponse mainLineOpening,
            long positionGames,
            List<MainLineMoveResponse> mainLine,
            StudyEnding ending,
            List<GameSummaryResponse> games,
            boolean stale) {

        static VariationResponse from(ExplorerLine line, StudyMainLine.Walk walk) {
            return new VariationResponse(
                    line.start().fen(),
                    line.steps().stream()
                            .map(MoveResponse::from)
                            .toList(),
                    line.end().fen(),
                    positionOpening(line),
                    walk.opening() == null ? null : new OpeningResponse(walk.opening().eco(), walk.opening().name()),
                    walk.positionGames(),
                    walk.steps().stream()
                            .map(step -> new MainLineMoveResponse(step.uci(), step.san(), step.fen(), step.games()))
                            .toList(),
                    StudyEnding.from(walk.ending()),
                    walk.games().stream()
                            .map(game -> new GameSummaryResponse(
                                    game.id(),
                                    PlayerResponse.from(game.white()),
                                    PlayerResponse.from(game.black()),
                                    GameJson.PlayerColor.ofNullable(game.winner()),
                                    game.year()))
                            .toList(),
                    walk.stale());
        }

        /** The deepest position from the line's start to its end that the opening table names. */
        static @Nullable OpeningResponse positionOpening(ExplorerLine line) {
            OpeningTable table = OpeningTable.bundled();
            Optional<OpeningTable.Opening> named = table.at(line.start());
            for (ExplorerLine.Step step : line.steps()) {
                Optional<OpeningTable.Opening> here = table.at(step.position());
                if (here.isPresent()) {
                    named = here;
                }
            }
            return named.map(opening -> new OpeningResponse(opening.eco(), opening.name())).orElse(null);
        }
    }

    /** The score is from White's side: centipawns or moves to mate, never both. */
    public record EngineLineResponse(List<MoveResponse> moves, @Nullable Integer centipawns, @Nullable Integer mate) {}

    /** {@code moves} holds at most the first {@value ExplorerLine#MAX_MOVES} of {@code totalPlies}. */
    public record MastersGameResponse(
            String id,
            PlayerResponse white,
            PlayerResponse black,
            MastersResult result,
            @Nullable Integer year,
            @Nullable String event,
            List<MoveResponse> moves,
            int totalPlies) {

        static MastersGameResponse from(OpeningExplorer.MastersGame game, ExplorerLine line) {
            return new MastersGameResponse(
                    game.id(),
                    PlayerResponse.from(game.white()),
                    PlayerResponse.from(game.black()),
                    MastersResult.of(game.result()),
                    game.year(),
                    game.event(),
                    line.steps().stream()
                            .map(MoveResponse::from)
                            .toList(),
                    game.movesUci().size());
        }
    }

    /** Why the walk along the Masters main line stopped, written in lower case. */
    public enum StudyEnding {
        LEFT_THEORY,
        REPETITION,
        PLY_LIMIT,
        INTERRUPTED;

        /** The value for StudyMainLine.Ending; the compiler requires a case for each of its values. */
        static StudyEnding from(StudyMainLine.Ending value) {
            return switch (value) {
                case LEFT_THEORY -> LEFT_THEORY;
                case REPETITION -> REPETITION;
                case PLY_LIMIT -> PLY_LIMIT;
                case INTERRUPTED -> INTERRUPTED;
            };
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    /** A Masters game's result, as its PGN writes it. */
    public enum MastersResult {
        WHITE_WON("1-0"),
        BLACK_WON("0-1"),
        DRAW("1/2-1/2"),
        UNKNOWN("*");

        private final String json;

        MastersResult(String json) {
            this.json = json;
        }

        @JsonValue
        String json() {
            return json;
        }

        static MastersResult of(String json) {
            for (MastersResult result : values()) {
                if (result.json.equals(json)) {
                    return result;
                }
            }
            throw new IllegalArgumentException("Unknown Masters result");
        }
    }
}
