package com.chesstweek.openings.web;

import java.util.ArrayList;
import java.util.Comparator;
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
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.games.api.GameReviews;
import com.chesstweek.games.api.MoveJudge;
import com.chesstweek.games.api.PositionAnalysis;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.openings.api.OpeningExplorer;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.web.ApiError;
import com.chesstweek.web.LichessSessionCookies;
import com.chesstweek.web.LoopbackRequestPolicy;

/**
 * The interactive playthrough with Stockfish (Stage 10 Part 5): the owner's move judged with the
 * Game Review rules, and the other side's reply. While the line is in theory the reply is the
 * most played Lichess Masters move, by the main-line rule of at least two Masters games; after
 * that it is Stockfish's best move. When Lichess cannot answer, Stockfish replies and the line
 * stays in theory, so the next move asks Lichess again. Each request runs the engine or asks
 * Lichess, so each is a same-origin POST; the request is validated before the session is checked,
 * and the Lichess token stays on the server. Nothing is stored.
 */
@RestController
public final class PlaythroughController {

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final OpeningExplorer openingExplorer;
    private final MoveJudge moveJudge;
    private final PositionAnalysis positionAnalysis;

    PlaythroughController(
            LichessSessionAuthorizer sessionAuthorizer,
            OpeningExplorer openingExplorer,
            MoveJudge moveJudge,
            PositionAnalysis positionAnalysis) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.openingExplorer = openingExplorer;
        this.moveJudge = moveJudge;
        this.positionAnalysis = positionAnalysis;
    }

    /**
     * Judges the owner's move from {@code fen} and plays the other side's reply, unless the move
     * ended the game. {@code depth} is "quick" (the default) or "deep"; {@code theory} (true when
     * absent) says whether the line is still in Masters theory.
     */
    @PostMapping("/api/study/playthrough/move")
    public ResponseEntity<?> move(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @RequestBody(required = false) MoveRequest body) {
        if (!LoopbackRequestPolicy.isSameOrigin(request)) {
            return ApiError.refused();
        }
        Optional<ExplorerPosition> before = body == null ? Optional.empty() : ExplorerPosition.parse(body.fen());
        Optional<MoveJudge.Depth> depth = body == null ? Optional.empty() : depth(body.depth());
        Optional<ExplorerLine> played = before.isEmpty() || body.move() == null
                ? Optional.empty()
                : ExplorerLine.play(before.get(), List.of(body.move()));
        Optional<Optional<MoveJudge.Previous>> previous = before.isEmpty() ? Optional.empty()
                : previous(body.previous(), before.get());
        if (played.isEmpty() || depth.isEmpty() || previous.isEmpty()) {
            return error(HttpStatus.BAD_REQUEST, "invalid_playthrough_request");
        }
        ExplorerLine.Step step = played.get().steps().getFirst();
        boolean theory = body.theory() == null || body.theory();
        return withAccount(sealedSession, authorization -> {
            MoveJudge.Result result = moveJudge.judge(
                    before.get(), step.uci(), depth.get(), previous.get().orElse(null));
            if (result.status() != MoveJudge.Status.READY) {
                return engineFailure(result.status());
            }
            MoveJudge.Judgement judgement = result.judgement();
            // Engine output is untrusted: a line must start with a legal move to be used at all.
            List<MoveResponse> bestLine = legalPrefix(before.get(), judgement.bestLine());
            List<MoveResponse> answerLine = legalPrefix(step.position(), judgement.answerLine());
            boolean finished = judgement.ending() != MoveJudge.Ending.NONE;
            if (bestLine.isEmpty() || (!finished && answerLine.isEmpty())) {
                return error(HttpStatus.SERVICE_UNAVAILABLE, "engine_failed");
            }
            JudgementResponse judged = JudgementResponse.from(judgement, bestLine, answerLine);
            if (finished) {
                return ok(new MovePlayedResponse(MoveResponse.from(step), judged, null, false, false));
            }
            Masters masters = theory ? masters(step.position()) : Masters.LEFT_THEORY;
            ReplyResponse reply = masters.move() != null
                    ? reply(masters.move(), ReplySource.MASTERS, masters.games(), depth.get(), null)
                    // Stockfish's reply is the first move of the line it scored, so that score holds after it.
                    : reply(stepOf(step.position(), answerLine.getFirst().uci()), ReplySource.STOCKFISH, null, depth.get(),
                            new EvaluationResponse(judgement.whiteExpectedAfter(),
                                    judgement.scoreAfter().centipawns(), judgement.scoreAfter().mate()));
            return ok(new MovePlayedResponse(
                    MoveResponse.from(step), judged, reply, masters.inTheory(), masters.lichessFailed()));
        });
    }

    /**
     * The other side's move from {@code fen}, for a playthrough that starts with the other side to
     * move. {@code depth} and {@code theory} are as for a move.
     */
    @PostMapping("/api/study/playthrough/reply")
    public ResponseEntity<?> reply(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @RequestBody(required = false) ReplyRequest body) {
        if (!LoopbackRequestPolicy.isSameOrigin(request)) {
            return ApiError.refused();
        }
        Optional<ExplorerPosition> position = body == null ? Optional.empty() : ExplorerPosition.parse(body.fen());
        Optional<MoveJudge.Depth> depth = body == null ? Optional.empty() : depth(body.depth());
        if (position.isEmpty() || depth.isEmpty() || !position.get().hasLegalMove()) {
            return error(HttpStatus.BAD_REQUEST, "invalid_playthrough_request");
        }
        boolean theory = body.theory() == null || body.theory();
        Function<LichessSessionAuthorization, ResponseEntity<?>> action = authorization -> {
            Masters masters = theory ? masters(position.get()) : Masters.LEFT_THEORY;
            if (masters.move() != null) {
                return ok(new ReplyPlayedResponse(
                        reply(masters.move(), ReplySource.MASTERS, masters.games(), depth.get(), null), true, false));
            }
            PositionAnalysis.Result result = positionAnalysis.bestLine(position.get(), depth.get());
            if (result.status() != PositionAnalysis.Status.READY) {
                return engineFailure(switch (result.status()) {
                    case READY, FAILED -> MoveJudge.Status.FAILED;
                    case NO_PROFILE -> MoveJudge.Status.NO_PROFILE;
                    case PROFILE_OUTDATED -> MoveJudge.Status.PROFILE_OUTDATED;
                    case ENGINE_BUSY -> MoveJudge.Status.ENGINE_BUSY;
                    case ENGINE_UNAVAILABLE -> MoveJudge.Status.ENGINE_UNAVAILABLE;
                });
            }
            List<MoveResponse> line = legalPrefix(position.get(), result.moves());
            if (line.isEmpty()) {
                return error(HttpStatus.SERVICE_UNAVAILABLE, "engine_failed");
            }
            EvaluationResponse scored = result.whiteExpected() == null
                    ? null
                    : new EvaluationResponse(result.whiteExpected(), result.centipawns(), result.mate());
            ReplyResponse reply = reply(
                    stepOf(position.get(), line.getFirst().uci()), ReplySource.STOCKFISH, null, depth.get(), scored);
            return ok(new ReplyPlayedResponse(reply, masters.inTheory(), masters.lichessFailed()));
        };
        return withAccount(sealedSession, action);
    }

    /**
     * The Masters main move from a position. Without one the line has left theory; when Lichess
     * fails, Stockfish replies but the line stays in theory.
     */
    private Masters masters(ExplorerPosition position) {
        OpeningExplorer.Answer answer;
        try {
            answer = openingExplorer.masters(position);
        } catch (DataAccessException exception) {
            return Masters.FAILED;
        }
        if (answer.status() != OpeningExplorer.Answer.Status.SUCCESS) {
            return Masters.FAILED;
        }
        Optional<OpeningExplorer.NextMove> main = answer.statistics().moves().stream()
                .filter(move -> games(move) >= StudyMainLine.MIN_GAMES)
                .max(Comparator.comparingLong(PlaythroughController::games));
        Optional<ExplorerLine> played = main.flatMap(move -> ExplorerLine.play(position, List.of(move.uci())));
        if (played.isEmpty()) {
            return Masters.LEFT_THEORY;
        }
        return new Masters(played.get().steps().getFirst(), games(main.get()), true, false);
    }

    /**
     * The other side's move with how the game stands after it: its ending, and its evaluation when
     * {@code known} or after one more search of the position at {@code depth}. The evaluation is null
     * when that search cannot run, so the board keeps the last one it had.
     */
    private ReplyResponse reply(
            ExplorerLine.Step step, ReplySource source, Long games, MoveJudge.Depth depth, EvaluationResponse known) {
        ExplorerPosition position = step.position();
        PlaythroughEnding ending = PlaythroughEnding.NONE;
        EvaluationResponse evaluation = known;
        if (!position.hasLegalMove()) {
            boolean mated = position.inCheck();
            ending = mated ? PlaythroughEnding.CHECKMATE : PlaythroughEnding.STALEMATE;
            // The side to move has lost on the board when mated.
            int whiteExpected = !mated ? MoveJudge.EXPECTED_SCORE_MAX / 2
                    : position.whiteToMove() ? 0 : MoveJudge.EXPECTED_SCORE_MAX;
            evaluation = new EvaluationResponse(whiteExpected, null, null);
        } else if (evaluation == null) {
            PositionAnalysis.Result searched = positionAnalysis.bestLine(position, depth);
            if (searched.status() == PositionAnalysis.Status.READY && searched.whiteExpected() != null) {
                evaluation = new EvaluationResponse(searched.whiteExpected(), searched.centipawns(), searched.mate());
            }
        }
        return new ReplyResponse(step.uci(), step.san(), position.fen(), source, games, ending, evaluation);
    }

    /** The step of a move already checked to be legal from {@code position}. */
    private static ExplorerLine.Step stepOf(ExplorerPosition position, String uci) {
        return ExplorerLine.play(position, List.of(uci)).orElseThrow().steps().getFirst();
    }

    private static long games(OpeningExplorer.NextMove move) {
        return move.results().white() + move.results().draws() + move.results().black();
    }

    /**
     * The opponent's move into {@code before}: none when absent, empty when it is invalid or does
     * not reach {@code before}.
     */
    private static Optional<Optional<MoveJudge.Previous>> previous(PreviousRequest previous, ExplorerPosition before) {
        if (previous == null) {
            return Optional.of(Optional.empty());
        }
        Optional<ExplorerPosition> from = ExplorerPosition.parse(previous.fen());
        Optional<ExplorerLine> line = from.isEmpty() || previous.move() == null
                ? Optional.empty()
                : ExplorerLine.play(from.get(), List.of(previous.move()));
        if (line.isEmpty() || !line.get().end().equals(before)) {
            return Optional.empty();
        }
        return Optional.of(Optional.of(new MoveJudge.Previous(from.get(), line.get().steps().getFirst().uci())));
    }

    private static Optional<MoveJudge.Depth> depth(String value) {
        if (value == null || value.equals("quick")) {
            return Optional.of(MoveJudge.Depth.QUICK);
        }
        return value.equals("deep") ? Optional.of(MoveJudge.Depth.DEEP) : Optional.empty();
    }

    /** Engine output is untrusted: only the legal moves at the start of its line are kept. */
    static List<MoveResponse> legalPrefix(ExplorerPosition start, List<String> moves) {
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

    private static ResponseEntity<?> engineFailure(MoveJudge.Status status) {
        return switch (status) {
            case NO_PROFILE -> error(HttpStatus.CONFLICT, "engine_profile_missing");
            case PROFILE_OUTDATED -> error(HttpStatus.CONFLICT, "engine_profile_outdated");
            case ENGINE_BUSY -> error(HttpStatus.SERVICE_UNAVAILABLE, "engine_busy");
            case ENGINE_UNAVAILABLE -> error(HttpStatus.SERVICE_UNAVAILABLE, "engine_unavailable");
            case READY, FAILED -> error(HttpStatus.SERVICE_UNAVAILABLE, "engine_failed");
        };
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

    private static ResponseEntity<?> ok(Object body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }

    private static ResponseEntity<?> error(HttpStatus status, String code) {
        return ApiError.of(status, code);
    }

    /** {@code move} is the Masters reply with its game count, or null when Stockfish replies. */
    private record Masters(ExplorerLine.Step move, Long games, boolean inTheory, boolean lichessFailed) {

        static final Masters LEFT_THEORY = new Masters(null, null, false, false);
        static final Masters FAILED = new Masters(null, null, true, true);
    }

    /** {@code previous} is the other side's move into {@code fen}, when there was one. */
    public record MoveRequest(String fen, String move, String depth, Boolean theory, PreviousRequest previous) {}

    public record PreviousRequest(String fen, String move) {}

    public record ReplyRequest(String fen, String depth, Boolean theory) {}

    public record MoveResponse(String uci, String san, String fen) {

        static MoveResponse from(ExplorerLine.Step step) {
            return new MoveResponse(step.uci(), step.san(), step.position().fen());
        }
    }

    /**
     * {@code games} is the Masters count, else null. {@code evaluation} is the position after the
     * reply, or null when it could not be searched.
     */
    public record ReplyResponse(
            String uci,
            String san,
            String fen,
            ReplySource source,
            @Nullable Long games,
            PlaythroughEnding ending,
            @Nullable EvaluationResponse evaluation) {}

    /** White's expected score, 0 to 2000, and the score from White's side (both null after the game ended). */
    public record EvaluationResponse(int whiteExpected, @Nullable Integer centipawns, @Nullable Integer mate) {}

    /** A score from White's side: centipawns or mate, the other null. */
    public record ScoreResponse(@Nullable Integer centipawns, @Nullable Integer mate) {

        static @Nullable ScoreResponse from(MoveJudge.Score score) {
            return score == null ? null : new ScoreResponse(score.centipawns(), score.mate());
        }
    }

    /**
     * {@code whiteExpectedBefore} and {@code whiteExpectedAfter} are White's expected score, 0 to
     * 2000, for the evaluation bar. {@code scoreAfter} is null when the move ended the game.
     * {@code bestLine} starts with the better move from the position before the move;
     * {@code answerLine} starts with Stockfish's answer to the move. {@code review} is the Game
     * Review's finding for the move, in the Game Review's shape, for the coach card.
     */
    public record JudgementResponse(
            boolean playedBest,
            MoveLabel label,
            MateEvent mateEvent,
            double lossPercentagePoints,
            int whiteExpectedBefore,
            int whiteExpectedAfter,
            ScoreResponse scoreBefore,
            List<MoveResponse> bestLine,
            @Nullable ScoreResponse scoreAfter,
            List<MoveResponse> answerLine,
            PlaythroughEnding ending,
            GameReviews.JudgedMove review) {

        static JudgementResponse from(
                MoveJudge.Judgement judgement, List<MoveResponse> bestLine, List<MoveResponse> answerLine) {
            return new JudgementResponse(
                    judgement.playedBest(),
                    MoveLabel.from(judgement.label()),
                    MateEvent.from(judgement.mateEvent()),
                    Math.round(judgement.lossPercentagePoints() * 10) / 10.0,
                    judgement.whiteExpectedBefore(),
                    judgement.whiteExpectedAfter(),
                    ScoreResponse.from(judgement.scoreBefore()),
                    bestLine,
                    ScoreResponse.from(judgement.scoreAfter()),
                    answerLine,
                    PlaythroughEnding.from(judgement.ending()),
                    judgement.review());
        }
    }

    /**
     * {@code reply} is null when the move ended the game. {@code theory} says whether the line is
     * still in Masters theory for the next request; {@code lichessFailed} that Lichess could not
     * answer, so Stockfish replied inside theory.
     */
    public record MovePlayedResponse(
            MoveResponse move,
            JudgementResponse judgement,
            @Nullable ReplyResponse reply,
            boolean theory,
            boolean lichessFailed) {}

    public record ReplyPlayedResponse(ReplyResponse reply, boolean theory, boolean lichessFailed) {}

    /** Who played a playthrough reply, written in lower case. */
    public enum ReplySource {
        MASTERS,
        STOCKFISH;

        /** {@code json} as written; an unknown value is refused. */
        static ReplySource of(String json) {
            ReplySource value = valueOf(json.toUpperCase(Locale.ROOT));
            if (!value.json().equals(json)) {
                throw new IllegalArgumentException("Not written as " + json);
            }
            return value;
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    /** Stockfish's label for the owner's move, written in lower case. */
    public enum MoveLabel {
        NONE,
        INACCURACY,
        MISTAKE,
        BLUNDER;

        /** The value for MoveJudge.Label; the compiler requires a case for each of its values. */
        static MoveLabel from(MoveJudge.Label value) {
            return switch (value) {
                case NONE -> NONE;
                case INACCURACY -> INACCURACY;
                case MISTAKE -> MISTAKE;
                case BLUNDER -> BLUNDER;
            };
        }

        /** {@code json} as written; an unknown value is refused. */
        static MoveLabel of(String json) {
            MoveLabel value = valueOf(json.toUpperCase(Locale.ROOT));
            if (!value.json().equals(json)) {
                throw new IllegalArgumentException("Not written as " + json);
            }
            return value;
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    /** A mate the owner's move missed or allowed, written in lower case. */
    public enum MateEvent {
        NONE,
        MISSED_MATE,
        ALLOWED_MATE;

        /** The value for MoveJudge.MateEvent; the compiler requires a case for each of its values. */
        static MateEvent from(MoveJudge.MateEvent value) {
            return switch (value) {
                case NONE -> NONE;
                case MISSED_MATE -> MISSED_MATE;
                case ALLOWED_MATE -> ALLOWED_MATE;
            };
        }

        /** {@code json} as written; an unknown value is refused. */
        static MateEvent of(String json) {
            MateEvent value = valueOf(json.toUpperCase(Locale.ROOT));
            if (!value.json().equals(json)) {
                throw new IllegalArgumentException("Not written as " + json);
            }
            return value;
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    /** How the game stands after a move, written in lower case. */
    public enum PlaythroughEnding {
        NONE,
        CHECKMATE,
        STALEMATE;

        /** The value for MoveJudge.Ending; the compiler requires a case for each of its values. */
        static PlaythroughEnding from(MoveJudge.Ending value) {
            return switch (value) {
                case NONE -> NONE;
                case CHECKMATE -> CHECKMATE;
                case STALEMATE -> STALEMATE;
            };
        }

        /** {@code json} as written; an unknown value is refused. */
        static PlaythroughEnding of(String json) {
            PlaythroughEnding value = valueOf(json.toUpperCase(Locale.ROOT));
            if (!value.json().equals(json)) {
                throw new IllegalArgumentException("Not written as " + json);
            }
            return value;
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }
}
