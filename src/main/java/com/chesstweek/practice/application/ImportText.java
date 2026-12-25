package com.chesstweek.practice.application;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;

import org.jspecify.annotations.Nullable;

import io.github.wolfraam.chessgame.ChessGame;
import io.github.wolfraam.chessgame.move.Move;
import io.github.wolfraam.chessgame.notation.NotationType;

import com.chesstweek.practice.api.Imports;
import com.chesstweek.practice.api.Imports.SkipReason;
import com.chesstweek.practice.api.Imports.Skipped;
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.shared.chess.PgnComments;
import com.chesstweek.shared.chess.PgnGames;
import com.chesstweek.shared.chess.PgnTokens;

/**
 * Reads what the owner pasted: PGN, FENs on lines of their own, or both. The text is untrusted, so
 * every position is parsed, every move is checked for legality, and names and comments are cleaned.
 * A game from the usual starting position is a game; one from any other position is a position with
 * its moves as the solution (docs/specs/imported-page.md, decision 2). Only main lines are read. What
 * cannot be read is reported by itself and costs the rest nothing.
 */
final class ImportText {

    static final int MAX_PLIES = 1_200;
    private static final int MAX_NAME = 64;
    private static final int MAX_LABEL = 200;
    private static final int MAX_COMMENT = 2_000;
    /** Longer text is cut to this before it is cleaned, which takes far longer than cutting. */
    private static final int MAX_RAW = 4 * MAX_COMMENT;
    private static final int MAX_DETAIL = 100;
    private static final String NO_HEADERS = "Game without headers";
    private static final Pattern FEN_LINE =
            Pattern.compile("(?:[1-8pnbrqkPNBRQK]{1,8}/){7}[1-8pnbrqkPNBRQK]{1,8}(?:\\s.*)?");
    private static final Pattern SPACES = Pattern.compile("\\s+");
    /** Evaluations and other printed signs that stand between moves in books. */
    private static final Pattern SIGN = Pattern.compile("[^A-Za-z0-9]{1,8}|e\\.p\\.|N");
    private static final Pattern RATING = Pattern.compile("[0-9]{1,4}");
    private static final Pattern DATE = Pattern.compile("[0-9]{4}(?:\\.[0-9]{2}(?:\\.[0-9]{2})?)?");
    private static final Pattern RESULT = Pattern.compile("1-0|0-1|1/2-1/2");
    private static final ExplorerPosition START = ExplorerPosition.parse(PgnGames.START_FEN).orElseThrow();

    private final List<Game> games = new ArrayList<>();
    private final List<Position> positions = new ArrayList<>();
    private final List<Skipped> skipped = new ArrayList<>();

    private ImportText() {}

    /** A game with its moves in standard SAN and what its headers say. */
    record Game(
            String white,
            String black,
            @Nullable Integer whiteRating,
            @Nullable Integer blackRating,
            @Nullable String event,
            @Nullable String playedOn,
            String result,
            List<String> movesSan) {}

    /** A position and its solution in UCI, empty when it is only shown. */
    record Position(String fen, List<String> solution, @Nullable String name, @Nullable String comment) {}

    /** {@code tooMany} says reading stopped because the text holds more than an import may. */
    record Content(List<Game> games, List<Position> positions, List<Skipped> skipped, boolean tooMany) {}

    static Content read(String text) {
        var reader = new ImportText();
        boolean complete = reader.readAll(text.replace("\uFEFF", "").replace("\r\n", "\n").replace('\r', '\n'));
        return new Content(reader.games, reader.positions, reader.skipped, !complete);
    }

    /** Reads everything in the order it was pasted; false once the import is full. */
    private boolean readAll(String text) {
        var pgn = new StringBuilder();
        boolean inComment = false;
        for (String line : text.split("\n", -1)) {
            String stripped = line.strip();
            if (inComment || !FEN_LINE.matcher(stripped).matches()) {
                pgn.append(line).append('\n');
                inComment = commentOpenAfter(stripped, inComment);
                continue;
            }
            if (!readPgn(pgn.toString())) {
                return false;
            }
            pgn.setLength(0);
            readFen(stripped);
            if (full()) {
                return false;
            }
        }
        return readPgn(pgn.toString());
    }

    /** Whether a comment in braces goes on after this line; a FEN written inside one is only a note. */
    private static boolean commentOpenAfter(String line, boolean open) {
        if (!open && line.startsWith("[")) {
            return false;
        }
        int lastOpening = line.lastIndexOf('{');
        int lastClosing = line.lastIndexOf('}');
        return lastOpening == lastClosing ? open : lastOpening > lastClosing;
    }

    private boolean readPgn(String pgn) {
        if (pgn.isBlank()) {
            return true;
        }
        for (PgnGames.Game game : PgnGames.split(pgn)) {
            if (!readGame(game)) {
                return false;
            }
        }
        return true;
    }

    private int entries() {
        return games.size() + positions.size() + skipped.size();
    }

    private boolean full() {
        return entries() > Imports.MAX_ENTRIES;
    }

    /** A FEN, or its first four fields without the move counters, as some books and programs write it. */
    private void readFen(String line) {
        String[] fields = SPACES.split(line);
        String fen = String.join(" ", fields) + (fields.length == 4 ? " 0 1" : "");
        Optional<ExplorerPosition> position = ExplorerPosition.parse(fen);
        if (position.isPresent()) {
            positions.add(new Position(position.get().fen(), List.of(), null, null));
        } else {
            skip("Position", SkipReason.UNREADABLE_POSITION, line);
        }
    }

    /** Reads one game, or several without headers; false once the import is full. */
    private boolean readGame(PgnGames.Game source) {
        Map<String, String> headers = source.headers();
        ExplorerPosition start = source.start().orElse(null);
        if (start == null) {
            skipUnreadableStart(headers);
            return !full();
        }
        var tokens = new PgnTokens(source.movetext());
        Line line = line(tokens, start);
        add(headers, start, line);
        // Games without headers follow each other after a result, so reading goes on until the text ends.
        while (!full() && line.result != null) {
            line = line(tokens, START);
            if (line.anyMove) {
                add(Map.of(), START, line);
            }
        }
        return !full();
    }

    private void skipUnreadableStart(Map<String, String> headers) {
        String fen = headers.get("FEN");
        if (fen != null && ExplorerPosition.parse(fen).isEmpty()) {
            skip(label(headers), SkipReason.UNREADABLE_POSITION, fen);
        } else {
            skip(label(headers), SkipReason.OTHER_VARIANT, headers.get("Variant"));
        }
    }

    private void add(Map<String, String> headers, ExplorerPosition start, Line line) {
        if (line.problem != null) {
            skip(label(headers), line.problem, line.detail);
        } else if (!start.equals(START)) {
            positions.add(new Position(
                    start.fen(), line.uci, name(headers), PgnComments.clean(line.comment, MAX_COMMENT)));
        } else if (line.san.isEmpty()) {
            skip(label(headers), SkipReason.NO_MOVES, null);
        } else {
            games.add(new Game(
                    text(headers.get("White"), MAX_NAME).orElse("White"),
                    text(headers.get("Black"), MAX_NAME).orElse("Black"),
                    rating(headers.get("WhiteElo")),
                    rating(headers.get("BlackElo")),
                    text(headers.get("Event"), MAX_LABEL).orElse(null),
                    date(headers.get("Date")),
                    result(headers.get("Result"), line.result),
                    line.san));
        }
    }

    /** One main line, up to its result or the end of the text. */
    private static final class Line {
        private final List<String> uci = new ArrayList<>();
        private final List<String> san = new ArrayList<>();
        private boolean anyMove;
        private @Nullable String result;
        private @Nullable String comment;
        private @Nullable SkipReason problem;
        private @Nullable String detail;
    }

    private static Line line(PgnTokens tokens, ExplorerPosition start) {
        var line = new Line();
        var game = new ChessGame(start.fen());
        PgnTokens.Token token;
        while ((token = tokens.next()) != null) {
            switch (token.kind()) {
                case COMMENT -> {
                    // What stands before the first move introduces the position; later notes give moves away.
                    if (!line.anyMove && (line.comment == null || line.comment.length() < MAX_RAW)) {
                        line.comment = PgnGames.join(line.comment, cut(token.text()));
                    }
                }
                case OPEN -> tokens.skipSideLine();
                case CLOSE -> { }
                case RESULT -> {
                    line.result = token.text();
                    return line;
                }
                case MOVE -> {
                    if (!SIGN.matcher(token.text()).matches()) {
                        play(line, game, token.text());
                    }
                }
            }
        }
        return line;
    }

    private static String cut(String text) {
        return text.length() <= MAX_RAW ? text : PgnComments.cut(text, MAX_RAW);
    }

    /** Plays one written move; after a problem the rest of the line is only passed over. */
    private static void play(Line line, ChessGame game, String text) {
        line.anyMove = true;
        if (line.problem != null) {
            return;
        }
        if (line.uci.size() == MAX_PLIES) {
            line.problem = SkipReason.TOO_LONG;
            return;
        }
        Move move = legal(game, text);
        if (move == null) {
            line.problem = SkipReason.ILLEGAL_MOVE;
            line.detail = text;
            return;
        }
        line.san.add(game.getNotation(NotationType.SAN, move));
        line.uci.add(game.getNotation(NotationType.UCI, move));
        game.playMove(move);
    }

    private static @Nullable Move legal(ChessGame game, String text) {
        String san = PgnTokens.san(text).orElse(null);
        if (san == null) {
            return null;
        }
        try {
            Move move = game.getMove(NotationType.SAN, san);
            return move != null && game.isLegalMove(move) ? move : null;
        } catch (RuntimeException exception) {
            return null;
        }
    }

    private void skip(String label, SkipReason reason, @Nullable String detail) {
        skipped.add(new Skipped(entries() + 1, label, reason, text(detail, MAX_DETAIL).orElse(null)));
    }

    private static String label(Map<String, String> headers) {
        String name = name(headers);
        return name == null ? NO_HEADERS : name;
    }

    /** The players, or else the event, such as a book's chapter; exercises often put a number in either. */
    private static @Nullable String name(Map<String, String> headers) {
        String white = text(headers.get("White"), MAX_NAME).orElse(null);
        String black = text(headers.get("Black"), MAX_NAME).orElse(null);
        if (white != null && black != null) {
            return white + " – " + black;
        }
        if (white != null || black != null) {
            return white != null ? white : black;
        }
        return text(headers.get("Event"), MAX_LABEL).orElse(null);
    }

    /** A header's text on one line; empty for the PGN's own "unknown" marks. */
    private static Optional<String> text(@Nullable String value, int maxLength) {
        String clean = value == null ? null : PgnComments.clean(cut(value), maxLength);
        if (clean == null || clean.matches("[?\\-.\\s]*")) {
            return Optional.empty();
        }
        return Optional.of(clean.replace('\n', ' '));
    }

    private static @Nullable Integer rating(@Nullable String value) {
        if (value == null || !RATING.matcher(value).matches()) {
            return null;
        }
        int rating = Integer.parseInt(value);
        return rating == 0 || rating > 5_000 ? null : rating;
    }

    /** The date without its unknown parts: {@code 1851.??.??} is 1851. */
    private static @Nullable String date(@Nullable String value) {
        if (value == null) {
            return null;
        }
        String known = value.strip().replace('-', '.').replace('/', '.').replaceAll("\\.\\?.*$", "");
        return DATE.matcher(known).matches() ? known : null;
    }

    private static String result(@Nullable String header, @Nullable String written) {
        if (header != null && RESULT.matcher(header).matches()) {
            return header;
        }
        return written == null ? "*" : written;
    }
}
