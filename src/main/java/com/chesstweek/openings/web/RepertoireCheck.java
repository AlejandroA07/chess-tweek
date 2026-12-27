package com.chesstweek.openings.web;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import com.chesstweek.games.api.GameReviews;
import com.chesstweek.openings.api.Repertoires;
import com.chesstweek.shared.chess.ExplorerPosition;

/**
 * Where a game left the owner's repertoires (docs/specs/game-test-mode.md, decision 12): at the last
 * position a repertoire has a move for, whatever the move order that reached it. The move played
 * there was either not prepared or the end of the prepared line. Of several repertoires, the one
 * that was followed furthest counts.
 */
final class RepertoireCheck {

    /** Prepared lines are openings; later positions are not looked at. */
    static final int MAX_PLIES = 60;

    private RepertoireCheck() {}

    /**
     * {@code ply} is the move that was not prepared, with the {@code prepared} moves of its
     * position; or, when {@code lineEnded}, the last prepared move, with nothing prepared after it.
     */
    record Departure(long repertoireId, String name, boolean lineEnded, GameReviews.Ply ply,
            List<Repertoires.Move> prepared) {

        Departure {
            prepared = List.copyOf(prepared);
        }
    }

    static Optional<Departure> of(
            String initialFen, List<GameReviews.Ply> plies, List<Repertoires.Detail> repertoires) {
        List<String> positions = new ArrayList<>();
        for (int index = 0; index < Math.min(plies.size(), MAX_PLIES); index++) {
            positions.add(position(index == 0 ? initialFen : plies.get(index - 1).fen()));
        }
        Departure furthest = null;
        for (Repertoires.Detail repertoire : repertoires) {
            Departure departure = departure(repertoire, plies, positions);
            if (departure != null && (furthest == null || departure.ply().ply() > furthest.ply().ply())) {
                furthest = departure;
            }
        }
        return Optional.ofNullable(furthest);
    }

    private static Departure departure(
            Repertoires.Detail repertoire, List<GameReviews.Ply> plies, List<String> positions) {
        Map<String, List<Repertoires.Move>> prepared = new HashMap<>();
        for (Repertoires.Move move : repertoire.moves()) {
            prepared.computeIfAbsent(position(move.fromFen()), from -> new ArrayList<>()).add(move);
        }
        Departure latest = null;
        for (int index = 0; index < positions.size(); index++) {
            GameReviews.Ply played = plies.get(index);
            List<Repertoires.Move> moves = prepared.get(positions.get(index));
            if (moves == null) {
                continue;
            }
            // A later prepared position means the game came back by another move order.
            latest = moves.stream().anyMatch(move -> move.uci().equals(played.uci()))
                    ? result(repertoire, true, played, List.of())
                    : result(repertoire, false, played, moves);
        }
        return latest;
    }

    private static Departure result(
            Repertoires.Detail repertoire, boolean lineEnded, GameReviews.Ply ply, List<Repertoires.Move> prepared) {
        return new Departure(repertoire.summary().id(), repertoire.summary().label(), lineEnded, ply, prepared);
    }

    /** The position without its move counters, so another move order reaches the same one. */
    private static String position(String fen) {
        return ExplorerPosition.parse(fen)
                .orElseThrow(() -> new IllegalStateException("A stored position is not valid"))
                .key();
    }
}
