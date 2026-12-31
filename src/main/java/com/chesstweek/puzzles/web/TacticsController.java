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
import com.chesstweek.puzzles.api.Tactics;
import com.chesstweek.web.TrainingErrorCodes;
import com.chesstweek.web.TrainingRequests;

/**
 * Tactical recognition ({@code docs/specs/tactical-recognition.md}). Reads need the session; starting the
 * next Puzzle and drawing a set change account state, so they are same-origin {@code POST}s. The
 * attempt's moves, hint, and Show solution use the normal Puzzle attempt endpoints. A finished set uses
 * the shared code {@code ladder_complete}, and an unknown choice {@code pattern_not_found}, both named
 * after the removed pattern ladders that first used them.
 */
@RestController
@RequestMapping("/api/training/puzzles/tactics")
public final class TacticsController {

    private static final Pattern WORD = Pattern.compile("[a-z]{3,20}");
    /** The path's word for a choice that is left open. */
    private static final String MIXED = "mixed";
    /** The path's word for every rating. */
    private static final String ALL_RATINGS = "all";

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final Tactics tactics;

    TacticsController(LichessSessionAuthorizer sessionAuthorizer, Tactics tactics) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.tactics = tactics;
    }

    /** Every tactic's sizes in one answer, so each number on the page follows the other choices. */
    @GetMapping
    public ResponseEntity<?> sizes(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession) {
        return TrainingRequests.read(sessionAuthorizer, sealedSession, account ->
                TrainingRequests.ok(new TacticSizesResponse(tactics.sizes().stream()
                        .map(size -> new TacticSizeResponse(size.tactic(), size.first(), size.second(),
                                size.band().key(), size.band().low(), size.band().high(), size.puzzles()))
                        .toList())));
    }

    @GetMapping("/{tactic}/{first}/{second}/{band}/{order}/set")
    public ResponseEntity<?> set(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("tactic") String tactic,
            @PathVariable("first") String first,
            @PathVariable("second") String second,
            @PathVariable("band") String band,
            @PathVariable("order") String order) {
        Tactics.Choice choice = choice(tactic, first, second, band, order);
        if (choice == null) {
            return TrainingRequests.error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
        }
        return TrainingRequests.read(sessionAuthorizer, sealedSession, account -> TrainingRequests.ok(
                new PresentTacticSetResponse(tactics.set(account, choice).map(TacticsController::response).orElse(null))));
    }

    @PostMapping("/{tactic}/{first}/{second}/{band}/{order}/attempts")
    public ResponseEntity<?> next(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("tactic") String tactic,
            @PathVariable("first") String first,
            @PathVariable("second") String second,
            @PathVariable("band") String band,
            @PathVariable("order") String order) {
        Tactics.Choice choice = choice(tactic, first, second, band, order);
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, choice != null, account -> {
            Tactics.Next next = tactics.next(account, choice);
            return switch (next.outcome()) {
                case STARTED -> ResponseEntity.status(HttpStatus.CREATED)
                        .cacheControl(CacheControl.noStore())
                        .body(new TacticNextResponse(
                                PuzzleAttemptResponses.attempt(next.attempt()), response(next.set())));
                case SET_COMPLETE -> TrainingRequests.error(HttpStatus.CONFLICT, TrainingErrorCodes.LADDER_COMPLETE);
                case ALL_MASTERED -> allMastered();
                case NOT_FOUND -> notFound();
            };
        });
    }

    /** Draws the next set in place of the present one. */
    @PostMapping("/{tactic}/{first}/{second}/{band}/{order}/sets")
    public ResponseEntity<?> newSet(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("tactic") String tactic,
            @PathVariable("first") String first,
            @PathVariable("second") String second,
            @PathVariable("band") String band,
            @PathVariable("order") String order) {
        Tactics.Choice choice = choice(tactic, first, second, band, order);
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, choice != null, account ->
                switch (tactics.newSet(account, choice)) {
                    case DRAWN -> ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
                    case ALL_MASTERED -> allMastered();
                    case NOT_FOUND -> notFound();
                });
    }

    private static ResponseEntity<?> allMastered() {
        return TrainingRequests.error(HttpStatus.CONFLICT, TrainingErrorCodes.NO_PUZZLE_AVAILABLE);
    }

    private static ResponseEntity<?> notFound() {
        return TrainingRequests.error(HttpStatus.NOT_FOUND, TrainingErrorCodes.PATTERN_NOT_FOUND);
    }

    /** The choice a path names, or null when it is not well formed. */
    private static Tactics.@Nullable Choice choice(
            String tactic, String first, String second, String bandKey, String orderKey) {
        Tactics.Band band = Tactics.Band.fromKey(bandKey).orElse(null);
        Tactics.Order order = Tactics.Order.fromKey(orderKey).orElse(null);
        if ((band == null && !bandKey.equals(ALL_RATINGS)) || order == null || !Tactics.TACTICS.contains(tactic)
                || !WORD.matcher(first).matches() || !WORD.matcher(second).matches()) {
            return null;
        }
        return new Tactics.Choice(tactic, open(first), open(second), band, order);
    }

    private static @Nullable String open(String word) {
        return word.equals(MIXED) ? null : word;
    }

    private static TacticSetResponse response(Tactics.SetState set) {
        return new TacticSetResponse(set.number(), set.puzzles(), set.started(), set.clean());
    }

    public record TacticSizesResponse(List<TacticSizeResponse> sizes) {}

    /** {@code second} is null for a tactic with one choice; {@code high} is exclusive. */
    public record TacticSizeResponse(
            String tactic, String first, @Nullable String second, String band, int low, int high, int puzzles) {}

    /** {@code set} is null before the choice's first set. */
    public record PresentTacticSetResponse(@Nullable TacticSetResponse set) {}

    public record TacticSetResponse(int number, int puzzles, int started, int clean) {}

    public record TacticNextResponse(PuzzleAttemptResponses.AttemptResponse attempt, TacticSetResponse set) {}
}
