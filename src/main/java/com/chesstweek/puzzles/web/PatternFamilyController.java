package com.chesstweek.puzzles.web;

import java.util.List;
import java.util.regex.Pattern;

import jakarta.servlet.http.HttpServletRequest;
import org.jspecify.annotations.Nullable;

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
import com.chesstweek.puzzles.api.PatternFamilies;
import com.chesstweek.web.TrainingErrorCodes;
import com.chesstweek.web.TrainingRequests;

/**
 * Pattern families for the connected owner (Stage 9B). Reads need the session; starting the next
 * Puzzle and restarting a package change account state, so they are same-origin {@code POST}s.
 * The attempt's moves, hint, and Show solution use the normal Puzzle attempt endpoints. A finished
 * package and an unknown family use the shared package error codes ({@code ladder_complete} and
 * {@code pattern_not_found}), named after the removed pattern ladders that first used them.
 */
@RestController
@RequestMapping("/api/training/puzzles/families")
public final class PatternFamilyController {

    private static final Pattern MOTIF = Pattern.compile("[a-z][a-zA-Z]{0,19}");
    private static final Pattern FAMILY_KEY = Pattern.compile(PatternFamilies.FAMILY_KEY_PATTERN);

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
                                list.motif(),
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
                                found.packages().stream().map(PatternFamilyController::entry).toList(),
                                found.targetGroups(), found.exactGroups())))
                        .orElseGet(() -> TrainingRequests.error(
                                HttpStatus.NOT_FOUND, TrainingErrorCodes.PATTERN_NOT_FOUND)));
    }

    /** The groups inside a family, by target and by exact moves (decision 14). */
    @GetMapping("/{motif}/{family}/groups")
    public ResponseEntity<?> groups(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false)
                    String sealedSession,
            @PathVariable("motif") String motif,
            @PathVariable("family") String family) {
        if (!valid(MOTIF, motif) || !valid(FAMILY_KEY, family)) {
            return TrainingRequests.error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
        }
        return TrainingRequests.read(sessionAuthorizer, sealedSession, account ->
                families.groups(motif, family)
                        .<ResponseEntity<?>>map(found -> TrainingRequests.ok(new FamilyGroupsResponse(
                                found.motif(), found.key(),
                                found.targets().stream().map(PatternFamilyController::summary).toList(),
                                found.exact().stream().map(PatternFamilyController::summary).toList())))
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
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, validPackage(motif, family, band), account -> {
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
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, validPackage(motif, family, band), account ->
                families.restart(account, motif, family, band)
                        ? ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build()
                        : TrainingRequests.error(HttpStatus.NOT_FOUND, TrainingErrorCodes.PATTERN_NOT_FOUND));
    }

    private static boolean validPackage(String motif, String family, PatternFamilies.Band band) {
        return valid(MOTIF, motif) && valid(FAMILY_KEY, family) && band != null;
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

    private static @Nullable ProgressResponse progress(PatternFamilies.Progress progress) {
        return progress == null ? null : new ProgressResponse(progress.presented(), progress.lastRating());
    }

    public record FamiliesResponse(String motif, List<FamilySummaryResponse> families) {}

    public record FamilySummaryResponse(String key, int puzzles, List<PackageResponse> packages) {}

    /** The two counts are the groups inside a family, and 0 for a group. */
    public record FamilyResponse(
            String motif, String key, List<PackageResponse> packages, int targetGroups, int exactGroups) {}

    public record FamilyGroupsResponse(
            String motif, String key, List<FamilySummaryResponse> targets, List<FamilySummaryResponse> exact) {}

    /** {@code high} is exclusive; {@code progress} is null until the package is started. */
    public record PackageResponse(
            String key, int low, int high, int puzzles, @Nullable ProgressResponse progress) {}

    public record ProgressResponse(int presented, int lastRating) {}

    public record NextResponse(PuzzleAttemptResponses.AttemptResponse attempt, ProgressResponse progress) {}
}
