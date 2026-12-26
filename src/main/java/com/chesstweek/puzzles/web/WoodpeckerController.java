package com.chesstweek.puzzles.web;

import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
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
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.puzzles.api.Woodpecker;
import com.chesstweek.web.TrainingErrorCodes;
import com.chesstweek.web.TrainingRequests;

/**
 * The Woodpecker mode (docs/specs/woodpecker-method.md). Every read and write is for the authorized
 * account's own sets, every write is same-origin, and a solution leaves the server only once its
 * Puzzle is over.
 */
@RestController
@RequestMapping("/api/training/woodpecker")
public final class WoodpeckerController {

    private static final Pattern UCI = Pattern.compile("[a-h][1-8][a-h][1-8][qrbn]?");

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final Woodpecker woodpecker;

    WoodpeckerController(LichessSessionAuthorizer sessionAuthorizer, Woodpecker woodpecker) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.woodpecker = woodpecker;
    }

    @GetMapping
    public ResponseEntity<?> overview(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession) {
        return TrainingRequests.read(sessionAuthorizer, sealedSession, this::current);
    }

    @GetMapping("/sets/{setId}/themes")
    public ResponseEntity<?> themes(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("setId") long setId) {
        return TrainingRequests.read(sessionAuthorizer, sealedSession,
                account -> woodpecker.themes(account, setId)
                        .<ResponseEntity<?>>map(themes -> TrainingRequests.ok(new ThemesResponse(themes.stream()
                                .map(theme -> new ThemeResponse(
                                        theme.cycle(), theme.theme(), theme.done(), theme.solved()))
                                .toList())))
                        .orElseGet(WoodpeckerController::noSet));
    }

    /** Makes a new set and closes the kind's current one. */
    @PostMapping("/{kind}/sets")
    public ResponseEntity<?> create(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("kind") String kind) {
        Optional<Woodpecker.Kind> checked = Woodpecker.Kind.fromKey(kind);
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, checked.isPresent(),
                account -> switch (woodpecker.create(account, checked.orElseThrow())) {
                    case CREATED -> current(account);
                    case LIBRARY_NOT_READY -> TrainingRequests.error(
                            HttpStatus.CONFLICT, TrainingErrorCodes.WOODPECKER_LIBRARY_NOT_READY);
                    case NO_PUZZLES -> TrainingRequests.error(
                            HttpStatus.CONFLICT, TrainingErrorCodes.NO_PUZZLE_AVAILABLE);
                });
    }

    @PostMapping("/sets/{setId}/cycles")
    public ResponseEntity<?> startCycle(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("setId") long setId) {
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, setId > 0,
                account -> woodpecker.startCycle(account, setId) ? current(account) : noSet());
    }

    @PostMapping("/sets/{setId}/attempts")
    public ResponseEntity<?> open(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("setId") long setId) {
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, setId > 0, account -> {
            Woodpecker.Opened opened = woodpecker.open(account, setId);
            return switch (opened.outcome()) {
                case OPENED -> TrainingRequests.created(new WoodpeckerAttemptResponse(opened.attempt().attemptId(),
                        opened.attempt().positionFen(), opened.attempt().setupMove(), opened.attempt().cycle(),
                        opened.attempt().position(), opened.attempt().size()));
                case CYCLE_OVER -> TrainingRequests.error(HttpStatus.CONFLICT, TrainingErrorCodes.SESSION_COMPLETE);
                case NOT_FOUND -> noSet();
            };
        });
    }

    @PostMapping("/attempts/{attemptId}/moves")
    public ResponseEntity<?> move(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("attemptId") long attemptId,
            @RequestBody(required = false) WoodpeckerMoveRequest body) {
        boolean valid = attemptId > 0 && body != null && body.move() != null && UCI.matcher(body.move()).matches();
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid,
                account -> step(woodpecker.move(account, attemptId, body.move())));
    }

    @PostMapping("/attempts/{attemptId}/solution")
    public ResponseEntity<?> giveUp(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("attemptId") long attemptId) {
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, attemptId > 0,
                account -> step(woodpecker.giveUp(account, attemptId)));
    }

    @PostMapping("/attempts/{attemptId}/clock")
    public ResponseEntity<?> clock(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("attemptId") long attemptId,
            @RequestBody(required = false) ClockRequest body) {
        boolean valid = attemptId > 0 && body != null && body.paused() != null;
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid,
                account -> woodpecker.pause(account, attemptId, body.paused())
                        ? ResponseEntity.noContent().build() : noAttempt());
    }

    private ResponseEntity<?> current(String account) {
        Woodpecker.Overview overview = woodpecker.overview(account);
        return TrainingRequests.ok(new WoodpeckerResponse(overview.low(), overview.high(),
                WoodpeckerLibrary.of(overview.library()),
                overview.kinds().stream().map(kind -> new WoodpeckerKindResponse(WoodpeckerKind.of(kind.kind()),
                        kind.current() == null ? null : set(kind.current()),
                        kind.earlier().stream().map(WoodpeckerController::set).toList())).toList()));
    }

    private static WoodpeckerSetResponse set(Woodpecker.SetEntry set) {
        return new WoodpeckerSetResponse(set.id(), set.low(), set.high(), set.size(), set.createdAt().toString(),
                WoodpeckerStatus.of(set.status()), set.ratingChanged(),
                set.cycles().stream().map(cycle -> new WoodpeckerCycleResponse(cycle.number(), cycle.targetDays(),
                        cycle.targetMillis(), text(cycle.startedAt()), text(cycle.finishedAt()), cycle.days(),
                        cycle.done(), cycle.solved(), cycle.points(), cycle.maxPoints(), cycle.elapsedMillis()))
                        .toList());
    }

    private static @Nullable String text(@Nullable Instant instant) {
        return instant == null ? null : instant.toString();
    }

    private static ResponseEntity<?> step(Woodpecker.Step step) {
        return switch (step.outcome()) {
            case CORRECT, SOLVED, MISSED -> TrainingRequests.ok(new WoodpeckerStepResponse(
                    WoodpeckerOutcome.of(step.outcome()), step.opponentReply(),
                    step.result() == null ? null : new WoodpeckerResultResponse(step.result().remainingMoves(),
                            step.result().points(), step.result().maxPoints(), step.result().elapsedMillis(),
                            step.result().rating(), step.result().themes(), step.result().gameUrl(),
                            step.result().cycleOver())));
            case ILLEGAL -> TrainingRequests.error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.ILLEGAL_MOVE);
            case PAUSED -> TrainingRequests.error(HttpStatus.CONFLICT, TrainingErrorCodes.ATTEMPT_FINISHED);
            case NOT_FOUND -> noAttempt();
        };
    }

    private static ResponseEntity<?> noSet() {
        return TrainingRequests.error(HttpStatus.NOT_FOUND, TrainingErrorCodes.SESSION_NOT_FOUND);
    }

    private static ResponseEntity<?> noAttempt() {
        return TrainingRequests.error(HttpStatus.NOT_FOUND, TrainingErrorCodes.ATTEMPT_NOT_FOUND);
    }

    public record WoodpeckerMoveRequest(@Nullable String move) {}

    public record ClockRequest(@Nullable Boolean paused) {}

    /** {@code low} and the exclusive {@code high} are the ratings a new set would have. */
    public record WoodpeckerResponse(
            int low, int high, WoodpeckerLibrary library, List<WoodpeckerKindResponse> kinds) {}

    public record WoodpeckerKindResponse(
            WoodpeckerKind kind, @Nullable WoodpeckerSetResponse current, List<WoodpeckerSetResponse> earlier) {}

    public record WoodpeckerSetResponse(
            long id, int low, int high, int size, String createdAt, WoodpeckerStatus status, boolean ratingChanged,
            List<WoodpeckerCycleResponse> cycles) {}

    public record WoodpeckerCycleResponse(
            int number, int targetDays, @Nullable Long targetMillis, @Nullable String startedAt,
            @Nullable String finishedAt, int days, int done, int solved, int points, int maxPoints,
            long elapsedMillis) {}

    /** {@code theme} is what the Puzzles were picked for: a theme, or an opening. */
    public record ThemeResponse(int cycle, String theme, int done, int solved) {}

    public record ThemesResponse(List<ThemeResponse> themes) {}

    public record WoodpeckerAttemptResponse(
            long attemptId, String positionFen, String setupMove, int cycle, int position, int size) {}

    public record WoodpeckerStepResponse(
            WoodpeckerOutcome outcome, @Nullable String opponentReply, @Nullable WoodpeckerResultResponse result) {}

    public record WoodpeckerResultResponse(
            List<String> remainingMoves, int points, int maxPoints, long elapsedMillis, int rating,
            List<String> themes, String gameUrl, boolean cycleOver) {}

    /** A kind of set, written in lower case. */
    public enum WoodpeckerKind {
        MIXED,
        MIDDLEGAME,
        OPENING;

        static WoodpeckerKind of(Woodpecker.Kind kind) {
            return switch (kind) {
                case MIXED -> MIXED;
                case MIDDLEGAME -> MIDDLEGAME;
                case OPENING -> OPENING;
            };
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    /** Whether a set can be made now, written in lower case. */
    public enum WoodpeckerLibrary {
        READY,
        DOWNLOADING,
        PREPARING,
        OTHER_RATINGS;

        static WoodpeckerLibrary of(Woodpecker.Library library) {
            return switch (library) {
                case READY -> READY;
                case DOWNLOADING -> DOWNLOADING;
                case PREPARING -> PREPARING;
                case OTHER_RATINGS -> OTHER_RATINGS;
            };
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    /** Where a set stands, written in lower case. */
    public enum WoodpeckerStatus {
        SOLVING,
        TIME_UP,
        RESTING,
        FINISHED,
        CLOSED;

        static WoodpeckerStatus of(Woodpecker.Status status) {
            return switch (status) {
                case SOLVING -> SOLVING;
                case TIME_UP -> TIME_UP;
                case RESTING -> RESTING;
                case FINISHED -> FINISHED;
                case CLOSED -> CLOSED;
            };
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    /** What a move did, written in lower case; the other outcomes answer with an error. */
    public enum WoodpeckerOutcome {
        CORRECT,
        SOLVED,
        MISSED;

        static WoodpeckerOutcome of(Woodpecker.StepOutcome outcome) {
            return switch (outcome) {
                case CORRECT -> CORRECT;
                case SOLVED -> SOLVED;
                case MISSED -> MISSED;
                case ILLEGAL, PAUSED, NOT_FOUND ->
                        throw new IllegalArgumentException("Not a checked move's outcome: " + outcome);
            };
        }

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }
}
