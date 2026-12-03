package com.chesstweek.composition.web;

import java.util.List;
import java.util.Map;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.training.PuzzleLoop;
import com.chesstweek.training.ThinkingPractice;

import static com.chesstweek.composition.web.ThinkingRequests.lower;
import static com.chesstweek.composition.web.TrainingRequests.created;
import static com.chesstweek.composition.web.TrainingRequests.error;
import static com.chesstweek.composition.web.TrainingRequests.ok;

/**
 * Thinking Practice, Puzzle Loop. Every endpoint is scoped to the authorized account, and every
 * write requires the same local origin. An exercise never carries its source or answer; a
 * decision's checked moves and line come only from its commit, and the source only from the last.
 */
@RestController
@RequestMapping("/api/training/puzzle-loop")
public final class PuzzleLoopController {

    private static final int MAX_DECISION_INDEX = 63;

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final PuzzleLoop loop;

    PuzzleLoopController(LichessSessionAuthorizer sessionAuthorizer, PuzzleLoop loop) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.loop = loop;
    }

    @GetMapping
    public ResponseEntity<?> overview(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession) {
        return TrainingRequests.read(
                sessionAuthorizer, sealedSession, account -> ok(overview(loop.overview(account))));
    }

    @GetMapping("/current")
    public ResponseEntity<?> current(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession) {
        return TrainingRequests.read(sessionAuthorizer, sealedSession, account -> loop.current(account)
                .<ResponseEntity<?>>map(exercise -> ok(exercise(exercise)))
                .orElseGet(() -> ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build()));
    }

    @PostMapping("/exercises")
    public ResponseEntity<?> next(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @RequestBody(required = false) NextRequest body) {
        boolean valid = body != null && body.minRating() != null && body.maxRating() != null
                && PuzzleLoop.RatingRange.valid(body.minRating(), body.maxRating());
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid, account -> started(
                loop.next(account, new PuzzleLoop.RatingRange(body.minRating(), body.maxRating()))));
    }

    @PostMapping("/exercises/{exerciseId}/try-again")
    public ResponseEntity<?> tryAgain(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @PathVariable("exerciseId") long exerciseId) {
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, exerciseId > 0,
                account -> started(loop.tryAgain(account, exerciseId)));
    }

    @PostMapping("/exercises/{exerciseId}/decisions/{decisionIndex}")
    public ResponseEntity<?> commit(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @PathVariable("exerciseId") long exerciseId,
            @PathVariable("decisionIndex") int decisionIndex,
            @RequestBody(required = false) CommitRequest body) {
        ThinkingPractice.HelpLevel helpLevel = body == null
                ? null : ThinkingRequests.parse(ThinkingPractice.HelpLevel.class, body.helpLevel());
        ThinkingPractice.Response response = body == null
                ? null : ThinkingRequests.response(body.answers(), body.move(), body.moveNotSure());
        boolean valid = exerciseId > 0 && decisionIndex >= 0 && decisionIndex <= MAX_DECISION_INDEX
                && helpLevel != null && response != null;
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid, account -> {
            PuzzleLoop.CommitResult result =
                    loop.commit(account, exerciseId, decisionIndex, helpLevel, response);
            return switch (result.outcome()) {
                case COMMITTED -> ok(feedback(result.feedback()));
                case NOT_FOUND -> error(HttpStatus.NOT_FOUND, TrainingErrorCodes.ATTEMPT_NOT_FOUND);
                case FINISHED -> error(HttpStatus.CONFLICT, TrainingErrorCodes.ATTEMPT_FINISHED);
                case ILLEGAL_MOVE -> error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.ILLEGAL_MOVE);
                case INVALID -> error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
            };
        });
    }

    @PostMapping("/exercises/{exerciseId}/decisions/{decisionIndex}/self-assessment")
    public ResponseEntity<?> assess(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @PathVariable("exerciseId") long exerciseId,
            @PathVariable("decisionIndex") int decisionIndex,
            @RequestBody(required = false) AssessmentRequest body) {
        Map<ThinkingPractice.Step, ThinkingPractice.SelfAssessment> assessments =
                body == null ? null : ThinkingRequests.assessments(body.assessments());
        boolean valid = exerciseId > 0 && decisionIndex >= 0 && decisionIndex <= MAX_DECISION_INDEX
                && assessments != null;
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid, account ->
                switch (loop.assess(account, exerciseId, decisionIndex, assessments)) {
                    case SAVED -> ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
                    case NOT_FOUND -> error(HttpStatus.NOT_FOUND, TrainingErrorCodes.ATTEMPT_NOT_FOUND);
                    case NOT_COMMITTED -> error(HttpStatus.CONFLICT, TrainingErrorCodes.PRACTICE_NOT_COMMITTED);
                    case INVALID -> error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
                });
    }

    private static ResponseEntity<?> started(PuzzleLoop.NextResult result) {
        return switch (result.outcome()) {
            case STARTED -> created(exercise(result.exercise()));
            case NO_POSITION -> error(HttpStatus.NOT_FOUND, TrainingErrorCodes.LOOP_NO_POSITION);
            case NOT_FOUND -> error(HttpStatus.NOT_FOUND, TrainingErrorCodes.ATTEMPT_NOT_FOUND);
        };
    }

    private static OverviewResponse overview(PuzzleLoop.Overview overview) {
        PuzzleLoop.Counts counts = overview.counts();
        return new OverviewResponse(
                overview.ownPuzzlePositions(),
                overview.ordinaryPositions(),
                overview.libraryAvailable(),
                new RangeResponse(PuzzleLoop.DEFAULT_MIN_RATING, PuzzleLoop.DEFAULT_MAX_RATING),
                new RatingLimitsResponse(
                        PuzzleLoop.LOWEST_RATING, PuzzleLoop.HIGHEST_RATING, PuzzleLoop.MIN_RATING_SPAN),
                new CountsResponse(
                        counts.finishedExercises(),
                        counts.committedDecisions(),
                        counts.independentCheckedAnswers(),
                        counts.notSure()),
                overview.openExerciseId());
    }

    private static ExerciseResponse exercise(PuzzleLoop.Exercise exercise) {
        return new ExerciseResponse(
                exercise.exerciseId(),
                exercise.decisionIndex(),
                exercise.previousFen(),
                exercise.lastMove(),
                exercise.lastMoveSan(),
                exercise.fen(),
                lower(exercise.orientation()),
                lower(exercise.kind()),
                exercise.tryAgain(),
                new RangeResponse(exercise.range().min(), exercise.range().max()));
    }

    private static FeedbackResponse feedback(PuzzleLoop.Feedback feedback) {
        PuzzleLoop.SourceReveal source = feedback.source();
        return new FeedbackResponse(
                feedback.exerciseId(),
                feedback.decisionIndex(),
                feedback.move(),
                feedback.moveSan(),
                lower(feedback.moveResult()),
                lower(feedback.kind()),
                feedback.acceptedMoves(),
                feedback.acceptedMovesSan(),
                feedback.referenceLine(),
                feedback.referenceLineSan(),
                feedback.next() == null ? null : exercise(feedback.next()),
                source == null ? null : new SourceResponse(
                        lower(source.source()),
                        source.gameSource(),
                        source.gameId(),
                        source.ply(),
                        source.label(),
                        source.phase(),
                        source.openingName(),
                        source.puzzleId(),
                        source.rating(),
                        source.themes(),
                        source.gameUrl()));
    }

    public record OverviewResponse(
            int ownPuzzlePositions,
            int ordinaryPositions,
            boolean libraryAvailable,
            RangeResponse defaultRange,
            RatingLimitsResponse ratingLimits,
            CountsResponse counts,
            Long openExerciseId) {}

    public record RangeResponse(int min, int max) {}

    public record RatingLimitsResponse(int lowest, int highest, int minSpan) {}

    public record CountsResponse(
            int finishedExercises, int committedDecisions, int independentCheckedAnswers, int notSure) {}

    public record ExerciseResponse(
            long exerciseId,
            int decisionIndex,
            String previousFen,
            String lastMove,
            String lastMoveSan,
            String fen,
            String orientation,
            String kind,
            boolean tryAgain,
            RangeResponse range) {}

    public record FeedbackResponse(
            long exerciseId,
            int decisionIndex,
            String move,
            String moveSan,
            String moveResult,
            String kind,
            List<String> acceptedMoves,
            List<String> acceptedMovesSan,
            List<String> referenceLine,
            List<String> referenceLineSan,
            ExerciseResponse next,
            SourceResponse source) {}

    public record SourceResponse(
            String kind,
            String gameSource,
            String gameId,
            Integer ply,
            String label,
            String phase,
            String openingName,
            String puzzleId,
            Integer rating,
            List<String> themes,
            String gameUrl) {}

    public record NextRequest(Integer minRating, Integer maxRating) {}

    public record CommitRequest(
            String helpLevel, Map<String, ThinkingRequests.AnswerRequest> answers, String move, Boolean moveNotSure) {}

    public record AssessmentRequest(Map<String, String> assessments) {}
}
