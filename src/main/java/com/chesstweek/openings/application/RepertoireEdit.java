package com.chesstweek.openings.application;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import com.chesstweek.openings.api.Repertoires.Color;
import com.chesstweek.openings.api.Repertoires.RepertoireException;
import com.chesstweek.openings.api.Repertoires.RepertoireException.Reason;
import com.chesstweek.openings.api.Repertoires;
import com.chesstweek.openings.application.RepertoireStore.StoredMove;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;

/**
 * What saving a line or deleting a move changes in a repertoire's moves
 * (docs/specs/my-repertoires.md): the moves to add and those to remove, which include every move
 * the start no longer reaches.
 */
record RepertoireEdit(List<StoredMove> added, List<StoredMove> removed) {

    /** Saves a line from {@code start}; see {@link Repertoires#addLine}. */
    static RepertoireEdit addLine(
            Color color, ExplorerPosition start, List<StoredMove> stored, List<String> line, boolean replace) {
        ExplorerLine played = play(start, line);
        var moves = new ArrayList<>(stored);
        // The line's own moves of the owner's colour: a line that comes back to a position plays the same move there.
        Map<String, String> own = new HashMap<>();
        int ordinal = stored.stream().mapToInt(StoredMove::ordinal).max().orElse(-1) + 1;
        ExplorerPosition position = start;
        for (ExplorerLine.Step step : played.steps()) {
            String from = position.key();
            List<StoredMove> here = moves.stream().filter(move -> move.positionKey().equals(from)).toList();
            if (position.whiteToMove() == (color == Color.WHITE)) {
                String earlier = own.putIfAbsent(from, step.uci());
                boolean other = here.stream().anyMatch(move -> !move.uci().equals(step.uci()));
                if (earlier != null && !earlier.equals(step.uci()) || other && !replace) {
                    throw new RepertoireException(Reason.MOVE_CONFLICT);
                }
                if (other) {
                    moves.removeAll(here);
                    here = List.of();
                }
            }
            if (here.stream().noneMatch(move -> move.uci().equals(step.uci()))) {
                moves.add(new StoredMove(
                        from, step.uci(), step.san(), step.position().key(), step.position().fen(), ordinal++));
            }
            position = step.position();
        }
        RepertoireEdit edit = between(start, stored, moves);
        if (!edit.added().isEmpty() && stored.size() + edit.added().size() - edit.removed().size() > Repertoires.MAX_MOVES) {
            throw new RepertoireException(Reason.TOO_MANY_MOVES);
        }
        return edit;
    }

    /** Deletes the last move of a line from {@code start}; nothing changes when it is not saved. */
    static RepertoireEdit removeMove(ExplorerPosition start, List<StoredMove> stored, List<String> line) {
        ExplorerPosition from = play(start, line.subList(0, line.size() - 1)).end();
        String uci = play(from, List.of(line.getLast())).steps().getFirst().uci();
        var moves = new ArrayList<>(stored);
        moves.removeIf(move -> move.positionKey().equals(from.key()) && move.uci().equals(uci));
        return between(start, stored, moves);
    }

    private static ExplorerLine play(ExplorerPosition from, List<String> line) {
        return ExplorerLine.play(from, line).orElseThrow(() -> new RepertoireException(Reason.ILLEGAL_MOVE));
    }

    private static RepertoireEdit between(ExplorerPosition start, List<StoredMove> before, List<StoredMove> after) {
        Map<String, List<StoredMove>> byFrom = new HashMap<>();
        for (StoredMove move : after) {
            byFrom.computeIfAbsent(move.positionKey(), key -> new ArrayList<>()).add(move);
        }
        Set<String> reached = RepertoireGraph.reachable(start.key(), byFrom, null);
        Set<StoredMove> old = Set.copyOf(before);
        Set<StoredMove> kept = new HashSet<>(after);
        kept.removeIf(move -> !reached.contains(move.positionKey()));
        return new RepertoireEdit(
                after.stream().filter(move -> kept.contains(move) && !old.contains(move)).toList(),
                before.stream().filter(move -> !kept.contains(move)).toList());
    }
}
