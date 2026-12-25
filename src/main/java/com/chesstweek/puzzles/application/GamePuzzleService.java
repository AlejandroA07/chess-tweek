package com.chesstweek.puzzles.application;

import java.time.Clock;
import java.util.List;
import java.util.Optional;

import org.springframework.stereotype.Service;

import com.chesstweek.games.api.GameRef;
import com.chesstweek.games.api.SolvedGames;
import com.chesstweek.puzzles.api.GamePuzzles;
import com.chesstweek.puzzles.api.OwnPuzzleTraining;

/** A game's Own Puzzles in move order, and Test mode runs through them. */
@Service
class GamePuzzleService implements GamePuzzles {

    private final GameRunStore runs;
    private final OwnPuzzleCreation creation;
    private final OwnPuzzleTrainingService training;
    private final SolvedGames solvedGames;
    private final Clock clock = Clock.systemUTC();

    GamePuzzleService(
            GameRunStore runs,
            OwnPuzzleCreation creation,
            OwnPuzzleTrainingService training,
            SolvedGames solvedGames) {
        this.runs = runs;
        this.creation = creation;
        this.training = training;
        this.solvedGames = solvedGames;
    }

    @Override
    public List<GamePuzzle> prepare(String accountId, GameRef game) {
        if (!runs.hasPuzzles(accountId, game)) {
            creation.create(accountId, game);
        }
        return runs.puzzles(accountId, game).stream()
                .flatMap(id -> training.gamePuzzle(accountId, id).stream())
                .toList();
    }

    @Override
    public Optional<Run> startRun(String accountId, GameRef game) {
        return runs.inTransaction(() -> {
            List<Long> puzzles = runs.puzzles(accountId, game);
            return puzzles.isEmpty()
                    ? Optional.<Run>empty()
                    : Optional.of(new Run(runs.start(accountId, game, puzzles, clock.millis()), puzzles.size()));
        });
    }

    @Override
    public Optional<RunStep> next(String accountId, long runId) {
        return runs.inTransaction(() -> {
            GameRef game = runs.game(accountId, runId).orElse(null);
            List<GameRunStore.Item> items = runs.items(accountId, runId);
            // Deleting the puzzles leaves a run without items, which must not count as solved.
            if (game == null || items.isEmpty()) {
                return Optional.<RunStep>empty();
            }
            for (int index = 0; index < items.size(); index++) {
                GameRunStore.Item item = items.get(index);
                if (!item.completed()) {
                    OwnPuzzleTraining.Attempt attempt = training.startAny(accountId, item.puzzleId());
                    runs.attach(runId, item.puzzleId(), attempt.attemptId());
                    return Optional.of(new RunStep(attempt, index + 1, items.size(), null));
                }
            }
            int solved = (int) items.stream().filter(item -> !item.revealed()).count();
            boolean passed = solved == items.size();
            if (passed) {
                solvedGames.markSolved(accountId, game);
            }
            return Optional.of(new RunStep(null, items.size(), items.size(), new RunResult(solved, passed)));
        });
    }
}
