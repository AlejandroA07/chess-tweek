package com.chesstweek.openings.infrastructure;

import org.springframework.stereotype.Component;

import com.chesstweek.gamereview.MoveJudge;
import com.chesstweek.gamereview.PositionAnalysis;
import com.chesstweek.openings.api.RepertoireTrainer;
import com.chesstweek.shared.chess.ExplorerPosition;

/**
 * Stockfish for the repertoire trainer, reached through the game-review module's public
 * {@link PositionAnalysis}, so the training module never depends on the engine. The saved move
 * uses the benchmarked deep node budget (owner decision, 2026-12-06: the same strength the Game
 * Review and the playthrough use); the scores shown after a mistake use the quick budget.
 */
@Component
public class TrainerEngine implements RepertoireTrainer.Engine {

    private final PositionAnalysis analysis;

    public TrainerEngine(PositionAnalysis analysis) {
        this.analysis = analysis;
    }

    @Override
    public RepertoireTrainer.Search best(ExplorerPosition position, boolean deep) {
        PositionAnalysis.Result result = analysis.bestLine(position, deep ? MoveJudge.Depth.DEEP : MoveJudge.Depth.QUICK);
        if (result.status() != PositionAnalysis.Status.READY) {
            return RepertoireTrainer.Search.failed(RepertoireTrainer.EngineStatus.valueOf(result.status().name()));
        }
        return new RepertoireTrainer.Search(
                RepertoireTrainer.EngineStatus.READY, result.moves().getFirst(), result.centipawns(), result.mate());
    }
}
