package com.chesstweek.training.internal.repertoire;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.training.internal.pgn.PgnGames;
import com.chesstweek.training.internal.persistence.RepertoireStore.StoredMove;
import com.chesstweek.training.internal.persistence.RepertoireStore.StoredRepertoire;

/**
 * A repertoire's moves by position, the positions its start reaches, and its start line. Moves
 * are kept per position, so two move orders into one position share its moves.
 */
record RepertoireGraph(
        ExplorerLine startLine,
        Map<String, List<StoredMove>> byFrom,
        List<StoredMove> all,
        Set<String> reachable) {

    static final ExplorerPosition START = ExplorerPosition.parse(PgnGames.START_FEN).orElseThrow();

    static RepertoireGraph of(ExplorerLine startLine, List<StoredMove> all) {
        var byFrom = new LinkedHashMap<String, List<StoredMove>>();
        for (StoredMove move : all) {
            byFrom.computeIfAbsent(move.positionKey(), key -> new ArrayList<>()).add(move);
        }
        return new RepertoireGraph(startLine, byFrom, all, reachable(startLine.end().key(), byFrom, null));
    }

    /** The line from the standard start to the repertoire's start. */
    static ExplorerLine startLine(StoredRepertoire repertoire) {
        List<String> moves = repertoire.startMoves().isEmpty()
                ? List.of()
                : Arrays.asList(repertoire.startMoves().split(","));
        return ExplorerLine.play(START, moves)
                .orElseThrow(() -> new IllegalStateException("Stored start moves are not legal"));
    }

    ExplorerPosition start() {
        return startLine.end();
    }

    List<StoredMove> from(String key) {
        return byFrom.getOrDefault(key, List.of());
    }

    int size() {
        return all.size();
    }

    int nextOrdinal() {
        return all.stream().mapToInt(StoredMove::ordinal).max().orElse(-1) + 1;
    }

    /**
     * The position a move from {@code parent} reaches, numbered from the path that got to
     * {@code parent}. The stored position keeps the move number of whichever move order stored
     * it first, so a transposition by a longer or shorter path would otherwise show wrong numbers.
     */
    static ExplorerPosition after(ExplorerPosition parent, StoredMove move) {
        String[] parentFields = parent.fen().split(" ");
        String[] fields = move.childFen().split(" ");
        int number = Integer.parseInt(parentFields[5]) + (parentFields[1].equals("b") ? 1 : 0);
        fields[5] = String.valueOf(number);
        return ExplorerPosition.parse(String.join(" ", fields)).orElseThrow();
    }

    /** The positions {@code start} reaches through {@code byFrom}, leaving out {@code without}. */
    static Set<String> reachable(String start, Map<String, List<StoredMove>> byFrom, StoredMove without) {
        var reached = new HashSet<String>();
        var pending = new ArrayList<String>();
        pending.add(start);
        reached.add(start);
        while (!pending.isEmpty()) {
            String key = pending.removeLast();
            for (StoredMove move : byFrom.getOrDefault(key, List.of())) {
                if (move != without && reached.add(move.childKey())) {
                    pending.add(move.childKey());
                }
            }
        }
        return reached;
    }
}
