package com.chesstweek.composition.web;

import java.util.List;
import java.util.regex.Pattern;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.training.PatternFamilies;

/**
 * Pattern families for the connected owner (Stage 9B). Reads need the session; starting the next
 * Puzzle and restarting a package change account state, so they are same-origin {@code POST}s.
 * The attempt's moves, hint, and Show solution use the normal Puzzle attempt endpoints. A finished
 * package and an unknown family use the ladder error codes, which mean the same.
 */
@RestController
@RequestMapping("/api/training/puzzles/families")
public final class PatternFamilyController {

    private static final Pattern MOTIF = Pattern.compile("[a-z]{1,20}");
    /** The characters a family key can hold. */
    private static final Pattern FAMILY_KEY = Pattern.compile("[a-z.=_-]{3,400}");

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final PatternFamilies families;

    PatternFamilyController(LichessSessionAuthorizer sessionAuthorizer, PatternFamilies families) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.families = families;
    }

    @GetMapping("/{motif}")
    public ResponseEntity<?> families(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @PathVariable("motif") String motif) {
        if (!valid(MOTIF, motif)) {
            return TrainingRequests.error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
        }
        return TrainingRequests.read(sessionAuthorizer, sealedSession, account ->
                families.families(motif)
                        .<ResponseEntity<?>>map(list -> TrainingRequests.ok(new FamiliesResponse(
                                list.motif(), list.preparing(),
                                list.families().stream().map(PatternFamilyController::summary).toList())))
                        .orElseGet(() -> TrainingRequests.error(
                                HttpStatus.NOT_FOUND, TrainingErrorCodes.PATTERN_NOT_FOUND)));
    }

    @GetMapping("/{motif}/{family}")
    public ResponseEntity<?> family(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @PathVariable("motif") String motif,
            @PathVariable("family") String family) {
        if (!valid(MOTIF, motif) || !valid(FAMILY_KEY, family)) {
            return TrainingRequests.error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
        }
        return TrainingRequests.read(sessionAuthorizer, sealedSession, account ->
                families.family(account, motif, family)
                        .<ResponseEntity<?>>map(found -> TrainingRequests.ok(new FamilyResponse(
                                found.motif(), found.key(),
                                found.packages().stream().map(PatternFamilyController::entry).toList())))
                        .orElseGet(() -> TrainingRequests.error(
                                HttpStatus.NOT_FOUND, TrainingErrorCodes.PATTERN_NOT_FOUND)));
    }

    @PostMapping("/{motif}/{family}/{band}/attempts")
    public ResponseEntity<?> next(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @PathVariable("motif") String motif,
            @PathVariable("family") String family,
            @PathVariable("band") String bandKey) {
        PatternFamilies.Band band = PatternFamilies.Band.fromKey(bandKey).orElse(null);
        boolean valid = valid(MOTIF, motif) && valid(FAMILY_KEY, family) && band != null;
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid, account -> {
            PatternFamilies.Next next = families.next(account, motif, family, band);
            return switch (next.outcome()) {
                case STARTED -> ResponseEntity.status(HttpStatus.CREATED)
                        .cacheControl(CacheControl.noStore())
                        .body(new NextResponse(
                                PuzzleAttemptResponses.attempt(next.attempt()), progress(next.progress())));
                case COMPLETE -> TrainingRequests.error(HttpStatus.CONFLICT, TrainingErrorCodes.LADDER_COMPLETE);
                case NOT_FOUND -> TrainingRequests.error(HttpStatus.NOT_FOUND, TrainingErrorCodes.PATTERN_NOT_FOUND);
            };
        });
    }

    @PostMapping("/{motif}/{family}/{band}/restart")
    public ResponseEntity<?> restart(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @PathVariable("motif") String motif,
            @PathVariable("family") String family,
            @PathVariable("band") String bandKey) {
        PatternFamilies.Band band = PatternFamilies.Band.fromKey(bandKey).orElse(null);
        boolean valid = valid(MOTIF, motif) && valid(FAMILY_KEY, family) && band != null;
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, valid, account ->
                families.restart(account, motif, family, band)
                        ? ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build()
                        : TrainingRequests.error(HttpStatus.NOT_FOUND, TrainingErrorCodes.PATTERN_NOT_FOUND));
    }

    private static boolean valid(Pattern pattern, String value) {
        return value != null && pattern.matcher(value).matches();
    }

    private static FamilySummaryResponse summary(PatternFamilies.FamilySummary summary) {
        return new FamilySummaryResponse(summary.key(), summary.puzzles(), summary.packages().stream()
                .map(size -> new PackageResponse(size.band().key(), size.band().low(), size.band().high(),
                        size.puzzles(), null))
                .toList());
    }

    private static PackageResponse entry(PatternFamilies.PackageEntry entry) {
        PatternFamilies.Band band = entry.band();
        return new PackageResponse(band.key(), band.low(), band.high(), entry.puzzles(), progress(entry.progress()));
    }

    private static ProgressResponse progress(PatternFamilies.Progress progress) {
        return progress == null ? null : new ProgressResponse(progress.presented(), progress.lastRating());
    }

    /** {@code preparing} is true while fingerprints are still being computed. */
    public record FamiliesResponse(String motif, boolean preparing, List<FamilySummaryResponse> families) {}

    public record FamilySummaryResponse(String key, int puzzles, List<PackageResponse> packages) {}

    public record FamilyResponse(String motif, String key, List<PackageResponse> packages) {}

    /** {@code high} is exclusive; {@code progress} is null until the package is started. */
    public record PackageResponse(String key, int low, int high, int puzzles, ProgressResponse progress) {}

    public record ProgressResponse(int presented, int lastRating) {}

    public record NextResponse(PuzzleAttemptResponses.AttemptResponse attempt, ProgressResponse progress) {}
}
