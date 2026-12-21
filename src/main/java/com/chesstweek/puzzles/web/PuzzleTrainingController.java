package com.chesstweek.puzzles.web;

import java.util.List;
import java.util.Optional;
import java.util.function.Function;
import java.util.regex.Pattern;

import com.fasterxml.jackson.annotation.JsonValue;
import jakarta.servlet.http.HttpServletRequest;
import org.jspecify.annotations.Nullable;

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
import com.chesstweek.puzzles.api.PuzzleLibrary;
import com.chesstweek.puzzles.api.PuzzleTraining;
import com.chesstweek.puzzles.web.PuzzleAttemptResponses.HintResponse;
import com.chesstweek.puzzles.web.PuzzleAttemptResponses.ListCountResponse;
import com.chesstweek.puzzles.web.PuzzleAttemptResponses.MoveOutcome;
import com.chesstweek.puzzles.web.PuzzleAttemptResponses.MoveRequest;
import com.chesstweek.puzzles.web.PuzzleAttemptResponses.MoveResponse;
import com.chesstweek.puzzles.web.PuzzleAttemptResponses.RepetitionResponse;
import com.chesstweek.puzzles.web.PuzzleAttemptResponses.RevealResponse;
import com.chesstweek.puzzles.web.PuzzleAttemptResponses.SessionAttemptResponse;
import com.chesstweek.puzzles.web.PuzzleAttemptResponses.SessionResponse;
import com.chesstweek.puzzles.web.PuzzleAttemptResponses.TrainingList;
import com.chesstweek.web.ApiError;
import com.chesstweek.web.TrainingErrorCodes;
import com.chesstweek.web.TrainingRequests;

/**
 * Normal-Puzzle performance training for the connected owner. Every action changes account state,
 * so every endpoint is a same-origin {@code POST}; responses never include an unrevealed solution.
 */
@RestController
@RequestMapping("/api/training/puzzles")
public final class PuzzleTrainingController {

    private static final Pattern UCI = Pattern.compile("[a-h][1-8][a-h][1-8][qrbn]?");
    private static final Pattern CATEGORY_KEY = Pattern.compile("[A-Za-z0-9_-]{1,120}");
    private static final String THEME = "theme";
    private static final String OPENING_FAMILY = "opening-family";
    private static final String OPENING_VARIATION = "opening-variation";

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final PuzzleTraining training;
    private final PuzzleLibrary library;

    PuzzleTrainingController(
            LichessSessionAuthorizer sessionAuthorizer,
            PuzzleTraining training,
            PuzzleLibrary library) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.training = training;
        this.library = library;
    }

    /** The categories By Category can start from; read-only, so no same-origin requirement. */
    @GetMapping("/categories")
    public ResponseEntity<?> categories(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession) {
        return read(sealedSession, account -> ok(new CategoriesResponse(library.categories().stream()
                .map(PuzzleTrainingController::category)
                .toList())));
    }

    /** The account's Training List sizes for the Repetition dashboard; read-only. */
    @GetMapping("/repetition")
    public ResponseEntity<?> repetition(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession) {
        return read(sealedSession, account -> ok(new RepetitionResponse(
                training.listCounts(account).stream()
                        .map(count -> new ListCountResponse(TrainingList.of(count.list()), count.puzzles()))
                        .toList())));
    }

    /** The account's Mastered Puzzles grouped by Theme and opening category; read-only. */
    @GetMapping("/repetition/mastered")
    public ResponseEntity<?> mastered(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession) {
        return read(sealedSession, account -> {
            PuzzleTraining.MasteredSummary summary = training.mastered(account);
            return ok(new MasteredResponse(
                    summary.total(),
                    summary.categories().stream().map(PuzzleTrainingController::category).toList()));
        });
    }

    @PostMapping("/repetition/{list}/sessions")
    public ResponseEntity<?> startSession(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @PathVariable("list") String list) {
        PuzzleTraining.TrainingList trainingList = activeList(list);
        return authorized(request, sealedSession, trainingList != null, account ->
                session(training.startSession(account, trainingList)));
    }

    @PostMapping("/repetition/mastered/{kind}/{key}/sessions")
    public ResponseEntity<?> startMasteredSession(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @PathVariable("kind") String kind,
            @PathVariable("key") String key) {
        PuzzleLibrary.CategoryKind categoryKind = categoryKind(kind);
        boolean valid = categoryKind != null && key != null && CATEGORY_KEY.matcher(key).matches();
        return authorized(request, sealedSession, valid, account -> session(
                training.startMasteredSession(account, new PuzzleLibrary.Category(categoryKind, key))));
    }

    @PostMapping("/sessions/{sessionId}/attempts")
    public ResponseEntity<?> nextInSession(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @PathVariable("sessionId") long sessionId) {
        return authorized(request, sealedSession, sessionId > 0, account -> {
            var next = training.nextInSession(account, sessionId);
            return switch (next.outcome()) {
                case STARTED -> ResponseEntity.status(HttpStatus.CREATED)
                        .cacheControl(CacheControl.noStore())
                        .body(new SessionAttemptResponse<>(
                                PuzzleAttemptResponses.attempt(next.attempt()),
                                next.position(),
                                next.total()));
                case COMPLETE -> error(HttpStatus.CONFLICT, TrainingErrorCodes.SESSION_COMPLETE);
                case NOT_FOUND -> error(HttpStatus.NOT_FOUND, TrainingErrorCodes.SESSION_NOT_FOUND);
            };
        });
    }

    @PostMapping("/random/attempts")
    public ResponseEntity<?> startRandom(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession) {
        return authorized(request, sealedSession, true, account ->
                started(training.startRandom(account)));
    }

    @PostMapping("/categories/{kind}/{key}/attempts")
    public ResponseEntity<?> startInCategory(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @PathVariable("kind") String kind,
            @PathVariable("key") String key) {
        PuzzleLibrary.CategoryKind categoryKind = categoryKind(kind);
        boolean valid = categoryKind != null && key != null && CATEGORY_KEY.matcher(key).matches();
        return authorized(request, sealedSession, valid, account -> started(
                training.startInCategory(account, new PuzzleLibrary.Category(categoryKind, key))));
    }

    @PostMapping("/attempts/{attemptId}/moves")
    public ResponseEntity<?> move(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @PathVariable("attemptId") long attemptId,
            @RequestBody(required = false) MoveRequest body) {
        boolean valid = attemptId > 0 && body != null && body.move() != null
                && UCI.matcher(body.move()).matches();
        return authorized(request, sealedSession, valid, account -> {
            var result = training.move(account, attemptId, body.move());
            return switch (result.outcome()) {
                case CORRECT, SOLVED, WRONG -> ok(new MoveResponse<>(
                        MoveOutcome.of(result.outcome()),
                        result.opponentReply(),
                        result.wrongMoves(),
                        PuzzleAttemptResponses.completion(result.completion())));
                case ILLEGAL -> error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.ILLEGAL_MOVE);
                case NOT_FOUND -> error(HttpStatus.NOT_FOUND, TrainingErrorCodes.ATTEMPT_NOT_FOUND);
                case FINISHED -> error(HttpStatus.CONFLICT, TrainingErrorCodes.ATTEMPT_FINISHED);
            };
        });
    }

    @PostMapping("/attempts/{attemptId}/hint")
    public ResponseEntity<?> hint(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @PathVariable("attemptId") long attemptId) {
        return authorized(request, sealedSession, attemptId > 0, account -> {
            PuzzleTraining.HintResult result = training.hint(account, attemptId);
            return switch (result.outcome()) {
                case SHOWN -> ok(new HintResponse(result.fromSquare()));
                case NOT_FOUND -> error(HttpStatus.NOT_FOUND, TrainingErrorCodes.ATTEMPT_NOT_FOUND);
                case FINISHED -> error(HttpStatus.CONFLICT, TrainingErrorCodes.ATTEMPT_FINISHED);
            };
        });
    }

    @PostMapping("/attempts/{attemptId}/reveal")
    public ResponseEntity<?> reveal(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @PathVariable("attemptId") long attemptId) {
        return authorized(request, sealedSession, attemptId > 0, account -> {
            var result = training.reveal(account, attemptId);
            return switch (result.outcome()) {
                case REVEALED -> ok(new RevealResponse<>(
                        result.remainingMoves(),
                        PuzzleAttemptResponses.completion(result.completion())));
                case NOT_FOUND -> error(HttpStatus.NOT_FOUND, TrainingErrorCodes.ATTEMPT_NOT_FOUND);
                case FINISHED -> error(HttpStatus.CONFLICT, TrainingErrorCodes.ATTEMPT_FINISHED);
            };
        });
    }

    private ResponseEntity<?> read(
            String sealedSession, Function<String, ResponseEntity<?>> action) {
        return TrainingRequests.read(sessionAuthorizer, sealedSession, action);
    }

    private ResponseEntity<?> authorized(
            HttpServletRequest request,
            String sealedSession,
            boolean valid,
            Function<String, ResponseEntity<?>> action) {
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid, action);
    }

    private static ResponseEntity<?> started(Optional<PuzzleTraining.Attempt> attempt) {
        return attempt.<ResponseEntity<?>>map(value -> ResponseEntity.status(HttpStatus.CREATED)
                        .cacheControl(CacheControl.noStore())
                        .body(PuzzleAttemptResponses.attempt(value)))
                .orElseGet(() -> error(HttpStatus.NOT_FOUND, TrainingErrorCodes.NO_PUZZLE_AVAILABLE));
    }

    private static ResponseEntity<?> session(Optional<PuzzleTraining.Session> session) {
        return session.<ResponseEntity<?>>map(value -> ResponseEntity.status(HttpStatus.CREATED)
                        .cacheControl(CacheControl.noStore())
                        .body(new SessionResponse(
                                value.sessionId(), TrainingList.of(value.list()), value.total())))
                .orElseGet(() -> error(HttpStatus.NOT_FOUND, TrainingErrorCodes.NO_PUZZLE_AVAILABLE));
    }

    private static CategoryResponse category(PuzzleLibrary.CategoryEntry entry) {
        return new CategoryResponse(
                CategoryKind.of(entry.category().kind()),
                entry.category().key(),
                entry.displayName(),
                entry.groupName(),
                entry.parentKey(),
                entry.puzzles());
    }

    private static PuzzleLibrary.CategoryKind categoryKind(String kind) {
        return switch (kind) {
            case THEME -> PuzzleLibrary.CategoryKind.THEME;
            case OPENING_FAMILY -> PuzzleLibrary.CategoryKind.OPENING_FAMILY;
            case OPENING_VARIATION -> PuzzleLibrary.CategoryKind.OPENING_VARIATION;
            default -> null;
        };
    }

    /** The four lists a repetition Practice Session can cover; Mastered is practiced by category. */
    private static PuzzleTraining.TrainingList activeList(String list) {
        return switch (list) {
            case "hard_to_solve" -> PuzzleTraining.TrainingList.HARD_TO_SOLVE;
            case "wrong_moves" -> PuzzleTraining.TrainingList.WRONG_MOVES;
            case "worth_repeating" -> PuzzleTraining.TrainingList.WORTH_REPEATING;
            case "retiring" -> PuzzleTraining.TrainingList.RETIRING;
            default -> null;
        };
    }

    /** The URL form of a category kind, shared by the category list and the start path. */
    private static String kind(PuzzleLibrary.CategoryKind kind) {
        return switch (kind) {
            case THEME -> THEME;
            case OPENING_FAMILY -> OPENING_FAMILY;
            case OPENING_VARIATION -> OPENING_VARIATION;
        };
    }

    private static <T> ResponseEntity<T> ok(T body) {
        return TrainingRequests.ok(body);
    }

    private static ResponseEntity<ApiError> error(HttpStatus status, String code) {
        return TrainingRequests.error(status, code);
    }

    public record CategoryResponse(
            CategoryKind kind, String key, String name, String group, @Nullable String parentKey, int puzzles) {}

    public record CategoriesResponse(List<CategoryResponse> categories) {}

    /** {@code categories[].puzzles} is the account's Mastered count in that category. */
    public record MasteredResponse(int total, List<CategoryResponse> categories) {}

    /** A category's kind, written in its URL form. */
    public enum CategoryKind {
        THEME,
        OPENING_FAMILY,
        OPENING_VARIATION;

        static CategoryKind of(PuzzleLibrary.CategoryKind kind) {
            return switch (kind) {
                case THEME -> THEME;
                case OPENING_FAMILY -> OPENING_FAMILY;
                case OPENING_VARIATION -> OPENING_VARIATION;
            };
        }

        @JsonValue
        String json() {
            return switch (this) {
                case THEME -> kind(PuzzleLibrary.CategoryKind.THEME);
                case OPENING_FAMILY -> kind(PuzzleLibrary.CategoryKind.OPENING_FAMILY);
                case OPENING_VARIATION -> kind(PuzzleLibrary.CategoryKind.OPENING_VARIATION);
            };
        }
    }
}
