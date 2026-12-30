package com.chesstweek.practice.web;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Pattern;

import com.fasterxml.jackson.annotation.JsonValue;
import jakarta.servlet.http.HttpServletRequest;
import org.jspecify.annotations.Nullable;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.games.api.EngineBenchmark;
import com.chesstweek.games.api.EnginePlayer;
import com.chesstweek.games.api.PositionAnalysis;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.openings.api.Repertoires;
import com.chesstweek.practice.api.BotGames;
import com.chesstweek.practice.application.BotGamePlay;
import com.chesstweek.puzzles.api.PuzzleLevel;
import com.chesstweek.web.GameJson;
import com.chesstweek.web.TrainingErrorCodes;
import com.chesstweek.web.TrainingRequests;

import static com.chesstweek.web.TrainingRequests.created;
import static com.chesstweek.web.TrainingRequests.error;
import static com.chesstweek.web.TrainingRequests.ok;

/**
 * Play against Stockfish (docs/specs/bot-games.md). Every endpoint is scoped to the authorized
 * account, and every write requires the same local origin. A game in progress shows its moves and the owner's
 * clock only: neither the opening the bot plays nor anything Stockfish thinks of the position.
 */
@RestController
@RequestMapping("/api/training/bot-games")
public final class BotGameController {

    private static final Pattern UCI = Pattern.compile("[a-h][1-8][a-h][1-8][qrbn]?");
    private static final Map<String, BotGames.Side> SIDES =
            Map.of("white", BotGames.Side.WHITE, "black", BotGames.Side.BLACK);
    private static final int MIN_SEARCH = 2;
    private static final int MAX_SEARCH = 80;

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final BotGames games;
    private final BotGamePlay play;
    private final Repertoires repertoires;
    private final EngineBenchmark benchmark;
    private final PuzzleLevel level;

    BotGameController(LichessSessionAuthorizer sessionAuthorizer, BotGames games, BotGamePlay play,
            Repertoires repertoires, EngineBenchmark benchmark, PuzzleLevel level) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.games = games;
        this.play = play;
        this.repertoires = repertoires;
        this.benchmark = benchmark;
        this.level = level;
    }

    /** The game being played or the last one, the results at each rating, and what can be chosen. */
    @GetMapping
    public ResponseEntity<?> home(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession) {
        return TrainingRequests.read(sessionAuthorizer, sealedSession, account -> ok(new BotGameHomeResponse(
                games.latest(account).map(this::toResponse).orElse(null),
                games.records(account).stream()
                        .map(record -> new BotRatingResponse(record.rating(), record.wins(), record.draws(),
                                record.losses(), record.streak(), record.bestStreak(), record.beaten()))
                        .toList(),
                repertoires.list(account).stream()
                        .map(repertoire -> new BotRepertoireResponse(repertoire.id(), repertoire.label(),
                                repertoire.name(), repertoire.subname(),
                                GameJson.PlayerColor.of(repertoire.color().value())))
                        .toList(),
                new BotGameChoicesResponse(EnginePlayer.MIN_RATING, EnginePlayer.FULL_STRENGTH,
                        EnginePlayer.RATING_STEP, EnginePlayer.LOWEST_MEASURED_RATING, level.level(),
                        BotGames.DEFAULT_MINUTES, BotGames.MAX_MINUTES, BotGames.WINS_TO_BEAT, BotGames.MAX_OPENINGS))));
    }

    @GetMapping("/openings")
    public ResponseEntity<?> openings(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @RequestParam(name = "query", defaultValue = "") String query) {
        String text = query.strip();
        return TrainingRequests.read(sessionAuthorizer, sealedSession, account ->
                text.length() < MIN_SEARCH || text.length() > MAX_SEARCH
                        ? error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST)
                        : ok(new BotOpeningSearchResponse(games.searchOpenings(text).stream()
                                .map(opening -> new BotNamedOpeningResponse(opening.name(), color(opening.botSide())))
                                .toList())));
    }

    @PostMapping
    public ResponseEntity<?> start(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @RequestBody(required = false) StartRequest body) {
        List<BotGames.Opening> openings = body == null ? null : openings(body.openings());
        boolean valid = openings != null && body.rating() != null && EnginePlayer.isStep(body.rating())
                && body.minutes() != null && body.minutes() >= 1 && body.minutes() <= BotGames.MAX_MINUTES
                && (body.side() == null ? !openings.isEmpty() : SIDES.containsKey(body.side()))
                && !(Boolean.TRUE.equals(body.casual()) && Boolean.TRUE.equals(body.timed()));
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid, account -> {
            // Without a benchmark Stockfish cannot move, so the game would stop at its first reply.
            if (!benchmark.canSearch()) {
                return error(HttpStatus.CONFLICT, TrainingErrorCodes.ENGINE_PROFILE_MISSING);
            }
            BotGames.Started started = games.start(account, body.rating(), body.minutes(),
                    Boolean.TRUE.equals(body.timed()), body.side() == null ? null : SIDES.get(body.side()), openings,
                    Boolean.TRUE.equals(body.casual()));
            return switch (started.outcome()) {
                case STARTED -> created(toResponse(started.game()));
                case IN_PROGRESS -> error(HttpStatus.CONFLICT, TrainingErrorCodes.BOT_GAME_IN_PROGRESS);
                case REPERTOIRE_NOT_FOUND -> error(HttpStatus.NOT_FOUND, TrainingErrorCodes.REPERTOIRE_NOT_FOUND);
                case OPENING_NOT_FOUND -> error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
            };
        });
    }

    @PostMapping("/{gameId}/moves/{ply}")
    public ResponseEntity<?> move(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("gameId") long gameId,
            @PathVariable("ply") int ply,
            @RequestBody(required = false) MoveRequest body) {
        boolean valid = gameId > 0 && validPly(ply)
                && body != null && body.move() != null && UCI.matcher(body.move()).matches();
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid,
                account -> outcome(account, gameId, games.move(account, gameId, ply, body.move())));
    }

    @PostMapping("/{gameId}/replies/{ply}")
    public ResponseEntity<?> reply(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("gameId") long gameId,
            @PathVariable("ply") int ply) {
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, gameId > 0 && validPly(ply),
                account -> {
                    BotGamePlay.Played played = play.reply(account, gameId, ply);
                    return played.engine() == null
                            ? outcome(account, gameId, played.outcome()) : engineFailure(played.engine());
                });
    }

    @PostMapping("/{gameId}/resign")
    public ResponseEntity<?> resign(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("gameId") long gameId) {
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, gameId > 0,
                account -> outcome(account, gameId, games.resign(account, gameId)));
    }

    /** Takes back the owner's last move and Stockfish's answer, in a casual game with {@code ply} moves. */
    @PostMapping("/{gameId}/take-backs/{ply}")
    public ResponseEntity<?> takeBack(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("gameId") long gameId,
            @PathVariable("ply") int ply) {
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, gameId > 0 && validPly(ply),
                account -> outcome(account, gameId, games.takeBack(account, gameId, ply)));
    }

    /** Takes the game away; from a losing position only once the owner agrees that the streak ends. */
    @PostMapping("/{gameId}/abort")
    public ResponseEntity<?> abort(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("gameId") long gameId,
            @RequestBody(required = false) AbortRequest body) {
        boolean valid = gameId > 0 && body != null && body.endStreak() != null;
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid, account -> ended(account, gameId,
                play.abort(account, gameId, body.endStreak()), TrainingErrorCodes.BOT_GAME_LOSING));
    }

    /** Offers a draw, which Stockfish refuses where it stands better. */
    @PostMapping("/{gameId}/draw")
    public ResponseEntity<?> draw(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("gameId") long gameId) {
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, gameId > 0, account -> ended(account, gameId,
                play.offerDraw(account, gameId), TrainingErrorCodes.BOT_GAME_DRAW_REFUSED));
    }

    /** Stockfish's best move for the owner, in a casual game with {@code ply} moves. Nothing is stored. */
    @PostMapping("/{gameId}/hints/{ply}")
    public ResponseEntity<?> hint(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("gameId") long gameId,
            @PathVariable("ply") int ply) {
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, gameId > 0 && validPly(ply), account -> {
            BotGamePlay.Hint hint = play.hint(account, gameId, ply);
            if (hint.outcome() != null) {
                return outcome(account, gameId, hint.outcome());
            }
            return hint.engine() == null
                    ? ok(new BotGameHintResponse(hint.move())) : engineFailure(playerStatus(hint.engine()));
        });
    }

    /** Asked when the owner's clock reaches zero on the page; the server's own clock decides. */
    @PostMapping("/{gameId}/clock")
    public ResponseEntity<?> clock(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("gameId") long gameId) {
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, gameId > 0,
                account -> outcome(account, gameId, games.checkClock(account, gameId)));
    }

    private ResponseEntity<?> ended(String account, long gameId, BotGamePlay.Ended ended, String refusal) {
        if (ended.refused()) {
            return error(HttpStatus.CONFLICT, refusal);
        }
        return ended.engine() == null
                ? outcome(account, gameId, ended.outcome()) : engineFailure(playerStatus(ended.engine()));
    }

    private ResponseEntity<?> outcome(String account, long gameId, BotGames.Outcome outcome) {
        return switch (outcome) {
            case DONE -> games.game(account, gameId)
                    .<ResponseEntity<?>>map(game -> ok(toResponse(game)))
                    .orElseGet(() -> error(HttpStatus.NOT_FOUND, TrainingErrorCodes.BOT_GAME_NOT_FOUND));
            case CANCELLED -> ResponseEntity.noContent().build();
            case NOT_FOUND -> error(HttpStatus.NOT_FOUND, TrainingErrorCodes.BOT_GAME_NOT_FOUND);
            case STALE -> error(HttpStatus.CONFLICT, TrainingErrorCodes.BOT_GAME_STALE);
            case ILLEGAL_MOVE -> error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.ILLEGAL_MOVE);
            case RATED -> error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
        };
    }

    private static ResponseEntity<?> engineFailure(EnginePlayer.Status status) {
        return switch (status) {
            case NO_PROFILE -> error(HttpStatus.CONFLICT, TrainingErrorCodes.ENGINE_PROFILE_MISSING);
            case PROFILE_OUTDATED -> error(HttpStatus.CONFLICT, TrainingErrorCodes.ENGINE_PROFILE_OUTDATED);
            case ENGINE_BUSY -> error(HttpStatus.SERVICE_UNAVAILABLE, TrainingErrorCodes.ENGINE_BUSY);
            case ENGINE_UNAVAILABLE -> error(HttpStatus.SERVICE_UNAVAILABLE, TrainingErrorCodes.ENGINE_UNAVAILABLE);
            case READY, FAILED -> error(HttpStatus.SERVICE_UNAVAILABLE, TrainingErrorCodes.ENGINE_FAILED);
        };
    }

    private static EnginePlayer.Status playerStatus(PositionAnalysis.Status status) {
        return switch (status) {
            case READY -> EnginePlayer.Status.READY;
            case NO_PROFILE -> EnginePlayer.Status.NO_PROFILE;
            case PROFILE_OUTDATED -> EnginePlayer.Status.PROFILE_OUTDATED;
            case ENGINE_BUSY -> EnginePlayer.Status.ENGINE_BUSY;
            case ENGINE_UNAVAILABLE -> EnginePlayer.Status.ENGINE_UNAVAILABLE;
            case FAILED -> EnginePlayer.Status.FAILED;
        };
    }

    private static boolean validPly(int ply) {
        return ply >= 0 && ply < BotGames.MAX_PLIES;
    }

    /** The chosen openings without repeats; null when the list or any entry is misshapen. */
    private static @Nullable List<BotGames.Opening> openings(@Nullable List<OpeningRequest> chosen) {
        if (chosen == null || chosen.size() > BotGames.MAX_OPENINGS) {
            return null;
        }
        List<BotGames.Opening> openings = new ArrayList<>();
        for (OpeningRequest opening : chosen) {
            if (opening == null || (opening.repertoireId() == null) == (opening.name() == null)
                    || (opening.repertoireId() != null && opening.repertoireId() <= 0)
                    || (opening.name() != null
                            && (opening.name().isBlank() || opening.name().length() > BotGames.MAX_OPENING_NAME))) {
                return null;
            }
            openings.add(new BotGames.Opening(opening.repertoireId(), opening.name()));
        }
        return openings.stream().distinct().toList();
    }

    private static GameJson.PlayerColor color(BotGames.Side side) {
        return side == BotGames.Side.WHITE ? GameJson.PlayerColor.WHITE : GameJson.PlayerColor.BLACK;
    }

    private BotGameResponse toResponse(BotGames.Game game) {
        return new BotGameResponse(
                game.id(),
                color(game.ownerSide()),
                game.rating(),
                game.minutes(),
                game.timed(),
                game.openings().stream()
                        .map(opening -> new BotGameOpeningResponse(opening.repertoireId(), opening.name(),
                                opening.name() == null ? null
                                        : games.openingSide(opening.name()).map(BotGameController::color).orElse(null)))
                        .toList(),
                game.finished() ? BotGamePhase.FINISHED
                        : game.ownerToMove() ? BotGamePhase.OWNER_TO_MOVE : BotGamePhase.BOT_TO_MOVE,
                game.ply(),
                game.moves(),
                game.sans(),
                GameJson.NamedOpening.along(game.positions()),
                game.fen(),
                game.ownerMs(),
                game.clockRunning(),
                game.casual(),
                game.ending() == null ? null : BotGameEnding.from(game.ending()),
                game.result() == null ? null
                        : GameJson.GameOutcome.of(Objects.requireNonNull(game.result()).name().toLowerCase(Locale.ROOT)),
                game.stored() == null ? null : game.stored().id());
    }

    /**
     * {@code side} is the owner's side, needed without openings; a chosen opening decides it instead.
     * There is a clock only where {@code timed} asks for one, and never in a {@code casual} game.
     */
    public record StartRequest(@Nullable Integer rating, @Nullable Integer minutes, @Nullable Boolean timed,
            @Nullable String side, @Nullable List<OpeningRequest> openings, @Nullable Boolean casual) {}

    /** {@code endStreak} agrees that the winning streak ends with the game. */
    public record AbortRequest(@Nullable Boolean endStreak) {}

    public record OpeningRequest(@Nullable Long repertoireId, @Nullable String name) {}

    public record MoveRequest(@Nullable String move) {}

    public record BotGameHomeResponse(
            @Nullable BotGameResponse game,
            List<BotRatingResponse> ratings,
            List<BotRepertoireResponse> repertoires,
            BotGameChoicesResponse choices) {}

    public record BotRatingResponse(int rating, int wins, int draws, int losses, int streak, int bestStreak,
            boolean beaten) {}

    /** {@code name} is the whole name: the {@code opening} it is made for, and the {@code subname} if it has one. */
    public record BotRepertoireResponse(long id, String name, String opening, String subname,
            GameJson.PlayerColor botSide) {}

    public record BotGameChoicesResponse(
            int lowestRating,
            int fullStrength,
            int ratingStep,
            int lowestMeasuredRating,
            int standardRating,
            int standardMinutes,
            int maxMinutes,
            int winsToBeat,
            int maxOpenings) {}

    /** {@code move} is in UCI. */
    public record BotGameHintResponse(String move) {}

    public record BotOpeningSearchResponse(List<BotNamedOpeningResponse> openings) {}

    public record BotNamedOpeningResponse(String name, GameJson.PlayerColor botSide) {}

    /** {@code botSide} is the side the bot plays a listed opening from; a repertoire has its own. */
    public record BotGameOpeningResponse(@Nullable Long repertoireId, @Nullable String name,
            GameJson.@Nullable PlayerColor botSide) {}

    /**
     * {@code storedGameId} is the finished game's ID in Games, where its source is {@code bot}. A
     * {@code casual} game counts in no rating.
     * {@code sans} are the moves as they are written, and {@code namedOpenings} the openings on the way.
     */
    public record BotGameResponse(
            long id,
            GameJson.PlayerColor ownerSide,
            int rating,
            int minutes,
            boolean timed,
            List<BotGameOpeningResponse> openings,
            BotGamePhase phase,
            int ply,
            List<String> moves,
            List<String> sans,
            List<GameJson.NamedOpening> namedOpenings,
            String fen,
            long ownerMs,
            boolean clockRunning,
            boolean casual,
            @Nullable BotGameEnding ending,
            GameJson.@Nullable GameOutcome result,
            @Nullable String storedGameId) {}

    /** Whose turn a bot game is at, or that it is finished, written in lower case. */
    public enum BotGamePhase {
        OWNER_TO_MOVE,
        BOT_TO_MOVE,
        FINISHED;

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    /** Why a bot game ended, written in lower case. */
    public enum BotGameEnding {
        CHECKMATE,
        STALEMATE,
        INSUFFICIENT_MATERIAL,
        THREEFOLD_REPETITION,
        FIFTY_MOVE_RULE,
        MOVE_LIMIT,
        RESIGNATION,
        TIMEOUT,
        AGREEMENT;

        /** The value for BotGames.Ending; the compiler requires a case for each of its values. */
        static BotGameEnding from(BotGames.Ending value) {
            return switch (value) {
                case CHECKMATE -> CHECKMATE;
                case STALEMATE -> STALEMATE;
                case INSUFFICIENT_MATERIAL -> INSUFFICIENT_MATERIAL;
                case THREEFOLD_REPETITION -> THREEFOLD_REPETITION;
                case FIFTY_MOVE_RULE -> FIFTY_MOVE_RULE;
                case MOVE_LIMIT -> MOVE_LIMIT;
                case RESIGNATION -> RESIGNATION;
                case TIMEOUT -> TIMEOUT;
                case AGREEMENT -> AGREEMENT;
            };
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }
}
