package com.chesstweek.composition.web;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.function.Function;

import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.training.OpeningExplorer;

/**
 * The main line of a variation: from its position, the most played Lichess Masters move, again
 * and again, while that move is still theory (played in at least {@value #MIN_GAMES} Masters
 * games, the opposite of the left-theory rule). It stops after {@value #MAX_PLIES} moves. Each
 * position is asked once, through the cached explorer, so one walk makes at most
 * {@value #MAX_PLIES} requests.
 */
final class StudyMainLine {

    static final int MAX_PLIES = 20;
    static final long MIN_GAMES = 2;
    /** The most Masters games of the variation that are listed. */
    static final int GAMES = 10;

    private StudyMainLine() {}

    enum Ending {
        /** No Masters move from the last position was played in at least two games. */
        LEFT_THEORY,
        /** The walk reached {@value #MAX_PLIES} moves. */
        PLY_LIMIT,
        /** Lichess failed after the first position; the steps so far are kept. */
        INTERRUPTED
    }

    record Step(String uci, String san, String fen, long games) {}

    /**
     * {@code positionGames} and {@code games} belong to the variation's own position;
     * {@code opening} is the deepest named opening the walk saw.
     */
    record Walk(
            long positionGames,
            OpeningExplorer.Opening opening,
            List<Step> steps,
            Ending ending,
            List<OpeningExplorer.TopGame> games,
            boolean stale) {

        Walk {
            steps = List.copyOf(steps);
            games = List.copyOf(games);
        }
    }

    sealed interface Outcome {}

    record Walked(Walk walk) implements Outcome {}

    /** The variation's own position could not be asked. */
    record Failed(OpeningExplorer.Answer answer) implements Outcome {}

    static Outcome walk(ExplorerPosition start, Function<ExplorerPosition, OpeningExplorer.Answer> masters) {
        OpeningExplorer.Answer first = masters.apply(start);
        if (first.status() != OpeningExplorer.Answer.Status.SUCCESS) {
            return new Failed(first);
        }
        OpeningExplorer.Statistics statistics = first.statistics();
        long positionGames = games(statistics.results());
        List<OpeningExplorer.TopGame> topGames = statistics.topGames().stream().limit(GAMES).toList();
        OpeningExplorer.Opening opening = statistics.opening();
        boolean stale = statistics.stale();
        var steps = new ArrayList<Step>();
        ExplorerPosition position = start;
        Ending ending;
        while (true) {
            Optional<OpeningExplorer.NextMove> main = statistics.moves().stream()
                    .filter(move -> games(move.results()) >= MIN_GAMES)
                    .max(Comparator.comparingLong(move -> games(move.results())));
            ExplorerPosition from = position;
            Optional<ExplorerLine> played = main.flatMap(move -> ExplorerLine.play(from, List.of(move.uci())));
            if (played.isEmpty()) {
                ending = Ending.LEFT_THEORY;
                break;
            }
            ExplorerLine.Step step = played.get().steps().getFirst();
            steps.add(new Step(step.uci(), step.san(), step.position().fen(), games(main.get().results())));
            position = step.position();
            if (steps.size() == MAX_PLIES) {
                ending = Ending.PLY_LIMIT;
                break;
            }
            OpeningExplorer.Answer next = masters.apply(position);
            if (next.status() != OpeningExplorer.Answer.Status.SUCCESS) {
                ending = Ending.INTERRUPTED;
                break;
            }
            statistics = next.statistics();
            stale |= statistics.stale();
            if (statistics.opening() != null) {
                opening = statistics.opening();
            }
        }
        return new Walked(new Walk(positionGames, opening, steps, ending, topGames, stale));
    }

    private static long games(OpeningExplorer.Results results) {
        return results.white() + results.draws() + results.black();
    }
}
