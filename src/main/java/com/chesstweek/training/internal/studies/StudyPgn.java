package com.chesstweek.training.internal.studies;

import java.util.ArrayList;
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
import com.chesstweek.training.OpeningStudies;

/**
 * Reads a Lichess study export: one PGN game per chapter. The text is untrusted and written by
 * people, so it is read leniently but safely: header values and comments are bounded and cleaned of
 * drawing commands and control characters, variations are skipped, and each chapter's main line is
 * replayed for legality and cut at its first illegal move. A chapter in another variant or from an
 * unreadable position is left out.
 */
final class StudyPgn {

    static final int MAX_CHAPTERS = OpeningStudies.MAX_CHAPTERS;
    static final int MAX_PLIES = 400;
    static final int MAX_COMMENT = 2000;
    private static final String START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    private static final Pattern HEADER = Pattern.compile("^\\[([A-Za-z0-9_]{1,40}) \"((?:[^\"\\\\]|\\\\.){0,2000})\"\\]\\s*$");
    private static final Pattern SAN = Pattern.compile(
            "(O-O(-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](=[QRBN])?)[+#]?[!?]{0,2}");
    private static final Pattern NUMBERED = Pattern.compile("\\d{1,4}\\.+(.*)");
    private static final Pattern RESULT = Pattern.compile("1-0|0-1|1/2-1/2|\\*");
    private static final Pattern NAG = Pattern.compile("\\$\\d{1,3}");
    private static final Pattern COMMAND = Pattern.compile("\\[%[^\\]]{0,4000}\\]");
    private static final Pattern ANNOTATOR = Pattern.compile("https://lichess\\.org/@/([A-Za-z0-9_-]{2,30})");
    private static final Pattern CHAPTER_URL = Pattern.compile("https://lichess\\.org/study/[A-Za-z0-9]{8}/[A-Za-z0-9]{8}");

    private StudyPgn() {}

    record Parsed(String name, String author, List<ParsedChapter> chapters) {}

    /** {@code positionKeys} holds the start position and the position after each move. */
    record ParsedChapter(
            String name,
            String url,
            String startFen,
            String intro,
            List<OpeningStudies.ChapterMove> moves,
            List<String> positionKeys) {}

    static Parsed parse(String studyId, String pgn) {
        var chapters = new ArrayList<ParsedChapter>();
        String studyName = null;
        String author = null;
        for (RawGame game : games(pgn)) {
            if (chapters.size() == MAX_CHAPTERS) {
                break;
            }
            Map<String, String> headers = game.headers();
            if (studyName == null) {
                studyName = text(headers.getOrDefault("StudyName", beforeColon(headers.get("Event"))), 120);
            }
            // A Lichess user named as annotator is preferred over free text in any chapter.
            String annotator = author(headers.get("Annotator"));
            if (annotator != null && (author == null || (!isUser(author) && isUser(annotator)))) {
                author = annotator;
            }
            chapter(studyId, chapters.size(), headers, game.movetext()).ifPresent(chapters::add);
        }
        return new Parsed(studyName == null ? "Study " + studyId : studyName, author, chapters);
    }

    private record RawGame(Map<String, String> headers, String movetext) {}

    /** Splits the export into games. A header line starts a new game only outside a comment. */
    private static List<RawGame> games(String pgn) {
        var games = new ArrayList<RawGame>();
        Map<String, String> headers = new HashMap<>();
        var movetext = new StringBuilder();
        int depth = 0;
        for (String raw : pgn.replace("\r", "").split("\n", -1)) {
            String line = raw.strip();
            Matcher header = depth == 0 ? HEADER.matcher(line) : null;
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
                if (depth == 0 && c == ';') {
                    // A line comment runs to the end of the line; its braces open nothing.
                    break;
                }
                if (c == '{') {
                    depth = 1;
                } else if (c == '}') {
                    depth = 0;
                }
            }
        }
        if (!movetext.toString().isBlank() || !headers.isEmpty()) {
            games.add(new RawGame(headers, movetext.toString()));
        }
        return games;
    }

    private static Optional<ParsedChapter> chapter(
            String studyId, int index, Map<String, String> headers, String movetext) {
        String variant = headers.get("Variant");
        if (variant != null && !variant.equalsIgnoreCase("standard") && !variant.equalsIgnoreCase("from position")) {
            return Optional.empty();
        }
        String fen = headers.get("FEN");
        Optional<ExplorerPosition> start = ExplorerPosition.parse(fen == null ? START_FEN : fen);
        if (start.isEmpty()) {
            return Optional.empty();
        }
        ChessGame game;
        try {
            game = new ChessGame(start.get().fen());
        } catch (RuntimeException exception) {
            return Optional.empty();
        }
        var moves = new ArrayList<OpeningStudies.ChapterMove>();
        var keys = new ArrayList<String>();
        keys.add(start.get().key());
        String intro = null;
        String pendingComment = null;
        boolean stopped = false;
        int depth = 0;
        int i = 0;
        while (i < movetext.length() && !stopped) {
            char c = movetext.charAt(i);
            if (c == '{') {
                int end = movetext.indexOf('}', i + 1);
                String comment = movetext.substring(i + 1, end < 0 ? movetext.length() : end);
                i = end < 0 ? movetext.length() : end + 1;
                if (depth == 0) {
                    if (moves.isEmpty()) {
                        intro = join(intro, comment);
                    } else {
                        pendingComment = join(pendingComment, comment);
                    }
                }
                continue;
            }
            if (c == '(') {
                depth++;
                i++;
                continue;
            }
            if (c == ')') {
                depth = Math.max(0, depth - 1);
                i++;
                continue;
            }
            if (c == ';') {
                int end = movetext.indexOf('\n', i);
                i = end < 0 ? movetext.length() : end + 1;
                continue;
            }
            if (Character.isWhitespace(c)) {
                i++;
                continue;
            }
            int end = i;
            while (end < movetext.length() && "{}();".indexOf(movetext.charAt(end)) < 0
                    && !Character.isWhitespace(movetext.charAt(end))) {
                end++;
            }
            String token = movetext.substring(i, end);
            i = end;
            if (depth > 0 || NAG.matcher(token).matches()) {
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
                break;
            }
            if (!SAN.matcher(token).matches() || moves.size() == MAX_PLIES) {
                stopped = true;
                continue;
            }
            Move move;
            try {
                move = game.getMove(NotationType.SAN, token.replaceAll("[!?]+$", ""));
            } catch (RuntimeException exception) {
                move = null;
            }
            if (move == null || !game.isLegalMove(move)) {
                stopped = true;
                continue;
            }
            if (!moves.isEmpty() && pendingComment != null) {
                replaceLastComment(moves, pendingComment);
            }
            pendingComment = null;
            String uci = game.getNotation(NotationType.UCI, move);
            String san = game.getNotation(NotationType.SAN, move);
            game.playMove(move);
            moves.add(new OpeningStudies.ChapterMove(uci, san, null));
            keys.add(ExplorerPosition.of(game).key());
        }
        if (!moves.isEmpty() && pendingComment != null) {
            replaceLastComment(moves, pendingComment);
        }
        String name = text(headers.getOrDefault("ChapterName", afterColon(headers.get("Event"))), 120);
        String url = headers.get("ChapterURL");
        return Optional.of(new ParsedChapter(
                name == null ? "Chapter " + (index + 1) : name,
                url != null && CHAPTER_URL.matcher(url).matches() && url.contains("/study/" + studyId + "/")
                        ? url : "https://lichess.org/study/" + studyId,
                start.get().fen(),
                clean(intro),
                moves,
                keys));
    }

    private static void replaceLastComment(List<OpeningStudies.ChapterMove> moves, String comment) {
        OpeningStudies.ChapterMove last = moves.getLast();
        moves.set(moves.size() - 1, new OpeningStudies.ChapterMove(last.uci(), last.san(), clean(comment)));
    }

    private static String join(String first, String second) {
        return first == null ? second : first + "\n\n" + second;
    }

    /** Drops drawing commands and control characters, keeps line breaks, and bounds the length. */
    static String clean(String comment) {
        if (comment == null) {
            return null;
        }
        String text = COMMAND.matcher(comment).replaceAll(" ");
        var kept = new StringBuilder(text.length());
        text.codePoints().forEach(point -> {
            if (point == '\n') {
                kept.append('\n');
            } else if (point == '\t' || !Character.isISOControl(point)) {
                kept.appendCodePoint(point == '\t' ? ' ' : point);
            }
        });
        String result = kept.toString()
                .replaceAll("[ ]{2,}", " ")
                .replaceAll(" *\n *", "\n")
                .replaceAll("\n{3,}", "\n\n")
                .strip();
        if (result.isEmpty()) {
            return null;
        }
        return result.length() <= MAX_COMMENT ? result : cut(result, MAX_COMMENT - 1) + "…";
    }

    /** The first {@code length} characters, never splitting a surrogate pair. */
    static String cut(String text, int length) {
        int end = Character.isHighSurrogate(text.charAt(length - 1)) ? length - 1 : length;
        return text.substring(0, end).strip();
    }

    private static boolean isUser(String author) {
        return author.matches("[A-Za-z0-9_-]{2,30}");
    }

    private static String author(String annotator) {
        if (annotator == null) {
            return null;
        }
        Matcher user = ANNOTATOR.matcher(annotator.strip());
        if (user.matches()) {
            return user.group(1);
        }
        return text(annotator, 60);
    }

    private static String beforeColon(String event) {
        if (event == null) {
            return null;
        }
        int colon = event.indexOf(": ");
        return colon < 0 ? event : event.substring(0, colon);
    }

    private static String afterColon(String event) {
        if (event == null) {
            return null;
        }
        int colon = event.indexOf(": ");
        return colon < 0 ? null : event.substring(colon + 2);
    }

    private static String text(String value, int maxLength) {
        if (value == null) {
            return null;
        }
        var kept = new StringBuilder();
        value.codePoints().filter(point -> !Character.isISOControl(point)).forEach(kept::appendCodePoint);
        String trimmed = kept.toString().strip();
        if (trimmed.isEmpty() || trimmed.equals("?")) {
            return null;
        }
        return trimmed.length() <= maxLength ? trimmed : cut(trimmed, maxLength - 1) + "…";
    }
}
