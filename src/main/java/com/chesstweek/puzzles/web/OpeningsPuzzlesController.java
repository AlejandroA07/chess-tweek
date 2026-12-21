package com.chesstweek.puzzles.web;

import java.util.List;
import java.util.Optional;

import com.fasterxml.jackson.annotation.JsonValue;
import jakarta.servlet.http.HttpServletRequest;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.puzzles.api.OpeningsPuzzles;
import com.chesstweek.puzzles.api.VariationPuzzles;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.web.TrainingErrorCodes;
import com.chesstweek.web.TrainingRequests;

/**
 * Openings Puzzles (docs/specs/openings-puzzles.md): the London System and Caro-Kann Defense
 * variations with their Opening and Middlegame packages from the local Puzzle Library.
 * The variation key and the phase are validated before the session is checked; starting and
 * restarting are same-origin POSTs for the connected account.
 */
@RestController
public final class OpeningsPuzzlesController {

    private static final String START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final OpeningsPuzzles puzzles;

    OpeningsPuzzlesController(LichessSessionAuthorizer sessionAuthorizer, OpeningsPuzzles puzzles) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.puzzles = puzzles;
    }

    @GetMapping("/api/training/openings-puzzles")
    public ResponseEntity<?> overview(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession) {
        return TrainingRequests.read(sessionAuthorizer, sealedSession, account -> {
            OpeningsPuzzles.Overview overview = puzzles.overview(account);
            return TrainingRequests.ok(new OverviewResponse(puzzles.preparing(), overview.low(), overview.high(),
                    overview.openings().stream().map(entry -> new OpeningResponse(
                            entry.opening().key(), entry.opening().displayName(), Side.of(entry.opening().side()),
                            entry.percentDone(),
                            entry.variations().stream().map(OpeningsPuzzlesController::variation).toList()))
                            .toList()));
        });
    }

    @GetMapping("/api/training/openings-puzzles/variations/{key}")
    public ResponseEntity<?> variation(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("key") String key) {
        if (!OpeningsPuzzles.validKey(key)) {
            return TrainingRequests.error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
        }
        return TrainingRequests.read(sessionAuthorizer, sealedSession, account -> puzzles.variation(account, key)
                .<ResponseEntity<?>>map(detail -> {
                    Optional<ExplorerLine> line = ExplorerLine.play(
                            ExplorerPosition.parse(START_FEN).orElseThrow(), detail.startingLine());
                    List<MoveResponse> moves = line.map(played -> played.steps().stream()
                            .map(step -> new MoveResponse(step.uci(), step.san())).toList()).orElse(List.of());
                    String fen = line.map(played -> played.end().fen()).orElse(START_FEN);
                    return TrainingRequests.ok(new VariationDetailResponse(puzzles.preparing(),
                            new OpeningSummary(detail.opening().key(), detail.opening().displayName(),
                                    Side.of(detail.opening().side())),
                            OpeningsPuzzles.LOW_RATING, OpeningsPuzzles.HIGH_RATING,
                            variation(detail.variation()), moves, fen));
                })
                .orElseGet(() -> TrainingRequests.error(HttpStatus.NOT_FOUND, TrainingErrorCodes.PATTERN_NOT_FOUND)));
    }

    @PostMapping("/api/training/openings-puzzles/variations/{key}/{phase}/attempts")
    public ResponseEntity<?> next(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("key") String key,
            @PathVariable("phase") String phase) {
        Optional<VariationPuzzles.Phase> checked = VariationPuzzles.Phase.fromKey(phase);
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession,
                OpeningsPuzzles.validKey(key) && checked.isPresent(), account -> {
                    OpeningsPuzzles.Next next = puzzles.next(account, key, checked.get());
                    return switch (next.outcome()) {
                        case STARTED -> ResponseEntity.status(HttpStatus.CREATED)
                                .cacheControl(CacheControl.noStore())
                                .body(new NextResponse(PuzzleAttemptResponses.attempt(next.attempt()),
                                        next.position(), pack(next.entry())));
                        // The player treats a finished package like a used-up ladder package.
                        case COMPLETE -> TrainingRequests.error(HttpStatus.CONFLICT, TrainingErrorCodes.LADDER_COMPLETE);
                        case NOT_FOUND -> TrainingRequests.error(HttpStatus.NOT_FOUND, TrainingErrorCodes.PATTERN_NOT_FOUND);
                    };
                });
    }

    @PostMapping("/api/training/openings-puzzles/variations/{key}/{phase}/restart")
    public ResponseEntity<?> restart(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("key") String key,
            @PathVariable("phase") String phase) {
        Optional<VariationPuzzles.Phase> checked = VariationPuzzles.Phase.fromKey(phase);
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession,
                OpeningsPuzzles.validKey(key) && checked.isPresent(),
                account -> puzzles.restart(account, key, checked.get())
                        ? ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build()
                        : TrainingRequests.error(HttpStatus.NOT_FOUND, TrainingErrorCodes.PATTERN_NOT_FOUND));
    }

    private static VariationResponse variation(OpeningsPuzzles.Variation variation) {
        return new VariationResponse(variation.key(), variation.name(), variation.puzzles(), variation.percentDone(),
                variation.packages().stream().map(OpeningsPuzzlesController::pack).toList());
    }

    private static PackageResponse pack(OpeningsPuzzles.PackageEntry entry) {
        return new PackageResponse(VariationPuzzlesController.VariationPhase.of(entry.phase()), entry.puzzles(),
                entry.done(), entry.solvedClean(),
                entry.percentDone(), entry.percentSolvedClean());
    }

    public record PackageResponse(
            VariationPuzzlesController.VariationPhase phase, int puzzles, int done, int solvedClean, int percentDone, int percentSolvedClean) {}

    public record VariationResponse(
            String key, String name, int puzzles, int percentDone, List<PackageResponse> packages) {}

    /** {@code side} is the owner's side, white or black. */
    public record OpeningResponse(
            String key, String name, Side side, int percentDone, List<VariationResponse> variations) {}

    /**
     * {@code preparing}: the index is being built after startup, so the sizes are not yet the
     * current ones. {@code low} is inclusive and {@code high} exclusive.
     */
    public record OverviewResponse(boolean preparing, int low, int high, List<OpeningResponse> openings) {}

    public record OpeningSummary(String key, String name, Side side) {}

    public record MoveResponse(String uci, String san) {}

    /** {@code startingFen} is the position at the end of {@code startingLine}; {@code preparing} as above. */
    public record VariationDetailResponse(
            boolean preparing, OpeningSummary opening, int low, int high, VariationResponse variation,
            List<MoveResponse> startingLine, String startingFen) {}

    /** {@code position} is the started Puzzle's place in its package, from 1. */
    public record NextResponse(PuzzleAttemptResponses.AttemptResponse attempt, int position, PackageResponse progress) {}

    /** The owner's side in an opening, written in lower case. */
    public enum Side {
        WHITE,
        BLACK;

        static Side of(OpeningsPuzzles.Side side) {
            return switch (side) {
                case WHITE -> WHITE;
                case BLACK -> BLACK;
            };
        }

        @JsonValue
        String json() {
            return switch (this) {
                case WHITE -> OpeningsPuzzles.Side.WHITE.key();
                case BLACK -> OpeningsPuzzles.Side.BLACK.key();
            };
        }
    }
}
