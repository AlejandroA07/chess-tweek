package com.chesstweek.training.internal.repertoire;

import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;

import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.training.Repertoires.Color;
import com.chesstweek.training.internal.persistence.RepertoireStore.StoredMove;
import com.chesstweek.training.internal.pgn.PgnGames;

/**
 * Writes a repertoire as one PGN game, side lines included, with its notes as comments.
 */
final class RepertoirePgn {

    static final String START_FEN = PgnGames.START_FEN;

    private RepertoirePgn() {}

    /**
     * The repertoire as one PGN game: the start moves, then from each position the main move, its
     * alternatives in brackets, and on. A position reached again by another move order is written
     * once. {@code note} gives a position's visible note, written as a comment.
     */
    static String write(
            String name, Color color, RepertoireGraph graph, Function<ExplorerPosition, Optional<String>> note) {
        return new Writer(graph, note).write(name, color);
    }

    private static final class Writer {

        private final RepertoireGraph graph;
        private final Function<ExplorerPosition, Optional<String>> note;
        private final StringBuilder out = new StringBuilder();
        private final Set<String> written = new HashSet<>();
        private final Set<String> commented = new HashSet<>();

        Writer(RepertoireGraph graph, Function<ExplorerPosition, Optional<String>> note) {
            this.graph = graph;
            this.note = note;
        }

        String write(String name, Color color) {
            out.append("[Event \"").append(header(name)).append("\"]\n");
            out.append("[Site \"Chess Tweek\"]\n");
            out.append("[Date \"????.??.??\"]\n");
            out.append("[Round \"-\"]\n");
            out.append("[White \"").append(color == Color.WHITE ? "Repertoire" : "?").append("\"]\n");
            out.append("[Black \"").append(color == Color.BLACK ? "Repertoire" : "?").append("\"]\n");
            out.append("[Result \"*\"]\n\n");
            ExplorerPosition position = ExplorerPosition.parse(START_FEN).orElseThrow();
            comment(position);
            boolean needNumber = true;
            // The start moves lead from the standard start, so the PGN needs no FEN header.
            for (ExplorerLine.Step step : graph.startLine().steps()) {
                move(position, step.san(), needNumber);
                position = step.position();
                needNumber = comment(position);
            }
            line(position, needNumber);
            separate();
            out.append("*\n");
            return out.toString();
        }

        /** Writes the moves from a position: the main move, its alternatives in brackets, then on. */
        private void line(ExplorerPosition position, boolean needNumber) {
            if (!written.add(position.key())) {
                return;
            }
            List<StoredMove> moves = graph.from(position.key());
            if (moves.isEmpty()) {
                return;
            }
            StoredMove main = moves.getFirst();
            move(position, main.san(), needNumber);
            ExplorerPosition mainChild = RepertoireGraph.after(position, main);
            boolean commentedMain = comment(mainChild);
            for (StoredMove alternative : moves.subList(1, moves.size())) {
                separate();
                out.append('(');
                move(position, alternative.san(), true);
                ExplorerPosition child = RepertoireGraph.after(position, alternative);
                line(child, comment(child));
                out.append(')');
            }
            line(mainChild, commentedMain || moves.size() > 1);
        }

        private void move(ExplorerPosition position, String san, boolean needNumber) {
            String[] fields = position.fen().split(" ");
            separate();
            if (fields[1].equals("w")) {
                out.append(fields[5]).append(". ");
            } else if (needNumber) {
                out.append(fields[5]).append("... ");
            }
            out.append(san);
        }

        /** A space before the next token, except at a line start or just inside a bracket. */
        private void separate() {
            char last = out.isEmpty() ? '\n' : out.charAt(out.length() - 1);
            if (last != '\n' && last != '(') {
                out.append(' ');
            }
        }

        /** Writes the note at a position as a comment, once; true when one was written. */
        private boolean comment(ExplorerPosition position) {
            if (written.contains(position.key()) || !commented.add(position.key())) {
                return false;
            }
            Optional<String> text = note.apply(position);
            if (text.isEmpty()) {
                return false;
            }
            // PGN comments cannot hold a closing brace.
            separate();
            out.append('{').append(text.get().replace('}', ')').replace('{', '(')).append('}');
            return true;
        }

        private static String header(String value) {
            return value.replace("\\", "\\\\").replace("\"", "\\\"");
        }
    }
}
