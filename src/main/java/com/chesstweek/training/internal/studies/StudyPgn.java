package com.chesstweek.training.internal.studies;

import java.util.ArrayList;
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
import com.chesstweek.training.internal.pgn.PgnComments;
import com.chesstweek.training.internal.pgn.PgnGames;
import com.chesstweek.training.internal.pgn.PgnTokens;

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
        for (PgnGames.Game game : PgnGames.split(pgn)) {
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
            chapter(studyId, chapters.size(), game).ifPresent(chapters::add);
        }
        return new Parsed(studyName == null ? "Study " + studyId : studyName, author, chapters);
    }

    private static Optional<ParsedChapter> chapter(String studyId, int index, PgnGames.Game chapter) {
        Map<String, String> headers = chapter.headers();
        Optional<ExplorerPosition> start = chapter.start();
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
        int depth = 0;
        var tokens = new PgnTokens(chapter.movetext());
        PgnTokens.Token token;
        reading:
        while ((token = tokens.next()) != null) {
            switch (token.kind()) {
                case COMMENT -> {
                    if (depth == 0) {
                        if (moves.isEmpty()) {
                            intro = PgnGames.join(intro, token.text());
                        } else {
                            pendingComment = PgnGames.join(pendingComment, token.text());
                        }
                    }
                }
                // Side lines are skipped: a chapter keeps its main line only.
                case OPEN -> depth++;
                case CLOSE -> depth = Math.max(0, depth - 1);
                case RESULT -> {
                    if (depth == 0) {
                        break reading;
                    }
                }
                case MOVE -> {
                    if (depth > 0) {
                        continue;
                    }
                    Optional<String> san = PgnTokens.san(token.text());
                    if (san.isEmpty() || moves.size() == MAX_PLIES) {
                        break reading;
                    }
                    Move move;
                    try {
                        move = game.getMove(NotationType.SAN, san.get());
                    } catch (RuntimeException exception) {
                        move = null;
                    }
                    if (move == null || !game.isLegalMove(move)) {
                        break reading;
                    }
                    if (!moves.isEmpty() && pendingComment != null) {
                        replaceLastComment(moves, pendingComment);
                    }
                    pendingComment = null;
                    String uci = game.getNotation(NotationType.UCI, move);
                    String standardSan = game.getNotation(NotationType.SAN, move);
                    game.playMove(move);
                    moves.add(new OpeningStudies.ChapterMove(uci, standardSan, null));
                    keys.add(ExplorerPosition.of(game).key());
                }
            }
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

    /** Drops drawing commands and control characters, keeps line breaks, and bounds the length. */
    static String clean(String comment) {
        return PgnComments.clean(comment, MAX_COMMENT);
    }

    /** The first {@code length} characters, never splitting a surrogate pair. */
    static String cut(String text, int length) {
        return PgnComments.cut(text, length);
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
