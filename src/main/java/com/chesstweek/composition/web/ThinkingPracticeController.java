package com.chesstweek.composition.web;

import java.util.EnumMap;
import java.util.LinkedHashMap;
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
import com.chesstweek.training.ThinkingPractice;

/**
 * Thinking Practice, Guided Reasoning. The catalog is authored content readable when logged out;
 * it never includes the reference of a prediction or full-routine position. Everything else is
 * scoped to the authorized account, and every write requires the same local origin.
 */
@RestController
@RequestMapping("/api/training/thinking-practice")
public final class ThinkingPracticeController {

    private static final Pattern KEY = Pattern.compile("[a-z0-9]+(?:-[a-z0-9]+)*");
    private static final Pattern UCI = Pattern.compile("[a-h][1-8][a-h][1-8][qrbn]?");

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final ThinkingPractice practice;

    ThinkingPracticeController(
            LichessSessionAuthorizer sessionAuthorizer, ThinkingPractice practice) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.practice = practice;
    }

    @GetMapping
    public ResponseEntity<CatalogResponse> catalog() {
        return ok(catalog(practice.catalog()));
    }

    @GetMapping("/progress")
    public ResponseEntity<?> progress(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession) {
        return read(sealedSession, account -> ok(progress(practice.progress(account))));
    }

    @PostMapping("/positions/{positionKey}/views")
    public ResponseEntity<?> viewExample(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @PathVariable("positionKey") String positionKey) {
        return authorized(request, sealedSession, validKey(positionKey), account ->
                switch (practice.viewExample(account, positionKey)) {
                    case RECORDED -> ResponseEntity.noContent()
                            .cacheControl(CacheControl.noStore()).build();
                    case NOT_FOUND -> positionNotFound();
                    case NOT_AN_EXAMPLE -> wrongStage();
                });
    }

    @PostMapping("/positions/{positionKey}/attempts")
    public ResponseEntity<?> start(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @PathVariable("positionKey") String positionKey,
            @RequestBody(required = false) StartRequest body) {
        ThinkingPractice.HelpLevel helpLevel =
                body == null ? null : parse(ThinkingPractice.HelpLevel.class, body.helpLevel());
        return authorized(request, sealedSession, validKey(positionKey) && helpLevel != null,
                account -> {
                    ThinkingPractice.StartResult result =
                            practice.start(account, positionKey, helpLevel);
                    return switch (result.outcome()) {
                        case STARTED -> ResponseEntity.status(HttpStatus.CREATED)
                                .cacheControl(CacheControl.noStore())
                                .body(new StartResponse(result.attemptId()));
                        case NOT_FOUND -> positionNotFound();
                        case WORKED_EXAMPLE -> wrongStage();
                    };
                });
    }

    @PostMapping("/attempts/{attemptId}/response")
    public ResponseEntity<?> commit(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @PathVariable("attemptId") long attemptId,
            @RequestBody(required = false) CommitRequest body) {
        ThinkingPractice.Response response = response(body);
        return authorized(request, sealedSession, attemptId > 0 && response != null, account -> {
            ThinkingPractice.CommitResult result = practice.commit(account, attemptId, response);
            return switch (result.outcome()) {
                case COMMITTED -> ok(committed(result.committed()));
                case NOT_FOUND -> error(HttpStatus.NOT_FOUND, TrainingErrorCodes.ATTEMPT_NOT_FOUND);
                case FINISHED -> error(HttpStatus.CONFLICT, TrainingErrorCodes.ATTEMPT_FINISHED);
                case ILLEGAL_MOVE -> error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.ILLEGAL_MOVE);
                case INVALID -> error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
            };
        });
    }

    @GetMapping("/positions/{positionKey}/reference")
    public ResponseEntity<?> reference(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @PathVariable("positionKey") String positionKey) {
        if (!validKey(positionKey)) {
            return error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
        }
        return read(sealedSession, account -> {
            ThinkingPractice.ReferenceResult result = practice.reference(account, positionKey);
            return switch (result.outcome()) {
                case SHOWN -> ok(reference(result.reference()));
                case WITHHELD -> error(
                        HttpStatus.CONFLICT, TrainingErrorCodes.PRACTICE_REFERENCE_WITHHELD);
                case NOT_FOUND -> positionNotFound();
            };
        });
    }

    @PostMapping("/attempts/{attemptId}/self-assessment")
    public ResponseEntity<?> assess(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @PathVariable("attemptId") long attemptId,
            @RequestBody(required = false) AssessmentRequest body) {
        Map<ThinkingPractice.Step, ThinkingPractice.SelfAssessment> assessments = assessments(body);
        return authorized(request, sealedSession, attemptId > 0 && assessments != null,
                account -> switch (practice.assess(account, attemptId, assessments)) {
                    case SAVED -> ResponseEntity.noContent()
                            .cacheControl(CacheControl.noStore()).build();
                    case NOT_FOUND -> error(
                            HttpStatus.NOT_FOUND, TrainingErrorCodes.ATTEMPT_NOT_FOUND);
                    case NOT_COMMITTED -> error(
                            HttpStatus.CONFLICT, TrainingErrorCodes.PRACTICE_NOT_COMMITTED);
                    case INVALID -> error(
                            HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
                });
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

    private static Map<ThinkingPractice.Step, ThinkingPractice.SelfAssessment> assessments(
            AssessmentRequest body) {
        if (body == null || body.assessments() == null || body.assessments().isEmpty()
                || body.assessments().size() > ThinkingPractice.Step.values().length) {
            return null;
        }
        Map<ThinkingPractice.Step, ThinkingPractice.SelfAssessment> assessments =
                new EnumMap<>(ThinkingPractice.Step.class);
        for (Map.Entry<String, String> entry : body.assessments().entrySet()) {
            ThinkingPractice.Step step = parse(ThinkingPractice.Step.class, entry.getKey());
            ThinkingPractice.SelfAssessment assessment =
                    parse(ThinkingPractice.SelfAssessment.class, entry.getValue());
            if (step == null || assessment == null) {
                return null;
            }
            assessments.put(step, assessment);
        }
        return assessments;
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

    private ResponseEntity<?> read(
            String sealedSession, Function<String, ResponseEntity<?>> action) {
        LichessSessionAuthorization authorization = sessionAuthorizer.authorize(sealedSession);
        ResponseEntity<PracticeError> denied = deny(authorization);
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
        ResponseEntity<PracticeError> denied = deny(authorization);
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

    private static ResponseEntity<PracticeError> deny(LichessSessionAuthorization authorization) {
        return switch (authorization.type()) {
            case CONNECTED -> null;
            case DISCONNECTED -> {
                var response = ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                        .cacheControl(CacheControl.noStore());
                if (authorization.clearCookie()) {
                    response.header(
                            HttpHeaders.SET_COOKIE, LichessSessionCookies.cleared().toString());
                }
                yield response.body(new PracticeError(TrainingErrorCodes.NOT_CONNECTED));
            }
            case RATE_LIMITED, UPSTREAM_UNAVAILABLE -> error(
                    HttpStatus.SERVICE_UNAVAILABLE, TrainingErrorCodes.SESSION_UNAVAILABLE);
        };
    }

    private static ResponseEntity<PracticeError> positionNotFound() {
        return error(HttpStatus.NOT_FOUND, TrainingErrorCodes.PRACTICE_POSITION_NOT_FOUND);
    }

    /** A worked example has no attempt, and only a worked example has a view. */
    private static ResponseEntity<PracticeError> wrongStage() {
        return error(HttpStatus.CONFLICT, TrainingErrorCodes.PRACTICE_WRONG_STAGE);
    }

    private static CatalogResponse catalog(ThinkingPractice.Catalog catalog) {
        return new CatalogResponse(
                catalog.key(),
                catalog.version(),
                catalog.title(),
                catalog.attribution(),
                catalog.routine().stream()
                        .map(step -> new RoutineStepResponse(
                                lower(step.step()), step.title(), step.cue(), step.questions()))
                        .toList(),
                catalog.themes().stream()
                        .map(theme -> new ThemeResponse(
                                theme.key(), theme.title(), theme.description()))
                        .toList(),
                catalog.positions().stream()
                        .map(position -> new PositionResponse(
                                position.key(),
                                position.themeKey(),
                                lower(position.stage()),
                                new SourceResponse(
                                        position.source().kind(),
                                        position.source().gameId(),
                                        position.source().puzzleId(),
                                        position.source().ply()),
                                position.previousFen(),
                                position.lastMove(),
                                position.lastMoveSan(),
                                position.fen(),
                                lower(position.orientation()),
                                steps(position.givenSteps()),
                                position.workedReference() == null
                                        ? null
                                        : reference(position.workedReference())))
                        .toList());
    }

    private static ProgressResponse progress(ThinkingPractice.Progress progress) {
        Map<String, PositionProgressResponse> positions = new LinkedHashMap<>();
        progress.positions().forEach((key, value) -> positions.put(key, new PositionProgressResponse(
                value.exampleViews(),
                value.committed(),
                value.independentCheckedAnswers(),
                value.lastMoveResult() == null ? null : lower(value.lastMoveResult()),
                value.lastKind() == null ? null : lower(value.lastKind()))));
        return new ProgressResponse(progress.contentVersion(), positions);
    }

    private static CommitResponse committed(ThinkingPractice.Committed committed) {
        return new CommitResponse(
                committed.attemptId(),
                committed.positionKey(),
                committed.move(),
                committed.moveSan(),
                lower(committed.moveResult()),
                lower(committed.kind()),
                committed.referenceSeenBefore(),
                reference(committed.reference()));
    }

    private static ReferenceResponse reference(ThinkingPractice.Reference reference) {
        return new ReferenceResponse(
                reference.acceptedMoves(),
                reference.acceptedMovesSan(),
                reference.referenceLine(),
                reference.referenceLineSan(),
                steps(reference.steps()),
                reference.summary());
    }

    /** Steps in routine order, keyed by their lowercase name. */
    private static Map<String, String> steps(Map<ThinkingPractice.Step, String> steps) {
        Map<String, String> ordered = new LinkedHashMap<>();
        for (ThinkingPractice.Step step : ThinkingPractice.Step.values()) {
            if (steps.containsKey(step)) {
                ordered.put(lower(step), steps.get(step));
            }
        }
        return ordered;
    }

    private static boolean validKey(String key) {
        return key != null && key.length() <= 64 && KEY.matcher(key).matches();
    }

    private static String lower(Enum<?> value) {
        return value.name().toLowerCase(Locale.ROOT);
    }

    private static <T> ResponseEntity<T> ok(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }

    private static ResponseEntity<PracticeError> error(HttpStatus status, String code) {
        return ResponseEntity.status(status)
                .cacheControl(CacheControl.noStore())
                .body(new PracticeError(code));
    }

    public record CatalogResponse(
            String key,
            int version,
            String title,
            String attribution,
            List<RoutineStepResponse> routine,
            List<ThemeResponse> themes,
            List<PositionResponse> positions) {}

    public record RoutineStepResponse(
            String key, String title, String cue, List<String> questions) {}

    public record ThemeResponse(String key, String title, String description) {}

    public record PositionResponse(
            String key,
            String theme,
            String stage,
            SourceResponse source,
            String previousFen,
            String lastMove,
            String lastMoveSan,
            String fen,
            String orientation,
            Map<String, String> givenSteps,
            ReferenceResponse workedReference) {}

    public record SourceResponse(String kind, String gameId, String puzzleId, int ply) {}

    public record ReferenceResponse(
            List<String> acceptedMoves,
            List<String> acceptedMovesSan,
            List<String> referenceLine,
            List<String> referenceLineSan,
            Map<String, String> steps,
            String summary) {}

    public record ProgressResponse(
            int contentVersion, Map<String, PositionProgressResponse> positions) {}

    public record PositionProgressResponse(
            int exampleViews,
            int committed,
            int independentCheckedAnswers,
            String lastMoveResult,
            String lastKind) {}

    public record StartRequest(String helpLevel) {}

    public record StartResponse(long attemptId) {}

    public record AnswerRequest(String text, Boolean notSure) {}

    public record CommitRequest(
            Map<String, AnswerRequest> answers, String move, Boolean moveNotSure) {}

    public record CommitResponse(
            long attemptId,
            String positionKey,
            String move,
            String moveSan,
            String moveResult,
            String kind,
            boolean referenceSeenBefore,
            ReferenceResponse reference) {}

    public record AssessmentRequest(Map<String, String> assessments) {}

    public record PracticeError(String error) {}
}
