package com.chesstweek.openings.application;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.random.RandomGenerator;

import io.github.wolfraam.chessgame.ChessGame;
import io.github.wolfraam.chessgame.move.Move;
import io.github.wolfraam.chessgame.notation.NotationType;

import com.chesstweek.openings.api.OpeningExplorer;
import com.chesstweek.openings.api.Repertoires;
import com.chesstweek.openings.application.RepertoireStore.StoredRepertoire;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;

import static com.chesstweek.openings.api.RepertoireTrainer.OPPONENT_REPLIES;

/**
 * How the repertoire trainer picks moves without the engine: the owner's fixed opening moves, and
 * the other side's reply from the stored lines or from Lichess. Moved from
 * {@link RepertoireTrainerService}.
 */
final class RepertoireMoves {

    private RepertoireMoves() {
    }

    /** The owner's fixed move for this turn, when the repertoire has one and it is legal here. */
    static Optional<String> fixedMove(
            StoredRepertoire repertoire, ExplorerLine startLine, ExplorerPosition position, List<String> line) {
        List<String> fixed = repertoire.fixedMoves().isEmpty()
                ? List.of() : Arrays.asList(repertoire.fixedMoves().split(","));
        int plies = startLine.steps().size() + line.size();
        // The owner's moves before this one: White moves on even plies, Black on odd ones.
        int ownMovesBefore = repertoire.color() == Repertoires.Color.WHITE ? (plies + 1) / 2 : plies / 2;
        if (ownMovesBefore >= fixed.size()) {
            return Optional.empty();
        }
        try {
            var game = new ChessGame(position.fen());
            Move move = game.getMove(NotationType.SAN, fixed.get(ownMovesBefore));
            return move != null && game.isLegalMove(move)
                    ? Optional.of(game.getNotation(NotationType.UCI, move)) : Optional.empty();
        } catch (RuntimeException notLegalHere) {
            return Optional.empty();
        }
    }

    /**
     * Without Lichess, the other side's reply is one the repertoire already holds from this
     * position, chosen at random; none means the stored line ends here.
     */
    static Optional<ExplorerLine.Step> storedReply(
            ExplorerPosition position, RepertoireGraph graph, RandomGenerator random) {
        List<ExplorerLine.Step> stored = graph.from(position.key()).stream()
                .flatMap(move -> ExplorerLine.play(position, List.of(move.uci())).stream())
                .map(line -> line.steps().getFirst())
                .toList();
        return stored.isEmpty() ? Optional.empty() : Optional.of(stored.get(random.nextInt(stored.size())));
    }

    /** One of the most played replies that reach the target, at random by how often each is played. */
    static Optional<ExplorerLine.Step> chooseReply(
            StoredRepertoire repertoire,
            ExplorerPosition position,
            OpeningExplorer.Statistics statistics,
            RandomGenerator random) {
        if (games(statistics.results()) < repertoire.coverageTarget()) {
            return Optional.empty();
        }
        var candidates = new ArrayList<ExplorerLine.Step>();
        var weights = new ArrayList<Long>();
        statistics.moves().stream()
                .sorted(Comparator.comparingLong((OpeningExplorer.NextMove move) -> games(move.results())).reversed())
                .filter(move -> games(move.results()) >= repertoire.coverageTarget())
                .limit(OPPONENT_REPLIES)
                .forEach(move -> ExplorerLine.play(position, List.of(move.uci())).ifPresent(line -> {
                    candidates.add(line.steps().getFirst());
                    weights.add(games(move.results()));
                }));
        if (candidates.isEmpty()) {
            return Optional.empty();
        }
        long total = weights.stream().mapToLong(Long::longValue).sum();
        long pick = random.nextLong(total);
        for (int i = 0; i < candidates.size(); i++) {
            pick -= weights.get(i);
            if (pick < 0) {
                return Optional.of(candidates.get(i));
            }
        }
        return Optional.of(candidates.getLast());
    }

    private static long games(OpeningExplorer.Results results) {
        return results.white() + results.draws() + results.black();
    }
}
