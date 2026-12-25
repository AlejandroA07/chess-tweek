package com.chesstweek.openings.web;

import java.util.List;
import java.util.function.Function;

import com.chesstweek.games.api.GameReviews;
import com.chesstweek.openings.api.OpeningExplorer;
import com.chesstweek.shared.chess.ExplorerPosition;

/**
 * Finds the first move of the game, by either side, that left known theory. Against the Masters
 * database that is, by the Lichess rule, a move with at most one game; against Lichess games it is
 * a rarely played one ({@link #RARE}). Only the first {@value #MAX_PLIES} plies (15 moves
 * each) are checked. Each position is asked once, in game order, and the search stops at the first
 * such move or the first failed answer.
 */
final class LeftTheory {

    static final int MAX_PLIES = 30;
    /** A move played in at most this many Masters games has left theory. */
    static final long MAX_GAMES_OUT_OF_THEORY = 1;
    static final int MAIN_MOVES = 3;
    /** A Lichess move played in fewer games than this has left theory, however few reached the position. */
    static final long MIN_LICHESS_GAMES = 100;
    /** A Lichess move played in less than one in this many of the position's games has left theory. */
    static final long LICHESS_SHARE = 100;

    static final Rule MASTERS = (played, position) -> played == null || played <= MAX_GAMES_OUT_OF_THEORY;
    /** Lichess has games for nearly any opening move, so there a move needs a real share of them. */
    static final Rule RARE = (played, position) ->
            played == null || played < MIN_LICHESS_GAMES || played * LICHESS_SHARE < position;

    private LeftTheory() {}

    /** Whether a move has left theory; {@code playedGames} is null when it is not among the listed ones. */
    interface Rule {
        boolean left(Long playedGames, long positionGames);
    }

    sealed interface Outcome {}

    /** Every checked move is theory by the rule. */
    record StayedInTheory(int checkedPlies, boolean stale) implements Outcome {}

    /**
     * {@code playedGames} is null when the move is not among the moves the explorer listed, which
     * are only the most played ones. {@code positionGames} counts the games that reached the
     * position before the move, and {@code mainMoves} are the most played moves there.
     */
    record Left(
            int ply,
            String color,
            String san,
            String uci,
            String fenBefore,
            Long playedGames,
            long positionGames,
            List<MainMove> mainMoves,
            int checkedPlies,
            boolean stale) implements Outcome {

        Left {
            mainMoves = List.copyOf(mainMoves);
        }
    }

    record MainMove(String uci, String san, long games) {}

    /** An explorer answer that was not a success; the search stopped there. */
    record Failed(OpeningExplorer.Answer answer) implements Outcome {}

    /** {@code explorer} answers one position. */
    static Outcome search(
            String initialFen,
            List<GameReviews.Ply> plies,
            Function<ExplorerPosition, OpeningExplorer.Answer> explorer,
            Rule rule) {
        int checked = 0;
        boolean stale = false;
        for (GameReviews.Ply ply : plies) {
            if (checked == MAX_PLIES) {
                break;
            }
            String fenBefore = ply.ply() == 1 ? initialFen : plies.get(ply.ply() - 2).fen();
            ExplorerPosition before = ExplorerPosition.parse(fenBefore)
                    .orElseThrow(() -> new IllegalStateException("A stored position is not valid"));
            OpeningExplorer.Answer answer = explorer.apply(before);
            if (answer.status() != OpeningExplorer.Answer.Status.SUCCESS) {
                return new Failed(answer);
            }
            checked++;
            OpeningExplorer.Statistics statistics = answer.statistics();
            stale |= statistics.stale();
            Long played = playedGames(statistics.moves(), ply);
            if (rule.left(played, games(statistics.results()))) {
                return new Left(
                        ply.ply(),
                        ply.color(),
                        ply.san(),
                        ply.uci(),
                        before.fen(),
                        played,
                        games(statistics.results()),
                        statistics.moves().stream()
                                .filter(move -> games(move.results()) > 0 && !sameMove(move, ply))
                                .limit(MAIN_MOVES)
                                .map(move -> new MainMove(standardUci(move.uci(), move.san()), move.san(),
                                        games(move.results())))
                                .toList(),
                        checked,
                        stale);
            }
        }
        return new StayedInTheory(checked, stale);
    }

    /**
     * The games of the played move. Lichess lists only the most played moves, so a move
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

    /** Castling as the king's own two-square move, so the board can draw its arrow. */
    static String standardUci(String uci, String san) {
        String bare = bareSan(san);
        if (!bare.equals("O-O") && !bare.equals("O-O-O")) {
            return uci;
        }
        char rank = uci.charAt(1);
        return "e" + rank + (bare.equals("O-O") ? "g" : "c") + rank;
    }

    private static String bareSan(String san) {
        return san.replaceAll("[+#!?]+$", "");
    }

    private static long games(OpeningExplorer.Results results) {
        return results.white() + results.draws() + results.black();
    }
}
