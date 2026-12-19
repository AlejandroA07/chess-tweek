package com.chesstweek.openings.web;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;

import com.chesstweek.openings.api.OpeningExplorer;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;

/**
 * The main line of a variation: from its position, the most played Lichess Masters move, again
 * and again, while that move is still theory (played in at least {@value #MIN_GAMES} Masters
 * games, the opposite of the left-theory rule), to theory's real end (owner decision, 2026-11-30).
 * Two safety stops keep it finite: a repeated position, where a drawn main line would otherwise
 * cycle forever, and {@value #MAX_PLIES} moves, the longest line the explorer holds. Each position
 * is asked once, through the cached explorer.
 */
final class StudyMainLine {

    static final int MAX_PLIES = ExplorerLine.MAX_MOVES;
    static final long MIN_GAMES = 2;
    /** The most Masters games of the variation that are listed. */
    static final int GAMES = 10;

    private StudyMainLine() {}

    enum Ending {
        /** No Masters move from the last position was played in at least two games. */
        LEFT_THEORY,
        /** The main line returned to a position it had reached, as in a draw by repetition. */
        REPETITION,
        /** The walk reached {@value #MAX_PLIES} moves, a safety stop. */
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
        return walk(start, masters, MAX_PLIES);
    }

    /** {@code maxPlies} is the safety stop; tests use a small one. */
    static Outcome walk(
            ExplorerPosition start, Function<ExplorerPosition, OpeningExplorer.Answer> masters, int maxPlies) {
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
        Set<String> seen = new HashSet<>(Set.of(start.key()));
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
            if (!seen.add(position.key())) {
                ending = Ending.REPETITION;
                break;
            }
            if (steps.size() == maxPlies) {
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
