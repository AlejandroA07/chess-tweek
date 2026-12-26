package com.chesstweek.openings.web;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

import com.fasterxml.jackson.annotation.JsonValue;
import jakarta.servlet.http.HttpServletRequest;
import org.jspecify.annotations.Nullable;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.openings.api.OpeningStudies;
import com.chesstweek.openings.api.OpeningTheoryPages;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.web.ApiError;
import com.chesstweek.web.TrainingErrorCodes;
import com.chesstweek.web.TrainingRequests;

/**
 * Study sources for "Study this variation" (Stage 10 Part 4b): the owner's Lichess studies, added
 * by link and attached to the positions they cover, and the nearest Wikibooks page for a line.
 * Anything that reaches Lichess or Wikibooks is a same-origin POST made only on an owner action;
 * input is validated before the session is checked.
 */
@RestController
public final class StudySourcesController {

    private static final String START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final OpeningStudies studies;
    private final OpeningTheoryPages theoryPages;

    StudySourcesController(
            LichessSessionAuthorizer sessionAuthorizer, OpeningStudies studies, OpeningTheoryPages theoryPages) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.studies = studies;
        this.theoryPages = theoryPages;
    }

    @GetMapping("/api/study/sources")
    public ResponseEntity<?> list(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession) {
        return TrainingRequests.read(sessionAuthorizer, sealedSession, accountId -> {
            List<StudyBody> added = studies.studies(accountId).stream().map(StudyBody::from).toList();
            Set<String> ids = added.stream().map(StudyBody::id).collect(Collectors.toSet());
            return TrainingRequests.ok(new SourcesBody(
                    studies.starterStudies().stream()
                            .map(starter -> new StarterBody(
                                    starter.id(), starter.opening(), starter.name(), starter.author(),
                                    "https://lichess.org/study/" + starter.id(), ids.contains(starter.id())))
                            .toList(),
                    added,
                    OpeningStudies.MAX_STUDIES));
        });
    }

    /** Downloads a study from a pasted link or id and saves it, replacing an earlier copy. */
    @PostMapping("/api/study/sources")
    public ResponseEntity<?> add(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @RequestBody(required = false) AddRequest body) {
        Optional<String> studyId = body == null ? Optional.empty() : OpeningStudies.studyIdFromLink(body.link());
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, studyId.isPresent(), accountId -> {
            OpeningStudies.AddResult result = studies.add(accountId, studyId.get());
            return switch (result.status()) {
                case ADDED -> TrainingRequests.ok(StudyBody.from(result.study()));
                case NOT_FOUND -> TrainingRequests.error(HttpStatus.NOT_FOUND, "study_not_found");
                case NOT_SHAREABLE -> TrainingRequests.error(HttpStatus.CONFLICT, "study_not_shareable");
                case TOO_MANY -> TrainingRequests.error(HttpStatus.CONFLICT, "too_many_studies");
                case EMPTY -> TrainingRequests.error(HttpStatus.CONFLICT, "study_empty");
                case RATE_LIMITED -> rateLimited("lichess_rate_limited", result.retryAfterSeconds());
                case INVALID_RESPONSE -> TrainingRequests.error(HttpStatus.BAD_GATEWAY, "invalid_lichess_response");
                case UNAVAILABLE -> TrainingRequests.error(HttpStatus.SERVICE_UNAVAILABLE, "lichess_unavailable");
            };
        });
    }

    @DeleteMapping("/api/study/sources/{studyId}")
    public ResponseEntity<?> remove(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("studyId") String studyId) {
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession,
                OpeningStudies.validStudyId(studyId), accountId -> studies.remove(accountId, studyId)
                        ? ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build()
                        : TrainingRequests.error(HttpStatus.NOT_FOUND, "study_not_found"));
    }

    /** The saved chapters with a main line or side line through a position; no network. */
    @GetMapping("/api/study/sources/at")
    public ResponseEntity<?> at(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @RequestParam(name = "fen", defaultValue = "") String fen) {
        Optional<ExplorerPosition> position = ExplorerPosition.parse(fen);
        if (position.isEmpty()) {
            return TrainingRequests.error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
        }
        return TrainingRequests.read(sessionAuthorizer, sealedSession, accountId -> {
            OpeningStudies.Matches found = studies.at(accountId, position.get());
            return TrainingRequests.ok(new MatchesBody(
                    found.chapters().stream().map(MatchBody::from).toList(), found.chapterCount()));
        });
    }

    /**
     * One line of a saved chapter with the position after each move, to step through; no network.
     * {@code line} 0 is the main line.
     */
    @GetMapping("/api/study/sources/{studyId}/chapters/{chapterIndex}")
    public ResponseEntity<?> chapter(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("studyId") String studyId,
            @PathVariable("chapterIndex") int chapterIndex,
            @RequestParam(name = "line", defaultValue = "0") int line) {
        if (!OpeningStudies.validStudyId(studyId) || chapterIndex < 0 || chapterIndex >= OpeningStudies.MAX_CHAPTERS
                || line < 0 || line > OpeningStudies.MAX_SIDE_LINES) {
            return TrainingRequests.error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
        }
        return TrainingRequests.read(sessionAuthorizer, sealedSession, accountId -> studies
                .chapter(accountId, studyId, chapterIndex, line)
                .<ResponseEntity<?>>map(chapter -> TrainingRequests.ok(ChapterBody.from(chapter)))
                .orElseGet(() -> TrainingRequests.error(HttpStatus.NOT_FOUND, "study_not_found")));
    }

    /** The nearest Wikibooks page for a line from the standard start. */
    @PostMapping("/api/study/wikibooks")
    public ResponseEntity<?> wikibooks(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @RequestBody(required = false) StudyController.VariationRequest body) {
        Optional<ExplorerLine> line = Optional.empty();
        if (body != null && body.moves() != null && body.moves().size() <= ExplorerLine.MAX_MOVES) {
            Optional<ExplorerPosition> start = ExplorerPosition.parse(body.from() == null ? START_FEN : body.from());
            line = start.flatMap(position -> ExplorerLine.play(position, body.moves()));
        }
        boolean fromStart = body != null && (body.from() == null || body.from().equals(START_FEN));
        Optional<ExplorerLine> checked = line;
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, checked.isPresent(), accountId -> {
            if (!fromStart || checked.get().steps().isEmpty()) {
                return TrainingRequests.ok(new WikibooksBody(WikibooksStatus.NONE, null));
            }
            OpeningTheoryPages.Answer answer = theoryPages.nearestPage(
                    checked.get().steps().stream().map(ExplorerLine.Step::san).toList());
            return switch (answer.status()) {
                case FOUND -> TrainingRequests.ok(new WikibooksBody(WikibooksStatus.FOUND, PageBody.from(answer.page())));
                case NONE -> TrainingRequests.ok(new WikibooksBody(WikibooksStatus.NONE, null));
                case RATE_LIMITED -> rateLimited("wikibooks_rate_limited", answer.retryAfterSeconds());
                case INVALID_RESPONSE, UNAVAILABLE -> TrainingRequests.error(
                        HttpStatus.SERVICE_UNAVAILABLE, "wikibooks_unavailable");
            };
        });
    }

    private static ResponseEntity<?> rateLimited(String code, Long retryAfterSeconds) {
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                .cacheControl(CacheControl.noStore())
                .header(HttpHeaders.RETRY_AFTER, Long.toString(retryAfterSeconds == null ? 60 : retryAfterSeconds))
                .body(new ApiError(code));
    }

    public record AddRequest(String link) {}

    public record StarterBody(String id, String opening, String name, String author, String url, boolean added) {}

    /** {@code sideLines} is null for a study saved before side lines were kept. */
    public record StudyBody(
            String id, String name, @Nullable String author, int chapters, @Nullable Integer sideLines,
            int sideLinesLeftOut, Instant fetchedAt, String url) {

        static StudyBody from(OpeningStudies.Study study) {
            return new StudyBody(study.id(), study.name(), study.author(), study.chapters(), study.sideLines(),
                    study.sideLinesLeftOut(), study.fetchedAt(), study.url());
        }
    }

    public record SourcesBody(List<StarterBody> starters, List<StudyBody> studies, int limit) {}

    /** {@code main} is null when only side lines reach the position. */
    public record MatchBody(
            StudyBody study, int chapterIndex, String chapterName, String chapterUrl, String start,
            @Nullable LineAtBody main, List<SideLineAtBody> sideLines, int sideLineCount) {

        static MatchBody from(OpeningStudies.Match match) {
            return new MatchBody(
                    StudyBody.from(match.study()), match.chapterIndex(), match.chapterName(), match.chapterUrl(),
                    match.startFen(), match.main() == null ? null : LineAtBody.from(match.main()),
                    match.sideLines().stream()
                            .map(side -> new SideLineAtBody(
                                    side.line(), side.branchPly(), side.firstSan(), LineAtBody.from(side.at())))
                            .toList(),
                    match.sideLineCount());
        }
    }

    public record LineAtBody(int ply, @Nullable String comment, List<String> next) {

        static LineAtBody from(OpeningStudies.LineAt at) {
            return new LineAtBody(at.ply(), at.comment(), at.nextSan());
        }
    }

    public record SideLineAtBody(int line, int branchPly, String firstSan, LineAtBody at) {}

    /** {@code chapterCount} counts every chapter at the position, also those not listed. */
    public record MatchesBody(List<MatchBody> matches, int chapterCount) {}

    public record ChapterMoveBody(String uci, String san, String fen, @Nullable String comment) {}

    /**
     * The line's moves up to its first move that cannot be replayed from its start. {@code line} is
     * 0 for the main line; a side line's own moves begin after {@code branchPly}.
     */
    public record ChapterBody(
            StudyBody study, int chapterIndex, String name, String url, String start, @Nullable String intro,
            int line, int branchPly, List<ChapterMoveBody> moves) {

        static ChapterBody from(OpeningStudies.Chapter chapter) {
            var moves = new ArrayList<ChapterMoveBody>();
            Optional<ExplorerPosition> position = ExplorerPosition.parse(chapter.startFen());
            for (OpeningStudies.ChapterMove move : chapter.moves()) {
                Optional<ExplorerLine> played = position.flatMap(from -> ExplorerLine.play(from, List.of(move.uci())));
                if (played.isEmpty()) {
                    break;
                }
                ExplorerLine.Step step = played.get().steps().getFirst();
                moves.add(new ChapterMoveBody(step.uci(), step.san(), step.position().fen(), move.comment()));
                position = Optional.of(step.position());
            }
            return new ChapterBody(StudyBody.from(chapter.study()), chapter.chapterIndex(), chapter.name(),
                    chapter.url(), chapter.startFen(), chapter.intro(), chapter.line(), chapter.branchPly(), moves);
        }
    }

    public record PageBody(
            String title, String url, int plies, String text, Instant fetchedAt, boolean stale, String license) {

        static PageBody from(OpeningTheoryPages.Page page) {
            return new PageBody(page.title(), page.url(), page.plies(), page.text(), page.fetchedAt(), page.stale(),
                    OpeningTheoryPages.LICENSE);
        }
    }

    /** {@code page} is there when {@code status} is found. */
    public record WikibooksBody(WikibooksStatus status, @Nullable PageBody page) {}

    /** Whether a Wikibooks page was found for the line, written in lower case. */
    public enum WikibooksStatus {
        FOUND,
        NONE;

        @JsonValue
        String json() {
            return name().toLowerCase(Locale.ROOT);
        }
    }
}
