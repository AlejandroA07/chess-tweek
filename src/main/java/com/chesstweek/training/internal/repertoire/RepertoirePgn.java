package com.chesstweek.training.internal.repertoire;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;

import io.github.wolfraam.chessgame.ChessGame;
import io.github.wolfraam.chessgame.move.Move;
import io.github.wolfraam.chessgame.notation.NotationType;

import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.training.OpeningNotes;
import com.chesstweek.training.Repertoires.Color;
import com.chesstweek.training.internal.persistence.RepertoireStore.StoredMove;
import com.chesstweek.training.internal.pgn.PgnComments;
import com.chesstweek.training.internal.pgn.PgnGames;
import com.chesstweek.training.internal.pgn.PgnTokens;

/**
 * A repertoire's PGN. {@link #parse} reads PGN text into move trees, side lines included, for an
 * import. The text is untrusted: it is bounded in size, games, moves, and nesting; comments are
 * cleaned; every move is replayed for legality, and a side line stops at its first illegal or
 * unreadable move. A game in another variant or from an unreadable position is left out.
 * {@link #write} writes a repertoire as one game with side lines and its notes as comments.
 */
final class RepertoirePgn {

    static final int MAX_GAMES = 200;
    static final int MAX_NODES = 20_000;
    static final int MAX_DEPTH = 64;
    static final String START_FEN = PgnGames.START_FEN;

    private RepertoirePgn() {}

    /** A position in a game's tree; {@code comment} is the comment on the move that reached it. */
    static final class Node {
        final ExplorerPosition position;
        String comment;
        final List<Edge> children = new ArrayList<>();

        Node(ExplorerPosition position) {
            this.position = position;
        }
    }

    record Edge(String uci, String san, Node child) {}

    /** The games read, and how many side lines stopped at an illegal or unreadable move. */
    record Parsed(List<Node> games, int illegalLines) {}

    static Parsed parse(String pgn) {
        var games = new ArrayList<Node>();
        int illegal = 0;
        int[] nodes = {0};
        for (PgnGames.Game raw : PgnGames.split(pgn)) {
            if (games.size() == MAX_GAMES || nodes[0] >= MAX_NODES) {
                break;
            }
            if (!raw.hasMovetext()) {
                continue;
            }
            Optional<GameTree> tree = tree(raw, nodes);
            if (tree.isPresent()) {
                games.add(tree.get().root());
                illegal += tree.get().illegalLines();
            }
        }
        return new Parsed(games, illegal);
    }

    private record GameTree(Node root, int illegalLines) {}

    /** Where moves attach: the node after the last move, and the node that move was played from. */
    private static final class Frame {
        Node current;
        Node beforeLast;
        boolean dead;
        String pending;

        Frame(Node current, Node beforeLast) {
            this.current = current;
            this.beforeLast = beforeLast;
        }
    }

    private static Optional<GameTree> tree(PgnGames.Game raw, int[] nodes) {
        Optional<ExplorerPosition> start = raw.start();
        if (start.isEmpty()) {
            return Optional.empty();
        }
        var root = new Node(start.get());
        var tokens = new PgnTokens(raw.movetext());
        Deque<Frame> stack = new ArrayDeque<>();
        Frame frame = new Frame(root, null);
        int illegal = 0;
        PgnTokens.Token token;
        reading:
        while ((token = tokens.next()) != null) {
            switch (token.kind()) {
                case COMMENT -> {
                    if (frame.dead) {
                        continue;
                    }
                    if (frame.beforeLast == null && !stack.isEmpty()) {
                        // A comment opening a side line belongs to the side line's first move.
                        frame.pending = PgnGames.join(frame.pending, token.text());
                    } else {
                        frame.current.comment = PgnGames.join(frame.current.comment, token.text());
                    }
                }
                case OPEN -> {
                    if (stack.size() >= MAX_DEPTH || frame.dead || frame.beforeLast == null) {
                        // Too deep, inside a stopped line, or with no move to vary: skip the side line.
                        tokens.skipSideLine();
                        continue;
                    }
                    stack.push(frame);
                    frame = new Frame(frame.beforeLast, null);
                }
                case CLOSE -> {
                    if (!stack.isEmpty()) {
                        frame = stack.pop();
                    }
                }
                case RESULT -> {
                    if (stack.isEmpty()) {
                        break reading;
                    }
                }
                case MOVE -> {
                    if (frame.dead) {
                        continue;
                    }
                    if (nodes[0] >= MAX_NODES) {
                        frame.dead = true;
                        continue;
                    }
                    Frame from = frame;
                    Optional<Edge> edge = PgnTokens.san(token.text()).flatMap(san -> play(from.current, san));
                    if (edge.isEmpty()) {
                        frame.dead = true;
                        illegal++;
                        continue;
                    }
                    Edge played = edge.get();
                    Edge existing = frame.current.children.stream()
                            .filter(child -> child.uci().equals(played.uci()))
                            .findFirst()
                            .orElse(null);
                    Node next;
                    if (existing == null) {
                        frame.current.children.add(played);
                        next = played.child();
                        nodes[0]++;
                    } else {
                        next = existing.child();
                    }
                    if (frame.pending != null) {
                        next.comment = PgnGames.join(next.comment, frame.pending);
                        frame.pending = null;
                    }
                    frame.beforeLast = frame.current;
                    frame.current = next;
                }
            }
        }
        return Optional.of(new GameTree(root, illegal));
    }

    private static Optional<Edge> play(Node from, String san) {
        try {
            var game = new ChessGame(from.position.fen());
            Move move = game.getMove(NotationType.SAN, san);
            if (move == null || !game.isLegalMove(move)) {
                return Optional.empty();
            }
            String uci = game.getNotation(NotationType.UCI, move);
            String standardSan = game.getNotation(NotationType.SAN, move);
            game.playMove(move);
            return Optional.of(new Edge(uci, standardSan, new Node(ExplorerPosition.of(game))));
        } catch (RuntimeException exception) {
            return Optional.empty();
        }
    }

    /** A comment cleaned and bounded to fit a note, or null when nothing is left. */
    static String noteText(String comment) {
        return PgnComments.clean(comment, OpeningNotes.MAX_TEXT_LENGTH);
    }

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
