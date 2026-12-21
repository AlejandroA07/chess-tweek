package com.chesstweek.openings.application;

import java.util.List;

import com.chesstweek.openings.api.RepertoireTrainer.Engine;
import com.chesstweek.openings.api.RepertoireTrainer.EngineStatus;
import com.chesstweek.openings.api.RepertoireTrainer.Problem;
import com.chesstweek.openings.api.RepertoireTrainer.Score;
import com.chesstweek.openings.api.RepertoireTrainer.Search;
import com.chesstweek.openings.api.Repertoires;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;

/**
 * Stockfish's part in the repertoire trainer: the owner's move where the repertoire has none, and
 * its view of a mistake, with scores from the owner's side. Moved from
 * {@link RepertoireTrainerService}.
 */
final class RepertoireEngine {

    /** A mate outranks every centipawn score when two scores are compared. */
    private static final int MATE_VALUE = 100_000;

    private final Engine engine;
    private final Repertoires.Color color;

    RepertoireEngine(Engine engine, Repertoires.Color color) {
        this.engine = engine;
        this.color = color;
    }

    record Found(String uci, Problem problem) {}

    record Evaluation(Search best, Score bestScore, Score playedScore, Score expectedScore) {}

    /** Stockfish's best move for the owner here, saved only when it is legal. */
    Found bestMove(ExplorerPosition position) {
        Search search = engine.best(position, true);
        if (search.status() != EngineStatus.READY) {
            return new Found(null, problem(search.status()));
        }
        if (ExplorerLine.play(position, List.of(search.uci())).isEmpty()) {
            // Engine output is untrusted: a move that is not legal here is not saved.
            return new Found(null, Problem.ENGINE_FAILED);
        }
        return new Found(search.uci(), null);
    }

    /** Stockfish's view of a mistake: its best move here, and the played and saved moves' scores. */
    Evaluation evaluate(ExplorerPosition position, String playedUci, String expectedUci) {
        Search best = engine.best(position, true);
        if (best.status() != EngineStatus.READY) {
            return new Evaluation(null, null, null, null);
        }
        Score bestScore = ownerScore(best);
        Score playedScore = scoreAfter(position, playedUci);
        Score expectedScore = best.uci().equals(expectedUci) ? bestScore : scoreAfter(position, expectedUci);
        return new Evaluation(best, bestScore, playedScore, expectedScore);
    }

    /** The owner's score after a move: Stockfish's quick search from the position it reaches. */
    private Score scoreAfter(ExplorerPosition position, String uci) {
        ExplorerPosition after = ExplorerLine.play(position, List.of(uci)).orElseThrow().end();
        if (!after.hasLegalMove()) {
            return null;
        }
        Search search = engine.best(after, false);
        return search.status() == EngineStatus.READY ? ownerScore(search) : null;
    }

    private Score ownerScore(Search search) {
        int sign = color == Repertoires.Color.WHITE ? 1 : -1;
        return search.mate() != null
                ? new Score(null, sign * search.mate())
                : new Score(sign * search.centipawns(), null);
    }

    /** A score as one number for comparing: centipawns, or a mate beyond any centipawn score. */
    static int value(Score score) {
        if (score.mate() == null) {
            return score.centipawns();
        }
        return score.mate() > 0 ? MATE_VALUE - score.mate() : -MATE_VALUE - score.mate();
    }

    private static Problem problem(EngineStatus status) {
        return switch (status) {
            case NO_PROFILE -> Problem.ENGINE_NO_PROFILE;
            case PROFILE_OUTDATED -> Problem.ENGINE_PROFILE_OUTDATED;
            case ENGINE_BUSY -> Problem.ENGINE_BUSY;
            case ENGINE_UNAVAILABLE -> Problem.ENGINE_UNAVAILABLE;
            case READY, FAILED -> Problem.ENGINE_FAILED;
        };
    }
}
