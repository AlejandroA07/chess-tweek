package com.chesstweek.training.internal.repertoire;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import io.github.wolfraam.chessgame.ChessGame;
import io.github.wolfraam.chessgame.move.Move;
import io.github.wolfraam.chessgame.notation.NotationType;

import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.training.OpeningNotes;
import com.chesstweek.training.internal.studies.PgnComments;

/**
 * Reads PGN text into move trees, side lines included, for a repertoire import. The text is
 * untrusted: it is bounded in size, games, moves, and nesting; comments are cleaned; every move is
 * replayed for legality, and a side line stops at its first illegal or unreadable move. A game in
 * another variant or from an unreadable position is left out.
 */
final class RepertoirePgn {

    static final int MAX_GAMES = 200;
    static final int MAX_NODES = 20_000;
    static final int MAX_DEPTH = 64;
    static final String START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    private static final Pattern HEADER = Pattern.compile("^\\[([A-Za-z0-9_]{1,40}) \"((?:[^\"\\\\]|\\\\.){0,2000})\"\\]\\s*$");
    private static final Pattern SAN = Pattern.compile(
            "(O-O(-O)?|0-0(-0)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](=?[QRBN])?)[+#]?[!?]{0,2}");
    private static final Pattern NUMBERED = Pattern.compile("\\d{1,4}\\.+(.*)");
    private static final Pattern RESULT = Pattern.compile("1-0|0-1|1/2-1/2|\\*");
    private static final Pattern NAG = Pattern.compile("\\$\\d{1,3}");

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
        for (RawGame raw : games(pgn)) {
            if (games.size() == MAX_GAMES || nodes[0] >= MAX_NODES) {
                break;
            }
            Optional<GameTree> tree = tree(raw, nodes);
            if (tree.isPresent()) {
                games.add(tree.get().root());
                illegal += tree.get().illegalLines();
            }
        }
        return new Parsed(games, illegal);
    }

    private record RawGame(Map<String, String> headers, String movetext) {}

    private record GameTree(Node root, int illegalLines) {}

    /** Splits the text into games. A header line starts a new game only outside a comment. */
    private static List<RawGame> games(String pgn) {
        var games = new ArrayList<RawGame>();
        Map<String, String> headers = new HashMap<>();
        var movetext = new StringBuilder();
        boolean inComment = false;
        for (String raw : pgn.replace("\r", "").split("\n", -1)) {
            String line = raw.strip();
            Matcher header = inComment ? null : HEADER.matcher(line);
            if (header != null && header.matches()) {
                if (!movetext.toString().isBlank()) {
                    games.add(new RawGame(headers, movetext.toString()));
                    headers = new HashMap<>();
                    movetext.setLength(0);
                }
                headers.putIfAbsent(header.group(1), header.group(2).replace("\\\"", "\"").replace("\\\\", "\\"));
                continue;
            }
            movetext.append(raw).append('\n');
            for (int i = 0; i < raw.length(); i++) {
                char c = raw.charAt(i);
                if (!inComment && c == ';') {
                    break;
                }
                if (c == '{') {
                    inComment = true;
                } else if (c == '}') {
                    inComment = false;
                }
            }
        }
        if (!movetext.toString().isBlank()) {
            games.add(new RawGame(headers, movetext.toString()));
        }
        return games;
    }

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

    private static Optional<GameTree> tree(RawGame raw, int[] nodes) {
        String variant = raw.headers().get("Variant");
        if (variant != null && !variant.equalsIgnoreCase("standard") && !variant.equalsIgnoreCase("from position")) {
            return Optional.empty();
        }
        String fen = raw.headers().get("FEN");
        Optional<ExplorerPosition> start = ExplorerPosition.parse(fen == null ? START_FEN : fen);
        if (start.isEmpty()) {
            return Optional.empty();
        }
        var root = new Node(start.get());
        String text = raw.movetext();
        Deque<Frame> stack = new ArrayDeque<>();
        Frame frame = new Frame(root, null);
        int illegal = 0;
        int i = 0;
        while (i < text.length()) {
            char c = text.charAt(i);
            if (c == '{') {
                int end = text.indexOf('}', i + 1);
                String comment = text.substring(i + 1, end < 0 ? text.length() : end);
                i = end < 0 ? text.length() : end + 1;
                if (!frame.dead) {
                    if (frame.beforeLast == null && !stack.isEmpty()) {
                        // A comment opening a side line belongs to the side line's first move.
                        frame.pending = join(frame.pending, comment);
                    } else {
                        frame.current.comment = join(frame.current.comment, comment);
                    }
                }
                continue;
            }
            if (c == '(') {
                i++;
                if (stack.size() >= MAX_DEPTH || frame.dead || frame.beforeLast == null) {
                    // Too deep, inside a stopped line, or with no move to vary: skip the side line.
                    i = skipVariation(text, i);
                    continue;
                }
                stack.push(frame);
                frame = new Frame(frame.beforeLast, null);
                continue;
            }
            if (c == ')') {
                i++;
                if (!stack.isEmpty()) {
                    frame = stack.pop();
                }
                continue;
            }
            if (c == ';') {
                int end = text.indexOf('\n', i);
                i = end < 0 ? text.length() : end + 1;
                continue;
            }
            if (Character.isWhitespace(c)) {
                i++;
                continue;
            }
            int end = i;
            while (end < text.length() && "{}();".indexOf(text.charAt(end)) < 0
                    && !Character.isWhitespace(text.charAt(end))) {
                end++;
            }
            String token = text.substring(i, end);
            i = end;
            if (frame.dead || NAG.matcher(token).matches()) {
                continue;
            }
            Matcher numbered = NUMBERED.matcher(token);
            if (numbered.matches()) {
                token = numbered.group(1);
                if (token.isEmpty()) {
                    continue;
                }
            }
            if (RESULT.matcher(token).matches()) {
                if (stack.isEmpty()) {
                    break;
                }
                continue;
            }
            if (nodes[0] >= MAX_NODES) {
                frame.dead = true;
                continue;
            }
            Optional<Edge> edge = SAN.matcher(token).matches() ? play(frame.current, token) : Optional.empty();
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
                next.comment = join(next.comment, frame.pending);
                frame.pending = null;
            }
            frame.beforeLast = frame.current;
            frame.current = next;
        }
        return Optional.of(new GameTree(root, illegal));
    }

    /** The index just after the side line that opened before {@code from}, nested lines included. */
    private static int skipVariation(String text, int from) {
        int depth = 1;
        int i = from;
        while (i < text.length() && depth > 0) {
            char c = text.charAt(i);
            if (c == '{') {
                int end = text.indexOf('}', i + 1);
                i = end < 0 ? text.length() : end + 1;
                continue;
            }
            if (c == '(') {
                depth++;
            } else if (c == ')') {
                depth--;
            }
            i++;
        }
        return i;
    }

    private static Optional<Edge> play(Node from, String token) {
        String san = token.replaceAll("[!?]+$", "").replace("0-0-0", "O-O-O").replace("0-0", "O-O");
        san = san.replaceAll("([a-h][18])([QRBN])", "$1=$2");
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

    private static String join(String first, String second) {
        return first == null ? second : first + "\n\n" + second;
    }

    /** A comment cleaned and bounded to fit a note, or null when nothing is left. */
    static String noteText(String comment) {
        return PgnComments.clean(comment, OpeningNotes.MAX_TEXT_LENGTH);
    }
}
