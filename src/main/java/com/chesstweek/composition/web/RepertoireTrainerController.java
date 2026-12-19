package com.chesstweek.composition.web;

import java.util.List;
import java.util.Locale;
import java.util.function.Function;
import java.util.function.Supplier;
import java.util.regex.Pattern;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.composition.repertoire.TrainerEngine;
import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.training.RepertoireTrainer;
import com.chesstweek.training.RepertoireTrainer.TrainerException;
import com.chesstweek.web.TrainingErrorCodes;
import com.chesstweek.web.TrainingRequests;

/**
 * The repertoire trainer (Stage 12): start a session on a repertoire, answer the owner's moves,
 * take a waiting session on, accept Stockfish's preferred move, stop, and read the summary.
 * Writes are same-origin only and validate their input before the session check; every session is
 * scoped to the account. When Lichess is connected, its token is used on the server for the
 * explorer's most played replies and never reaches the page; without it, the stored lines are
 * trained (owner decision 21). A session that waits for Stockfish or Lichess is a normal answer with a
 * {@code problem}, not an error, so the page can say why and try again.
 */
@RestController
public final class RepertoireTrainerController {

    /** Runs with the Lichess token when Lichess is connected, else with none (owner decision 21). */
    private static RepertoireTrainer.Drill withToken(
            LichessSessionAuthorization authorization, Function<String, RepertoireTrainer.Drill> run) {
        return authorization.type() == LichessSessionAuthorization.Type.CONNECTED
                ? authorization.useAccessToken(run)
                : run.apply(null);
    }

    private static final Pattern ID = Pattern.compile("[1-9][0-9]{0,17}");
    private static final Pattern UCI = Pattern.compile("[a-h][1-8][a-h][1-8][qrbn]?");

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final RepertoireTrainer trainer;
    private final TrainerEngine engine;

    RepertoireTrainerController(LichessSessionAuthorizer sessionAuthorizer, RepertoireTrainer trainer, TrainerEngine engine) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.trainer = trainer;
        this.engine = engine;
    }

    @PostMapping("/api/repertoires/{id}/training")
    public ResponseEntity<?> start(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("id") String id) {
        return TrainingRequests.writeLichessIfConnected(request, sessionAuthorizer, sealedSession, ID.matcher(id).matches(),
                authorization -> refused(() -> TrainingRequests.created(DrillBody.from(withToken(authorization, token ->
                        trainer.start(authorization.accountId(), Long.parseLong(id), token, engine))))));
    }

    @GetMapping("/api/repertoire-training/{sessionId}")
    public ResponseEntity<?> current(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("sessionId") String sessionId) {
        if (!ID.matcher(sessionId).matches()) {
            return invalid();
        }
        return TrainingRequests.read(sessionAuthorizer, sealedSession, accountId ->
                trainer.current(accountId, Long.parseLong(sessionId))
                        .<ResponseEntity<?>>map(drill -> TrainingRequests.ok(DrillBody.from(drill)))
                        .orElseGet(RepertoireTrainerController::notFound));
    }

    @PostMapping("/api/repertoire-training/{sessionId}/proceed")
    public ResponseEntity<?> proceed(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("sessionId") String sessionId) {
        return TrainingRequests.writeLichessIfConnected(request, sessionAuthorizer, sealedSession, ID.matcher(sessionId).matches(),
                authorization -> refused(() -> TrainingRequests.ok(DrillBody.from(withToken(authorization, token ->
                        trainer.proceed(authorization.accountId(), Long.parseLong(sessionId), token, engine))))));
    }

    @PostMapping("/api/repertoire-training/{sessionId}/answer")
    public ResponseEntity<?> answer(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("sessionId") String sessionId,
            @RequestBody(required = false) MoveRequest body) {
        boolean valid = ID.matcher(sessionId).matches() && body != null && body.uci() != null && UCI.matcher(body.uci()).matches();
        return TrainingRequests.writeLichessIfConnected(request, sessionAuthorizer, sealedSession, valid,
                authorization -> refused(() -> TrainingRequests.ok(DrillBody.from(withToken(authorization, token ->
                        trainer.answer(authorization.accountId(), Long.parseLong(sessionId), body.uci(), token, engine))))));
    }

    @PostMapping("/api/repertoire-training/{sessionId}/better-move")
    public ResponseEntity<?> acceptBetterMove(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("sessionId") String sessionId,
            @RequestBody(required = false) MoveRequest body) {
        boolean valid = ID.matcher(sessionId).matches() && body != null && body.uci() != null && UCI.matcher(body.uci()).matches();
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid, accountId -> refused(() ->
                TrainingRequests.ok(DrillBody.from(trainer.acceptBetterMove(accountId, Long.parseLong(sessionId), body.uci())))));
    }

    @PostMapping("/api/repertoire-training/{sessionId}/stop")
    public ResponseEntity<?> stop(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("sessionId") String sessionId) {
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, ID.matcher(sessionId).matches(),
                accountId -> refused(() ->
                        TrainingRequests.ok(DrillBody.from(trainer.stop(accountId, Long.parseLong(sessionId))))));
    }

    @GetMapping("/api/repertoire-training/{sessionId}/summary")
    public ResponseEntity<?> summary(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("sessionId") String sessionId) {
        if (!ID.matcher(sessionId).matches()) {
            return invalid();
        }
        return TrainingRequests.read(sessionAuthorizer, sealedSession, accountId ->
                trainer.summary(accountId, Long.parseLong(sessionId))
                        .<ResponseEntity<?>>map(summary -> TrainingRequests.ok(SummaryBody.from(summary)))
                        .orElseGet(RepertoireTrainerController::notFound));
    }

    private static ResponseEntity<?> refused(Supplier<ResponseEntity<?>> action) {
        try {
            return action.get();
        } catch (TrainerException exception) {
            return switch (exception.reason()) {
                case NOT_FOUND -> notFound();
                case FINISHED -> TrainingRequests.error(HttpStatus.CONFLICT, TrainingErrorCodes.REPERTOIRE_SESSION_FINISHED);
                case WRONG_STAGE -> TrainingRequests.error(HttpStatus.CONFLICT, TrainingErrorCodes.REPERTOIRE_SESSION_STALE);
                case ILLEGAL_MOVE -> TrainingRequests.error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.ILLEGAL_MOVE);
                case NO_BETTER_MOVE -> TrainingRequests.error(HttpStatus.CONFLICT, TrainingErrorCodes.NO_BETTER_MOVE);
            };
        }
    }

    private static ResponseEntity<?> notFound() {
        return TrainingRequests.error(HttpStatus.NOT_FOUND, TrainingErrorCodes.REPERTOIRE_SESSION_NOT_FOUND);
    }

    private static ResponseEntity<?> invalid() {
        return TrainingRequests.error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
    }

    private static String code(Enum<?> value) {
        return value == null ? null : value.name().toLowerCase(Locale.ROOT);
    }

    public record MoveRequest(String uci) {}

    public record MoveBody(String uci, String san) {

        static MoveBody from(RepertoireTrainer.PlayedMove move) {
            return move == null ? null : new MoveBody(move.uci(), move.san());
        }
    }

    public record ScoreBody(Integer centipawns, Integer mate) {

        static ScoreBody from(RepertoireTrainer.Score score) {
            return score == null ? null : new ScoreBody(score.centipawns(), score.mate());
        }
    }

    public record FeedbackBody(
            boolean right,
            MoveBody played,
            MoveBody expected,
            ScoreBody playedScore,
            ScoreBody expectedScore,
            String note,
            MoveBody betterMove,
            ScoreBody betterScore,
            MoveBody reply) {

        static FeedbackBody from(RepertoireTrainer.Feedback feedback) {
            return feedback == null ? null : new FeedbackBody(
                    feedback.right(),
                    MoveBody.from(feedback.played()),
                    MoveBody.from(feedback.expected()),
                    ScoreBody.from(feedback.playedScore()),
                    ScoreBody.from(feedback.expectedScore()),
                    feedback.note(),
                    MoveBody.from(feedback.betterMove()),
                    ScoreBody.from(feedback.betterScore()),
                    MoveBody.from(feedback.reply()));
        }
    }

    public record DrillBody(
            long sessionId,
            long repertoireId,
            String repertoireName,
            String color,
            String stage,
            String startFen,
            List<String> line,
            String fen,
            boolean newLine,
            int answered,
            int limit,
            FeedbackBody feedback,
            String problem,
            Long retryAfterSeconds,
            String note) {

        static DrillBody from(RepertoireTrainer.Drill drill) {
            return new DrillBody(
                    drill.sessionId(),
                    drill.repertoireId(),
                    drill.repertoireName(),
                    drill.color().value(),
                    code(drill.stage()),
                    drill.startFen(),
                    drill.line(),
                    drill.fen(),
                    drill.newLine(),
                    drill.answered(),
                    drill.limit(),
                    FeedbackBody.from(drill.feedback()),
                    code(drill.problem()),
                    drill.retryAfterSeconds(),
                    drill.note());
        }
    }

    public record WeakBody(String fen, List<String> line, int wrong, int right) {}

    public record SummaryBody(
            long sessionId,
            long repertoireId,
            boolean finished,
            int answered,
            int rightFirst,
            int newPositions,
            int learned,
            int known,
            List<WeakBody> weakest) {

        static SummaryBody from(RepertoireTrainer.Summary summary) {
            return new SummaryBody(
                    summary.sessionId(),
                    summary.repertoireId(),
                    summary.finished(),
                    summary.answered(),
                    summary.rightFirst(),
                    summary.newPositions(),
                    summary.learned(),
                    summary.known(),
                    summary.weakest().stream()
                            .map(weak -> new WeakBody(weak.fen(), weak.line(), weak.wrong(), weak.right()))
                            .toList());
        }
    }
}
