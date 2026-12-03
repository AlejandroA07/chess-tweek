package com.chesstweek.composition.web;

import java.util.EnumMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.Function;
import java.util.function.Supplier;
import java.util.regex.Pattern;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.dao.DataAccessException;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.identity.LichessSessionAuthorization;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.training.PuzzleLoop;
import com.chesstweek.training.ThinkingPractice;

/**
 * Thinking Practice, Puzzle Loop. Every endpoint is scoped to the authorized account, and every
 * write requires the same local origin. An exercise never carries its source or answer; a
 * decision's checked moves and line come only from its commit, and the source only from the last.
 */
@RestController
@RequestMapping("/api/training/puzzle-loop")
public final class PuzzleLoopController {

    private static final Pattern UCI = Pattern.compile("[a-h][1-8][a-h][1-8][qrbn]?");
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
        return read(sealedSession, account -> ok(overview(loop.overview(account))));
    }

    @GetMapping("/current")
    public ResponseEntity<?> current(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession) {
        return read(sealedSession, account -> loop.current(account)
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
        return authorized(request, sealedSession, valid, account -> started(
                loop.next(account, new PuzzleLoop.RatingRange(body.minRating(), body.maxRating()))));
    }

    @PostMapping("/exercises/{exerciseId}/try-again")
    public ResponseEntity<?> tryAgain(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @PathVariable("exerciseId") long exerciseId) {
        return authorized(request, sealedSession, exerciseId > 0,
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
        ThinkingPractice.HelpLevel helpLevel =
                body == null ? null : parse(ThinkingPractice.HelpLevel.class, body.helpLevel());
        ThinkingPractice.Response response = response(body);
        boolean valid = exerciseId > 0 && decisionIndex >= 0 && decisionIndex <= MAX_DECISION_INDEX
                && helpLevel != null && response != null;
        return authorized(request, sealedSession, valid, account -> {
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

    private static ResponseEntity<?> started(PuzzleLoop.NextResult result) {
        return switch (result.outcome()) {
            case STARTED -> ResponseEntity.status(HttpStatus.CREATED)
                    .cacheControl(CacheControl.noStore())
                    .body(exercise(result.exercise()));
            case NO_POSITION -> error(HttpStatus.NOT_FOUND, TrainingErrorCodes.LOOP_NO_POSITION);
            case NOT_FOUND -> error(HttpStatus.NOT_FOUND, TrainingErrorCodes.ATTEMPT_NOT_FOUND);
        };
    }

    /** The request as a domain response; null when its shape is invalid. */
    private static ThinkingPractice.Response response(CommitRequest body) {
        if (body == null || body.answers() == null || body.answers().isEmpty()
                || body.answers().size() > ThinkingPractice.Step.values().length) {
            return null;
        }
        Map<ThinkingPractice.Step, ThinkingPractice.Answer> answers =
                new EnumMap<>(ThinkingPractice.Step.class);
        for (Map.Entry<String, AnswerRequest> entry : body.answers().entrySet()) {
            ThinkingPractice.Step step = parse(ThinkingPractice.Step.class, entry.getKey());
            AnswerRequest answer = entry.getValue();
            if (step == null || answer == null || (answer.text() != null
                    && answer.text().length() > ThinkingPractice.MAX_ANSWER_LENGTH * 2)) {
                return null;
            }
            answers.put(step, new ThinkingPractice.Answer(
                    answer.text(), Boolean.TRUE.equals(answer.notSure())));
        }
        boolean moveNotSure = Boolean.TRUE.equals(body.moveNotSure());
        if (moveNotSure ? body.move() != null
                : body.move() == null || !UCI.matcher(body.move()).matches()) {
            return null;
        }
        return new ThinkingPractice.Response(answers, body.move(), moveNotSure);
    }

    /** A lowercase API value as its enum constant; null for anything else. */
    private static <E extends Enum<E>> E parse(Class<E> type, String value) {
        if (value == null || value.length() > 32 || !value.equals(value.toLowerCase(Locale.ROOT))) {
            return null;
        }
        for (E constant : type.getEnumConstants()) {
            if (lower(constant).equals(value)) {
                return constant;
            }
        }
        return null;
    }

    private ResponseEntity<?> read(String sealedSession, Function<String, ResponseEntity<?>> action) {
        LichessSessionAuthorization authorization = sessionAuthorizer.authorize(sealedSession);
        ResponseEntity<LoopError> denied = deny(authorization);
        if (denied != null) {
            return denied;
        }
        return unavailableOnFailure(() -> action.apply(authorization.accountId()));
    }

    /** Same-origin check, then input validation, then authorization, then the action. */
    private ResponseEntity<?> authorized(
            HttpServletRequest request,
            String sealedSession,
            boolean valid,
            Function<String, ResponseEntity<?>> action) {
        if (!LoopbackRequestPolicy.isSameOrigin(request)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }
        if (!valid) {
            return error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
        }
        LichessSessionAuthorization authorization = sessionAuthorizer.authorize(sealedSession);
        ResponseEntity<LoopError> denied = deny(authorization);
        if (denied != null) {
            return denied;
        }
        return unavailableOnFailure(() -> action.apply(authorization.accountId()));
    }

    private static ResponseEntity<?> unavailableOnFailure(Supplier<ResponseEntity<?>> action) {
        try {
            return action.get();
        } catch (DataAccessException | IllegalArgumentException | IllegalStateException exception) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, TrainingErrorCodes.TRAINING_UNAVAILABLE);
        }
    }

    private static ResponseEntity<LoopError> deny(LichessSessionAuthorization authorization) {
        return switch (authorization.type()) {
            case CONNECTED -> null;
            case DISCONNECTED -> {
                var response = ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                        .cacheControl(CacheControl.noStore());
                if (authorization.clearCookie()) {
                    response.header(
                            HttpHeaders.SET_COOKIE, LichessSessionCookies.cleared().toString());
                }
                yield response.body(new LoopError(TrainingErrorCodes.NOT_CONNECTED));
            }
            case RATE_LIMITED, UPSTREAM_UNAVAILABLE -> error(
                    HttpStatus.SERVICE_UNAVAILABLE, TrainingErrorCodes.SESSION_UNAVAILABLE);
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

    private static String lower(Enum<?> value) {
        return value.name().toLowerCase(Locale.ROOT);
    }

    private static <T> ResponseEntity<T> ok(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }

    private static ResponseEntity<LoopError> error(HttpStatus status, String code) {
        return ResponseEntity.status(status)
                .cacheControl(CacheControl.noStore())
                .body(new LoopError(code));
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

    public record AnswerRequest(String text, Boolean notSure) {}

    public record CommitRequest(
            String helpLevel, Map<String, AnswerRequest> answers, String move, Boolean moveNotSure) {}

    public record LoopError(String error) {}
}
