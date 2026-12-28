package com.chesstweek.practice.web;

import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import jakarta.servlet.http.HttpServletRequest;

import com.fasterxml.jackson.annotation.JsonValue;
import org.jspecify.annotations.Nullable;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.games.api.CatalogGame;
import com.chesstweek.games.api.EnginePlayer;
import com.chesstweek.games.api.GameAnalysisSummaries;
import com.chesstweek.games.api.GameRef;
import com.chesstweek.games.api.GameShortlists;
import com.chesstweek.games.api.GameCard;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.practice.api.GuidedGames;
import com.chesstweek.practice.application.GuidedGamePlay;
import com.chesstweek.puzzles.api.PuzzleLevel;
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.web.GameJson;
import com.chesstweek.web.TrainingErrorCodes;
import com.chesstweek.web.TrainingRequests;

import static com.chesstweek.practice.web.ThinkingRequests.lower;
import static com.chesstweek.web.TrainingRequests.created;
import static com.chesstweek.web.TrainingRequests.error;
import static com.chesstweek.web.TrainingRequests.ok;

/**
 * Thinking Practice, Guided Game. Every endpoint is scoped to the authorized account, and every
 * write requires the same local origin. A move carries Stockfish's review only after the owner
 * committed it; nothing in a game hints at the next move before that. The owner's Lichess token is
 * used on the server only, to read the common replies, and never returned.
 */
@RestController
@RequestMapping("/api/training/guided-game")
public final class GuidedGameController {

    private static final int MAX_PLY = GuidedGames.MAX_PLIES - 1;
    private static final Pattern UCI = Pattern.compile("[a-h][1-8][a-h][1-8][qrbn]?");

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final GuidedGames games;
    private final GuidedGamePlay play;
    private final GameShortlists shortlists;
    private final GameAnalysisSummaries analysisSummaries;
    private final PuzzleLevel level;

    GuidedGameController(
            LichessSessionAuthorizer sessionAuthorizer, GuidedGames games, GuidedGamePlay play,
            GameShortlists shortlists, GameAnalysisSummaries analysisSummaries, PuzzleLevel level) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.games = games;
        this.play = play;
        this.shortlists = shortlists;
        this.analysisSummaries = analysisSummaries;
        this.level = level;
    }

    @GetMapping("/games")
    public ResponseEntity<?> saved(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession) {
        return TrainingRequests.read(sessionAuthorizer, sealedSession, account -> ok(new SavedResponse(
                new RatingLimitsResponse(GuidedGames.MIN_RATING, GuidedGames.MAX_RATING, level.level()),
                games.saved(account).stream().map(GuidedGameController::summary).toList())));
    }

    @PostMapping("/games")
    public ResponseEntity<?> start(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @RequestBody(required = false) StartRequest body) {
        boolean rated = body != null && body.rating() != null
                && EnginePlayer.isStep(body.rating());
        GuidedGames.Opponent opponent = body == null ? null : opponent(body.opponent());
        rated = rated && opponent != null;
        if (body != null && body.game() != null) {
            // In one of the owner's games: they play their own colour in it, so no side is sent.
            Optional<GameRef> game = GameRef.parse(body.game().source(), body.game().id());
            int ply = body.ply() == null ? -1 : body.ply();
            return TrainingRequests.write(request, sessionAuthorizer, sealedSession,
                    rated && game.isPresent() && ply >= 0 && ply <= GuidedGames.MAX_OPENING_PLIES && body.side() == null
                            && body.from() == null && body.moves() == null,
                    account -> play.startFromGame(account, game.get(), ply, body.rating(), opponent)
                            .<ResponseEntity<?>>map(started -> created(toResponse(started)))
                            .orElseGet(() -> error(HttpStatus.NOT_FOUND, TrainingErrorCodes.GAME_NOT_FOUND)));
        }
        GuidedGames.Side side = body == null ? null : ThinkingRequests.parse(GuidedGames.Side.class, body.side());
        if (body != null && (body.from() != null || body.moves() != null)) {
            // After a line, from an exact position or the normal start (docs/specs/explorer.md, "Addresses").
            List<String> moves = body.moves() == null ? List.of() : body.moves();
            boolean line = moves.size() <= GuidedGames.MAX_OPENING_PLIES
                    && moves.stream().allMatch(move -> move != null && UCI.matcher(move).matches())
                    && (body.from() == null || ExplorerPosition.parse(body.from()).isPresent());
            return TrainingRequests.write(request, sessionAuthorizer, sealedSession, rated && side != null && line,
                    account -> games.startLine(account, side, body.rating(), body.from(), moves, opponent)
                            .<ResponseEntity<?>>map(started -> created(toResponse(started)))
                            .orElseGet(() -> error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST)));
        }
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, rated && side != null,
                account -> created(toResponse(
                        games.start(account, side, body.rating(), null, List.of(), opponent))));
    }

    /**
     * The most played reply when no opponent is named, as the page starts; null when the named one
     * is misshapen. Stockfish is no longer an opponent to choose: it replies only where no games are
     * left (owner decision, 2026-12-09).
     */
    private static GuidedGames.Opponent opponent(OpponentRequest request) {
        if (request == null) {
            return GuidedGames.Opponent.commonReplies(1, 1);
        }
        if (!"common_replies".equals(request.kind()) || request.from() == null || request.to() == null
                || request.from() < 1 || request.from() > request.to() || request.to() > GuidedGames.MAX_REPLY_RANK) {
            return null;
        }
        return GuidedGames.Opponent.commonReplies(request.from(), request.to());
    }

    /**
     * The owner's games to start a game in: the {@value GameShortlists#RECENTLY_ANALYZED} most
     * recently analyzed and the favorites, as Games cards, each saying whether it is a favorite.
     */
    @GetMapping("/start-games")
    public ResponseEntity<?> startGames(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession) {
        return TrainingRequests.read(sessionAuthorizer, sealedSession, account -> {
            List<CatalogGame> recent = shortlists.recentlyAnalyzed(account);
            List<CatalogGame> favorites = shortlists.favorites(account);
            Set<GameRef> starred = favorites.stream().map(CatalogGame::ref).collect(Collectors.toSet());
            Map<GameRef, GameAnalysisSummaries.Summary> analyses = new HashMap<>();
            List<GameRef> refs = Stream.concat(recent.stream(), favorites.stream()).map(CatalogGame::ref).distinct().toList();
            for (int from = 0; from < refs.size(); from += GameAnalysisSummaries.MAX_GAMES) {
                analyses.putAll(analysisSummaries.latest(
                        account, refs.subList(from, Math.min(refs.size(), from + GameAnalysisSummaries.MAX_GAMES))));
            }
            return ok(new StartGamesResponse(
                    recent.stream().map(game -> startGame(game, analyses, starred)).toList(),
                    favorites.stream().map(game -> startGame(game, analyses, starred)).toList()));
        });
    }

    private static StartGameResponse startGame(
            CatalogGame game, Map<GameRef, GameAnalysisSummaries.Summary> analyses, Set<GameRef> starred) {
        return new StartGameResponse(
                GameCard.of(game, analyses.get(game.ref())), starred.contains(game.ref()));
    }

    @GetMapping("/games/{gameId}")
    public ResponseEntity<?> game(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("gameId") long gameId) {
        if (gameId < 1) {
            return error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
        }
        return TrainingRequests.read(sessionAuthorizer, sealedSession, account -> current(account, gameId));
    }

    /** Keeps the owner's move at {@code ply}, with Stockfish's verdict unless {@code verdict} is false. */
    @PostMapping("/games/{gameId}/moves/{ply}")
    public ResponseEntity<?> commit(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("gameId") long gameId,
            @PathVariable("ply") int ply,
            @RequestBody(required = false) CommitRequest body) {
        if (body != null && Boolean.FALSE.equals(body.verdict())) {
            boolean unjudged = gameId > 0 && validPly(ply) && body.helpLevel() == null && body.answers() == null
                    && body.move() != null && UCI.matcher(body.move()).matches();
            return TrainingRequests.write(request, sessionAuthorizer, sealedSession, unjudged,
                    account -> outcome(account, gameId, games.playUnjudged(account, gameId, ply, body.move())));
        }
        GuidedGames.HelpLevel helpLevel = body == null
                ? null : ThinkingRequests.parse(GuidedGames.HelpLevel.class, body.helpLevel());
        GuidedGames.Response response = body == null
                ? null : ThinkingRequests.response(body.answers(), body.move(), false);
        boolean valid = gameId > 0 && validPly(ply) && helpLevel != null && response != null;
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid,
                account -> played(account, gameId, play.commit(account, gameId, ply, helpLevel, response)));
    }

    /** Stockfish's verdict on the move already played at {@code ply}, by either side, kept with the game. */
    @PostMapping("/games/{gameId}/moves/{ply}/verdict")
    public ResponseEntity<?> verdict(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("gameId") long gameId,
            @PathVariable("ply") int ply) {
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, gameId > 0 && validPly(ply),
                account -> played(account, gameId, play.judgePlayed(account, gameId, ply)));
    }

    /** Takes back the move at {@code ply}, by either side, and every move after it. */
    @PostMapping("/games/{gameId}/moves/{ply}/take-back")
    public ResponseEntity<?> takeBack(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("gameId") long gameId,
            @PathVariable("ply") int ply) {
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, gameId > 0 && validPly(ply),
                account -> outcome(account, gameId, games.takeBack(account, gameId, ply)));
    }

    /**
     * The opponent's move at {@code ply}: with {@code move}, the reply the owner chose (Manual);
     * otherwise chosen with the owner's current {@code opponent} and {@code rating}, or the game's
     * own when none are sent. With {@code stockfish} false, only a Lichess move is played.
     */
    @PostMapping("/games/{gameId}/replies/{ply}")
    public ResponseEntity<?> reply(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("gameId") long gameId,
            @PathVariable("ply") int ply,
            @RequestBody(required = false) ReplyRequest body) {
        boolean valid = gameId > 0 && validPly(ply);
        if (body != null && body.move() != null) {
            boolean manual = valid && body.opponent() == null && body.rating() == null
                    && body.stockfish() == null && UCI.matcher(body.move()).matches();
            return TrainingRequests.write(request, sessionAuthorizer, sealedSession, manual,
                    account -> outcome(account, gameId, games.chooseReply(account, gameId, ply, body.move())));
        }
        GuidedGames.Opponent opponent = body == null || body.opponent() == null ? null : opponent(body.opponent());
        int rating = body == null || body.rating() == null ? 0 : body.rating();
        boolean stockfish = body == null || !Boolean.FALSE.equals(body.stockfish());
        boolean settings = body == null || (body.opponent() == null && body.rating() == null)
                || (opponent != null && EnginePlayer.isStep(rating));
        return TrainingRequests.writeLichessIfConnected(request, sessionAuthorizer, sealedSession, valid && settings,
                authorization -> played(authorization.accountId(), gameId,
                        authorization.type() == LichessSessionAuthorization.Type.CONNECTED
                        ? authorization.useAccessToken(
                                token -> play.reply(authorization.accountId(), gameId, ply, token, opponent, rating, stockfish))
                        : play.reply(authorization.accountId(), gameId, ply, null, opponent, rating, stockfish)));
    }

    /** Gives the owner the other side from the position at {@code ply}. */
    @PostMapping("/games/{gameId}/side/{ply}")
    public ResponseEntity<?> switchSide(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("gameId") long gameId,
            @PathVariable("ply") int ply) {
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, gameId > 0 && validPly(ply),
                account -> outcome(account, gameId, games.switchSide(account, gameId, ply)));
    }

    @PostMapping("/games/{gameId}/stop")
    public ResponseEntity<?> stop(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("gameId") long gameId) {
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, gameId > 0,
                account -> outcome(account, gameId, games.stop(account, gameId)));
    }

    @PostMapping("/games/{gameId}/save")
    public ResponseEntity<?> save(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("gameId") long gameId,
            @RequestBody(required = false) SaveRequest body) {
        String title = body == null ? null : body.title();
        boolean valid = gameId > 0 && (title == null
                || (!title.isBlank() && title.strip().length() <= GuidedGames.MAX_TITLE_LENGTH));
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid,
                account -> switch (games.save(account, gameId, title)) {
                    case SAVED -> current(account, gameId);
                    case NOT_FOUND -> error(HttpStatus.NOT_FOUND, TrainingErrorCodes.GUIDED_GAME_NOT_FOUND);
                    case FULL -> error(HttpStatus.CONFLICT, TrainingErrorCodes.TOO_MANY_GUIDED_GAMES);
                });
    }

    @DeleteMapping("/games/{gameId}")
    public ResponseEntity<?> delete(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("gameId") long gameId) {
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, gameId > 0,
                account -> games.delete(account, gameId)
                        ? ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build()
                        : error(HttpStatus.NOT_FOUND, TrainingErrorCodes.GUIDED_GAME_NOT_FOUND));
    }

    private ResponseEntity<?> played(String account, long gameId, GuidedGamePlay.Played played) {
        if (played.failure() != null) {
            return switch (played.failure()) {
                case NO_PROFILE -> error(HttpStatus.CONFLICT, TrainingErrorCodes.ENGINE_PROFILE_MISSING);
                case PROFILE_OUTDATED -> error(HttpStatus.CONFLICT, TrainingErrorCodes.ENGINE_PROFILE_OUTDATED);
                case ENGINE_BUSY -> error(HttpStatus.SERVICE_UNAVAILABLE, TrainingErrorCodes.ENGINE_BUSY);
                case ENGINE_UNAVAILABLE -> error(HttpStatus.SERVICE_UNAVAILABLE, TrainingErrorCodes.ENGINE_UNAVAILABLE);
                case FAILED -> error(HttpStatus.SERVICE_UNAVAILABLE, TrainingErrorCodes.ENGINE_FAILED);
                case LICHESS_RATE_LIMITED -> error(HttpStatus.SERVICE_UNAVAILABLE, TrainingErrorCodes.LICHESS_RATE_LIMITED);
                case LICHESS_UNAVAILABLE -> error(HttpStatus.SERVICE_UNAVAILABLE, TrainingErrorCodes.LICHESS_UNAVAILABLE);
                case NO_REPLIES_LEFT -> error(HttpStatus.CONFLICT, TrainingErrorCodes.NO_REPLIES_LEFT);
            };
        }
        return outcome(account, gameId, played.outcome());
    }

    private ResponseEntity<?> outcome(String account, long gameId, GuidedGames.Outcome outcome) {
        return switch (outcome) {
            case DONE -> current(account, gameId);
            case NOT_FOUND -> error(HttpStatus.NOT_FOUND, TrainingErrorCodes.GUIDED_GAME_NOT_FOUND);
            case STALE -> error(HttpStatus.CONFLICT, TrainingErrorCodes.GUIDED_GAME_STALE);
            case ILLEGAL_MOVE -> error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.ILLEGAL_MOVE);
            case INVALID -> error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
        };
    }

    private ResponseEntity<?> current(String account, long gameId) {
        return games.game(account, gameId)
                .<ResponseEntity<?>>map(game -> ok(toResponse(game)))
                .orElseGet(() -> error(HttpStatus.NOT_FOUND, TrainingErrorCodes.GUIDED_GAME_NOT_FOUND));
    }

    private static boolean validPly(int ply) {
        return ply >= 0 && ply <= MAX_PLY;
    }

    private static GameResponse toResponse(GuidedGames.Game game) {
        return new GameResponse(
                game.id(),
                color(game.ownerSide()),
                game.rating(),
                opponent(game.opponent()),
                game.saved(),
                game.title(),
                GuidedPhase.from(game.phase()),
                game.result() == null ? null : GuidedResult.from(game.result()),
                game.ending() == null ? null : GuidedEnding.from(game.ending()),
                game.startFen(),
                game.openingPlies(),
                game.fen(),
                game.previousFen(),
                game.lastMove(),
                game.lastMoveSan(),
                game.ply(),
                game.moves().stream().map(move -> new MoveResponse(
                        move.ply(), move.move(), move.san(), move.byOwner(),
                        move.attempts().stream().map(GuidedGameController::attempt).toList(),
                        move.reply() == null ? null : new ReplyResponse(
                                move.reply().rank(), move.reply().listed(), move.reply().games()),
                        move.manual(),
                        move.fen())).toList(),
                game.retriedHere().stream().map(GuidedGameController::attempt).toList(),
                GameJson.NamedOpening.along(Stream.concat(
                        Stream.of(game.startFen()), game.moves().stream().map(GuidedGames.Move::fen)).toList()));
    }

    private static OpponentResponse opponent(GuidedGames.Opponent opponent) {
        return opponent.kind() == GuidedGames.Opponent.Kind.STOCKFISH
                ? new OpponentResponse(OpponentKind.STOCKFISH, null, null)
                : new OpponentResponse(OpponentKind.COMMON_REPLIES, opponent.rankFrom(), opponent.rankTo());
    }

    private static AttemptResponse attempt(GuidedGames.Attempt attempt) {
        GuidedGames.ReviewView view = attempt.review();
        Map<String, AnswerResponse> answers = new LinkedHashMap<>();
        for (GuidedGames.Step step : GuidedGames.Step.values()) {
            GuidedGames.Answer answer = attempt.answers().get(step);
            if (answer != null) {
                answers.put(lower(step), new AnswerResponse(answer.text(), answer.notSure()));
            }
        }
        return new AttemptResponse(
                attempt.attemptNumber(),
                attempt.move(),
                attempt.moveSan(),
                GuidedHelpLevel.from(attempt.helpLevel()),
                GuidedAttemptState.from(attempt.state()),
                answers,
                view == null ? null : new ReviewResponse(
                        view.review().label(),
                        view.review().mateEvent(),
                        view.review().lossPercentagePoints(),
                        view.review().whiteExpectedBefore(),
                        view.review().whiteExpectedAfter(),
                        view.review().bestLine(),
                        view.bestLineSan(),
                        view.review().answerLine(),
                        view.answerLineSan(),
                        view.review().secondLine(),
                        view.secondLineSan(),
                        view.review().whiteCpAfter(),
                        view.review().whiteMateAfter()));
    }

    private static SummaryResponse summary(GuidedGames.Summary summary) {
        return new SummaryResponse(
                summary.id(),
                summary.title(),
                color(summary.ownerSide()),
                summary.rating(),
                opponent(summary.opponent()),
                summary.plies(),
                GuidedPhase.from(summary.phase()),
                summary.result() == null ? null : GuidedResult.from(summary.result()),
                summary.judged(),
                summary.inaccuracies(),
                summary.mistakes(),
                summary.blunders(),
                summary.retries(),
                summary.savedAt().toEpochMilli());
    }

    /**
     * A game from the standard starting position as {@code side}, or, with {@code game} and no
     * side, in one of the owner's games after its first {@code ply} moves. With {@code moves},
     * UCI, or {@code from}, a FEN, it begins with that line already played. Without an
     * {@code opponent}, the most played reply is played.
     */
    public record StartRequest(
            String side, Integer rating, GameRequest game, Integer ply, OpponentRequest opponent,
            String from, List<String> moves) {}

    /** {@code kind} is {@code common_replies}, with the ranks {@code from} to {@code to}. */
    public record OpponentRequest(String kind, Integer from, Integer to) {}

    /** {@code from} and {@code to} are null for Stockfish. */
    public record OpponentResponse(OpponentKind kind, @Nullable Integer from, @Nullable Integer to) {}

    public record ReplyResponse(int rank, int listed, long games) {}

    /**
     * Either the reply the owner chose, {@code move}, or the current {@code opponent} with
     * Stockfish's {@code rating}; {@code stockfish} false keeps Stockfish from replying.
     */
    public record ReplyRequest(String move, OpponentRequest opponent, Integer rating, Boolean stockfish) {}

    public record GameRequest(String source, String id) {}

    public record StartGameResponse(GameCard game, boolean favorite) {}

    public record StartGamesResponse(List<StartGameResponse> recent, List<StartGameResponse> favorites) {}

    /** With {@code verdict} false only the {@code move} is sent, and Stockfish does not judge it. */
    public record CommitRequest(
            String helpLevel, Map<String, ThinkingRequests.AnswerRequest> answers, String move, Boolean verdict) {}

    public record SaveRequest(String title) {}

    public record RatingLimitsResponse(int lowest, int highest, int standard) {}

    public record SavedResponse(RatingLimitsResponse ratings, List<SummaryResponse> games) {}

    public record SummaryResponse(
            long id,
            @Nullable String title,
            GameJson.PlayerColor ownerSide,
            int rating,
            OpponentResponse opponent,
            int plies,
            GuidedPhase phase,
            @Nullable GuidedResult result,
            int judged,
            int inaccuracies,
            int mistakes,
            int blunders,
            int retries,
            long savedAtMs) {}

    public record GameResponse(
            long id,
            GameJson.PlayerColor ownerSide,
            int rating,
            OpponentResponse opponent,
            boolean saved,
            @Nullable String title,
            GuidedPhase phase,
            @Nullable GuidedResult result,
            @Nullable GuidedEnding ending,
            String startFen,
            int openingPlies,
            String fen,
            @Nullable String previousFen,
            @Nullable String lastMove,
            @Nullable String lastMoveSan,
            int ply,
            List<MoveResponse> moves,
            List<AttemptResponse> retriedHere,
            List<GameJson.NamedOpening> openings) {}

    /**
     * {@code reply} says how a common reply was chosen, null for any other move; {@code manual}
     * marks an owner-chosen reply; {@code fen} is the exact position after the move.
     */
    public record MoveResponse(
            int ply,
            String move,
            String san,
            boolean byOwner,
            List<AttemptResponse> attempts,
            @Nullable ReplyResponse reply,
            boolean manual, String fen) {}

    public record AnswerResponse(String text, boolean notSure) {}

    public record AttemptResponse(
            int attemptNumber,
            String move,
            String moveSan,
            GuidedHelpLevel helpLevel,
            GuidedAttemptState state,
            Map<String, AnswerResponse> answers,
            @Nullable ReviewResponse review) {}

    public record ReviewResponse(
            String label,
            String mateEvent,
            double lossPercentagePoints,
            int whiteExpectedBefore,
            int whiteExpectedAfter,
            List<String> bestLine,
            List<String> bestLineSan,
            List<String> answerLine,
            List<String> answerLineSan,
            List<String> secondLine,
            List<String> secondLineSan,
            @Nullable Integer whiteCpAfter,
            @Nullable Integer whiteMateAfter) {}

    /** Whose turn a Guided Game is at, or that it is finished, written in lower case. */
    public enum GuidedPhase {
        OWNER_TO_MOVE,
        ENGINE_TO_MOVE,
        FINISHED;

        /** The value for GuidedGames.Phase; the compiler requires a case for each of its values. */
        static GuidedPhase from(GuidedGames.Phase value) {
            return switch (value) {
                case OWNER_TO_MOVE -> OWNER_TO_MOVE;
                case ENGINE_TO_MOVE -> ENGINE_TO_MOVE;
                case FINISHED -> FINISHED;
            };
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    /** How a Guided Game ended, written in lower case. */
    public enum GuidedResult {
        WHITE_WINS,
        BLACK_WINS,
        DRAW,
        STOPPED;

        /** The value for GuidedGames.Result; the compiler requires a case for each of its values. */
        static GuidedResult from(GuidedGames.Result value) {
            return switch (value) {
                case WHITE_WINS -> WHITE_WINS;
                case BLACK_WINS -> BLACK_WINS;
                case DRAW -> DRAW;
                case STOPPED -> STOPPED;
            };
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    /** Why a Guided Game ended, written in lower case. */
    public enum GuidedEnding {
        CHECKMATE,
        STALEMATE,
        INSUFFICIENT_MATERIAL,
        THREEFOLD_REPETITION,
        FIFTY_MOVE_RULE,
        MOVE_LIMIT,
        STOPPED;

        /** The value for GuidedGames.Ending; the compiler requires a case for each of its values. */
        static GuidedEnding from(GuidedGames.Ending value) {
            return switch (value) {
                case CHECKMATE -> CHECKMATE;
                case STALEMATE -> STALEMATE;
                case INSUFFICIENT_MATERIAL -> INSUFFICIENT_MATERIAL;
                case THREEFOLD_REPETITION -> THREEFOLD_REPETITION;
                case FIFTY_MOVE_RULE -> FIFTY_MOVE_RULE;
                case MOVE_LIMIT -> MOVE_LIMIT;
                case STOPPED -> STOPPED;
            };
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    /** Who plays the other side of a Guided Game, written in lower case. */
    public enum OpponentKind {
        STOCKFISH,
        COMMON_REPLIES;

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    /** How much help an attempt had, written in lower case. */
    public enum GuidedHelpLevel {
        FULL,
        CUES,
        NONE;

        /** The value for GuidedGames.HelpLevel; the compiler requires a case for each of its values. */
        static GuidedHelpLevel from(GuidedGames.HelpLevel value) {
            return switch (value) {
                case FULL -> FULL;
                case CUES -> CUES;
                case NONE -> NONE;
            };
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    /** Whether an attempt was kept or retried, written in lower case. */
    public enum GuidedAttemptState {
        KEPT,
        RETRIED;

        /** The value for GuidedGames.AttemptState; the compiler requires a case for each of its values. */
        static GuidedAttemptState from(GuidedGames.AttemptState value) {
            return switch (value) {
                case KEPT -> KEPT;
                case RETRIED -> RETRIED;
            };
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    /** The colour for GuidedGames.Side; the compiler requires a case for each of its values. */
    private static GameJson.PlayerColor color(GuidedGames.Side value) {
        return switch (value) {
            case WHITE -> GameJson.PlayerColor.WHITE;
            case BLACK -> GameJson.PlayerColor.BLACK;
        };
    }
}
