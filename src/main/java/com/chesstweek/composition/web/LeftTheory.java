package com.chesstweek.composition.web;

import java.util.List;
import java.util.Objects;
import java.util.function.Function;

import com.chesstweek.gamereview.GameReviews;
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.training.OpeningExplorer;

/**
 * Finds the first own move that left known theory, by the Lichess rule: the first of the owner's
 * first {@value #MAX_OWN_MOVES} moves with at most one Lichess Masters game. Each position is asked
 * once, in game order, and the search stops at the first such move or the first failed answer.
 */
final class LeftTheory {

    static final int MAX_OWN_MOVES = 15;
    /** A move played in at most this many Masters games has left theory. */
    static final long MAX_GAMES_OUT_OF_THEORY = 1;
    static final int MAIN_MOVES = 3;

    private LeftTheory() {}

    sealed interface Outcome {}

    /** Every checked own move was played in at least two Masters games. */
    record StayedInTheory(int checkedMoves, boolean stale) implements Outcome {}

    /**
     * {@code playedGames} is null when the move is not among the moves the explorer listed, which
     * are only the most played ones. {@code opponentLeftFirst} is true when the position before the
     * move already had at most one Masters game, so the opponent's previous move left theory.
     */
    record Left(
            int ply,
            String san,
            String uci,
            String fenBefore,
            Long playedGames,
            long positionGames,
            boolean opponentLeftFirst,
            List<MainMove> mainMoves,
            int checkedMoves,
            boolean stale) implements Outcome {

        Left {
            mainMoves = List.copyOf(mainMoves);
        }
    }

    record MainMove(String uci, String san, long games) {}

    /** A Masters answer that was not a success; the search stopped there. */
    record Failed(OpeningExplorer.Answer answer) implements Outcome {}

    /** {@code ownerColor} is "white" or "black"; {@code masters} answers one position. */
    static Outcome search(
            String ownerColor,
            String initialFen,
            List<GameReviews.Ply> plies,
            Function<ExplorerPosition, OpeningExplorer.Answer> masters) {
        Objects.requireNonNull(ownerColor);
        int checked = 0;
        boolean stale = false;
        for (GameReviews.Ply ply : plies) {
            if (!ownerColor.equals(ply.color())) {
                continue;
            }
            if (checked == MAX_OWN_MOVES) {
                break;
            }
            String fenBefore = ply.ply() == 1 ? initialFen : plies.get(ply.ply() - 2).fen();
            ExplorerPosition before = ExplorerPosition.parse(fenBefore)
                    .orElseThrow(() -> new IllegalStateException("A stored position is not valid"));
            OpeningExplorer.Answer answer = masters.apply(before);
            if (answer.status() != OpeningExplorer.Answer.Status.SUCCESS) {
                return new Failed(answer);
            }
            checked++;
            OpeningExplorer.Statistics statistics = answer.statistics();
            stale |= statistics.stale();
            Long played = playedGames(statistics.moves(), ply);
            if (played == null || played <= MAX_GAMES_OUT_OF_THEORY) {
                long positionGames = games(statistics.results());
                return new Left(
                        ply.ply(),
                        ply.san(),
                        ply.uci(),
                        before.fen(),
                        played,
                        positionGames,
                        ply.ply() > 1 && positionGames <= MAX_GAMES_OUT_OF_THEORY,
                        statistics.moves().stream()
                                .filter(move -> games(move.results()) > 0)
                                .limit(MAIN_MOVES)
                                .map(move -> new MainMove(move.uci(), move.san(), games(move.results())))
                                .toList(),
                        checked,
                        stale);
            }
        }
        return new StayedInTheory(checked, stale);
    }

    /**
     * The Masters games of the played move. Lichess lists only the most played moves, so a move
     * missing from a full list has an unknown count (null); missing from a shorter list, it has none.
     */
    private static Long playedGames(List<OpeningExplorer.NextMove> moves, GameReviews.Ply ply) {
        for (OpeningExplorer.NextMove move : moves) {
            if (sameMove(move, ply)) {
                return games(move.results());
            }
        }
        return moves.size() >= OpeningExplorer.LISTED_MOVES ? null : 0L;
    }

    /** Lichess may write castling as the king taking its rook, so SAN decides when UCI differs. */
    private static boolean sameMove(OpeningExplorer.NextMove move, GameReviews.Ply ply) {
        return move.uci().equals(ply.uci()) || bareSan(move.san()).equals(bareSan(ply.san()));
    }

    private static String bareSan(String san) {
        return san.replaceAll("[+#!?]+$", "");
    }

    private static long games(OpeningExplorer.Results results) {
        return results.white() + results.draws() + results.black();
    }
}
