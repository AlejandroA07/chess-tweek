package com.chesstweek.puzzles.web;

import java.util.List;
import java.util.Optional;

import com.fasterxml.jackson.annotation.JsonValue;
import jakarta.servlet.http.HttpServletRequest;
import org.jspecify.annotations.Nullable;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.puzzles.api.VariationPuzzles;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.shared.chess.OpeningTable;
import com.chesstweek.web.TrainingErrorCodes;
import com.chesstweek.web.TrainingRequests;

/**
 * The two puzzle packages of a variation on the study page (Stage 10 Part 4c). The variation is
 * named with the bundled opening table, offline; its Opening and Middlegame packages come from the
 * local Puzzle Library. Starting and restarting are same-origin POSTs; input is validated before
 * the session is checked.
 */
@RestController
public final class VariationPuzzlesController {

    private static final String START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    private static final int MAX_LINE_PARAMETER = ExplorerLine.MAX_MOVES * 6;

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final VariationPuzzles puzzles;
    private final OpeningTable openings;

    @Autowired
    VariationPuzzlesController(LichessSessionAuthorizer sessionAuthorizer, VariationPuzzles puzzles) {
        this(sessionAuthorizer, puzzles, OpeningTable.bundled());
    }

    VariationPuzzlesController(
            LichessSessionAuthorizer sessionAuthorizer, VariationPuzzles puzzles, OpeningTable openings) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.puzzles = puzzles;
        this.openings = openings;
    }

    /** The packages of the deepest named opening along the line; {@code source} null when none. */
    @GetMapping("/api/study/puzzles")
    public ResponseEntity<?> packages(
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @RequestParam(name = "from", defaultValue = "") String from,
            @RequestParam(name = "moves", defaultValue = "") String moves) {
        Optional<ExplorerPosition> start = ExplorerPosition.parse(from.isEmpty() ? START_FEN : from);
        Optional<ExplorerLine> line = start.isEmpty() || moves.length() > MAX_LINE_PARAMETER
                ? Optional.empty()
                : ExplorerLine.play(start.get(), moves.isEmpty() ? List.of() : List.of(moves.split(",", -1)));
        if (line.isEmpty()) {
            return TrainingRequests.error(HttpStatus.BAD_REQUEST, TrainingErrorCodes.INVALID_REQUEST);
        }
        Optional<OpeningTable.Opening> opening = deepestOpening(line.get());
        return TrainingRequests.read(sessionAuthorizer, sealedSession, account -> TrainingRequests.ok(
                opening.flatMap(found -> puzzles.packages(account, found.name()))
                        .map(found -> new PackagesResponse(
                                opening.get().name(),
                                new SourceResponse(SourceKind.of(found.source().kind()), found.source().key(), found.source().name()),
                                found.packages().stream().map(entry -> new PackageResponse(
                                        VariationPhase.of(entry.phase()), VariationPuzzles.LOW_RATING, VariationPuzzles.HIGH_RATING,
                                        entry.puzzles(),
                                        entry.progress() == null ? null
                                                : new ProgressResponse(entry.progress().presented(), entry.progress().lastRating())))
                                        .toList()))
                        .orElse(new PackagesResponse(opening.map(OpeningTable.Opening::name).orElse(null), null, List.of()))));
    }

    @PostMapping("/api/study/puzzles/{kind}/{key}/{phase}/attempts")
    public ResponseEntity<?> next(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("kind") String kind,
            @PathVariable("key") String key,
            @PathVariable("phase") String phase) {
        Optional<VariationPuzzles.Source> source = source(kind, key);
        Optional<VariationPuzzles.Phase> checked = VariationPuzzles.Phase.fromKey(phase);
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession,
                source.isPresent() && checked.isPresent(), account -> {
                    VariationPuzzles.Next next = puzzles.next(account, source.get(), checked.get());
                    return switch (next.outcome()) {
                        case STARTED -> ResponseEntity.status(HttpStatus.CREATED)
                                .cacheControl(CacheControl.noStore())
                                .body(new NextResponse(
                                        PuzzleAttemptResponses.attempt(next.attempt()),
                                        new ProgressResponse(next.progress().presented(), next.progress().lastRating())));
                        // The player treats a used-up package like a used-up ladder package.
                        case COMPLETE -> TrainingRequests.error(HttpStatus.CONFLICT, TrainingErrorCodes.LADDER_COMPLETE);
                        case NOT_FOUND -> TrainingRequests.error(HttpStatus.NOT_FOUND, TrainingErrorCodes.PATTERN_NOT_FOUND);
                    };
                });
    }

    @PostMapping("/api/study/puzzles/{kind}/{key}/{phase}/restart")
    public ResponseEntity<?> restart(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("kind") String kind,
            @PathVariable("key") String key,
            @PathVariable("phase") String phase) {
        Optional<VariationPuzzles.Source> source = source(kind, key);
        Optional<VariationPuzzles.Phase> checked = VariationPuzzles.Phase.fromKey(phase);
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession,
                source.isPresent() && checked.isPresent(), account -> puzzles.restart(account, source.get(), checked.get())
                        ? ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build()
                        : TrainingRequests.error(HttpStatus.NOT_FOUND, TrainingErrorCodes.PATTERN_NOT_FOUND));
    }

    /** The named opening at the deepest position of the line that the bundled table names. */
    private Optional<OpeningTable.Opening> deepestOpening(ExplorerLine line) {
        Optional<OpeningTable.Opening> named = openings.at(line.start());
        for (ExplorerLine.Step step : line.steps()) {
            Optional<OpeningTable.Opening> here = openings.at(step.position());
            if (here.isPresent()) {
                named = here;
            }
        }
        return named;
    }

    private static Optional<VariationPuzzles.Source> source(String kind, String key) {
        return VariationPuzzles.Kind.fromKey(kind)
                .filter(found -> VariationPuzzles.Source.validKey(key))
                .map(found -> new VariationPuzzles.Source(found, key, null));
    }

    public record SourceResponse(SourceKind kind, String key, String name) {}

    public record ProgressResponse(int presented, int lastRating) {}

    /** {@code low} is inclusive and {@code high} exclusive; {@code progress} is null until started. */
    public record PackageResponse(
            VariationPhase phase, int low, int high, int puzzles, @Nullable ProgressResponse progress) {}

    /**
     * {@code opening} is the deepest named opening of the line; {@code source} is the opening
     * category the packages come from, or null when the library has none for it.
     */
    public record PackagesResponse(
            @Nullable String opening, @Nullable SourceResponse source, List<PackageResponse> packages) {}

    public record NextResponse(PuzzleAttemptResponses.AttemptResponse attempt, ProgressResponse progress) {}

    /** Whose puzzles a package holds, written in its URL form. */
    public enum SourceKind {
        FAMILY,
        VARIATION;

        static SourceKind of(VariationPuzzles.Kind kind) {
            return switch (kind) {
                case FAMILY -> FAMILY;
                case VARIATION -> VARIATION;
            };
        }

        @JsonValue
        String json() {
            return switch (this) {
                case FAMILY -> VariationPuzzles.Kind.FAMILY.key();
                case VARIATION -> VariationPuzzles.Kind.VARIATION.key();
            };
        }
    }

    /** A package's phase of the game, written in its URL form. */
    public enum VariationPhase {
        OPENING,
        MIDDLEGAME;

        static VariationPhase of(VariationPuzzles.Phase phase) {
            return switch (phase) {
                case OPENING -> OPENING;
                case MIDDLEGAME -> MIDDLEGAME;
            };
        }

        @JsonValue
        String json() {
            return switch (this) {
                case OPENING -> VariationPuzzles.Phase.OPENING.key();
                case MIDDLEGAME -> VariationPuzzles.Phase.MIDDLEGAME.key();
            };
        }
    }
}
