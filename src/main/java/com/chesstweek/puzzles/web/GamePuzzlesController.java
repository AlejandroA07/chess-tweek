package com.chesstweek.puzzles.web;

import java.util.List;
import java.util.Optional;

import jakarta.servlet.http.HttpServletRequest;
import org.jspecify.annotations.Nullable;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

import com.chesstweek.games.api.GameRef;
import com.chesstweek.identity.LichessSessionAuthorizer;
import com.chesstweek.identity.LichessSessionService;
import com.chesstweek.puzzles.api.GamePuzzles;
import com.chesstweek.puzzles.web.PuzzleAttemptResponses.TrainingList;
import com.chesstweek.web.TrainingErrorCodes;
import com.chesstweek.web.TrainingRequests;

/**
 * One game's Own Puzzles and Test mode (docs/specs/game-test-mode.md). Every request can write, so
 * each is a same-origin {@code POST}. The puzzles are answered through
 * {@link OwnPuzzleTrainingController}; no response here holds a solution.
 */
@RestController
public final class GamePuzzlesController {

    private final LichessSessionAuthorizer sessionAuthorizer;
    private final GamePuzzles puzzles;

    GamePuzzlesController(LichessSessionAuthorizer sessionAuthorizer, GamePuzzles puzzles) {
        this.sessionAuthorizer = sessionAuthorizer;
        this.puzzles = puzzles;
    }

    /** The game's puzzles in move order, made first when an earlier analysis has none yet. */
    @PostMapping("/api/training/games/{source}/{gameId}/puzzles")
    public ResponseEntity<?> prepare(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("source") String source,
            @PathVariable("gameId") String gameId) {
        Optional<GameRef> game = GameRef.parse(source, gameId);
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, game.isPresent(), accountId ->
                TrainingRequests.ok(new GamePuzzlesResponse(puzzles.prepare(accountId, game.get()).stream()
                        .map(entry -> new GamePuzzleResponse(
                                entry.puzzle().id(),
                                entry.puzzle().sourceGame().ply(),
                                entry.list() == null ? null : TrainingList.of(entry.list())))
                        .toList())));
    }

    /** Starts a Test mode run over the game's puzzles. */
    @PostMapping("/api/training/games/{source}/{gameId}/runs")
    public ResponseEntity<?> startRun(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("source") String source,
            @PathVariable("gameId") String gameId) {
        Optional<GameRef> game = GameRef.parse(source, gameId);
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, game.isPresent(), accountId ->
                puzzles.startRun(accountId, game.get())
                        .<ResponseEntity<?>>map(run -> TrainingRequests.created(
                                new GameRunResponse(run.runId(), run.total())))
                        .orElseGet(() -> TrainingRequests.error(
                                HttpStatus.NOT_FOUND, TrainingErrorCodes.NO_PUZZLE_AVAILABLE)));
    }

    /** The run's next puzzle, or its result once every puzzle is finished. */
    @PostMapping("/api/training/game-runs/{runId}/next")
    public ResponseEntity<?> next(
            HttpServletRequest request,
            @CookieValue(name = LichessSessionService.COOKIE_NAME, required = false) String sealedSession,
            @PathVariable("runId") long runId) {
        return TrainingRequests.write(request, sessionAuthorizer, sealedSession, runId > 0, accountId ->
                puzzles.next(accountId, runId)
                        .<ResponseEntity<?>>map(step -> TrainingRequests.ok(new GameRunStepResponse(
                                step.attempt() == null ? null : OwnPuzzleTrainingController.attempt(step.attempt()),
                                step.position(),
                                step.total(),
                                step.result() == null ? null
                                        : new GameRunResultResponse(step.result().solved(), step.result().passed()))))
                        .orElseGet(() -> TrainingRequests.error(
                                HttpStatus.NOT_FOUND, TrainingErrorCodes.SESSION_NOT_FOUND)));
    }

    /** {@code ply} is the owner's labelled move; {@code list} is null while the puzzle is New. */
    public record GamePuzzleResponse(long id, int ply, @Nullable TrainingList list) {}

    public record GamePuzzlesResponse(List<GamePuzzleResponse> puzzles) {}

    public record GameRunResponse(long runId, int total) {}

    public record GameRunResultResponse(int solved, boolean passed) {}

    /** Exactly one of {@code attempt} and {@code result} is there. */
    public record GameRunStepResponse(
            OwnPuzzleTrainingController.@Nullable AttemptResponse attempt,
            int position,
            int total,
            @Nullable GameRunResultResponse result) {}
}
