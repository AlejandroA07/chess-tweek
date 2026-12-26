package com.chesstweek.openings.application;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import io.github.wolfraam.chessgame.ChessGame;
import io.github.wolfraam.chessgame.move.Move;
import io.github.wolfraam.chessgame.notation.NotationType;

import com.chesstweek.openings.api.OpeningStudies;
import com.chesstweek.shared.chess.PgnComments;
import com.chesstweek.shared.chess.PgnGames;
import com.chesstweek.shared.chess.PgnTokens;
import com.chesstweek.shared.chess.ExplorerPosition;

/**
 * Reads a Lichess study export: one PGN game per chapter. The text is untrusted and written by
 * people, so it is read leniently but safely: header values and comments are bounded and cleaned of
 * drawing commands and control characters, and every line, main or side, is replayed for legality
 * and cut at its first illegal move. Side lines are kept up to a limit per study, and the ones
 * beyond it are counted (docs/specs/study-side-lines.md). A chapter in another variant or from an
 * unreadable position is left out.
 */
final class StudyPgn {

    static final int MAX_CHAPTERS = OpeningStudies.MAX_CHAPTERS;
    static final int MAX_PLIES = 400;
    static final int MAX_COMMENT = 2000;
    /** How much of a written comment is read: cleaning a far longer one would take minutes. */
    private static final int MAX_RAW_COMMENT = 4 * MAX_COMMENT;
    /** Side lines stop being opened once a study holds this many moves in them. */
    static final int MAX_SIDE_MOVES = 60_000;
    /** How deep side lines may be nested; the starter studies reach 6. */
    static final int MAX_DEPTH = 20;
    private static final Pattern ANNOTATOR = Pattern.compile("https://lichess\\.org/@/([A-Za-z0-9_-]{2,30})");
    private static final Pattern CHAPTER_URL = Pattern.compile("https://lichess\\.org/study/[A-Za-z0-9]{8}/[A-Za-z0-9]{8}");

    private StudyPgn() {}

    /** {@code sideLinesLeftOut} counts the side lines beyond the limits of one study. */
    record Parsed(String name, String author, List<ParsedChapter> chapters, int sideLinesLeftOut) {}

    /** {@code positionKeys} holds the start position and the position after each move. */
    record ParsedChapter(
            String name,
            String url,
            String startFen,
            String intro,
            List<OpeningStudies.ChapterMove> moves,
            List<String> positionKeys,
            List<SideLine> sideLines) {}

    /**
     * A side line of a chapter, numbered from 1 in the order written. It leaves its parent, line 0
     * for the main line, after {@code branchPly} moves of the chapter. {@code moves} are its own
     * moves only; {@code positionKeys} holds the position it leaves and the one after each move.
     */
    record SideLine(
            int index, int parent, int branchPly, List<OpeningStudies.ChapterMove> moves, List<String> positionKeys) {}

    /** What one study still may hold; shared by its chapters. */
    private static final class Budget {
        private int lines;
        private int moves;
        private int leftOut;

        boolean spent() {
            return lines >= OpeningStudies.MAX_SIDE_LINES || moves >= MAX_SIDE_MOVES;
        }
    }

    /** A line being read: the main line (index 0) or a side line, numbered at its first legal move. */
    private static final class Line {
        private final int parent;
        private final int branchPly;
        private final ChessGame game;
        private final List<OpeningStudies.ChapterMove> moves = new ArrayList<>();
        private final List<String> keys = new ArrayList<>();
        private int index;
        /** The current position and the one before the last move, where a side line starts. */
        private ExplorerPosition position;
        private ExplorerPosition before;
        /** The comment after the last move or, in a side line, before its first. */
        private String comment;

        Line(int parent, int branchPly, ExplorerPosition start) {
            this.parent = parent;
            this.branchPly = branchPly;
            this.game = new ChessGame(start.fen());
            this.position = start;
            keys.add(start.key());
        }

        /** Plays a written move; false when it is not legal here or the line is at its longest. */
        boolean play(String written) {
            Optional<String> san = PgnTokens.san(written);
            if (san.isEmpty() || branchPly + moves.size() == MAX_PLIES) {
                return false;
            }
            Move move;
            try {
                move = game.getMove(NotationType.SAN, san.get());
            } catch (RuntimeException exception) {
                return false;
            }
            if (move == null || !game.isLegalMove(move)) {
                return false;
            }
            finish();
            String uci = game.getNotation(NotationType.UCI, move);
            String standardSan = game.getNotation(NotationType.SAN, move);
            game.playMove(move);
            moves.add(new OpeningStudies.ChapterMove(uci, standardSan, null));
            before = position;
            position = ExplorerPosition.of(game);
            keys.add(position.key());
            return true;
        }

        void comment(String text) {
            comment = joined(comment, text);
        }

        /** Gives the last move the comment written since; one before the first move waits for it. */
        void finish() {
            if (comment != null && !moves.isEmpty()) {
                OpeningStudies.ChapterMove last = moves.getLast();
                moves.set(moves.size() - 1, new OpeningStudies.ChapterMove(last.uci(), last.san(), clean(comment)));
                comment = null;
            }
        }
    }

    static Parsed parse(String studyId, String pgn) {
        var chapters = new ArrayList<ParsedChapter>();
        String studyName = null;
        String author = null;
        var budget = new Budget();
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
            chapter(studyId, chapters.size(), game, budget).ifPresent(chapters::add);
        }
        return new Parsed(studyName == null ? "Study " + studyId : studyName, author, chapters, budget.leftOut);
    }

    private static Optional<ParsedChapter> chapter(String studyId, int index, PgnGames.Game chapter, Budget budget) {
        Map<String, String> headers = chapter.headers();
        Optional<ExplorerPosition> start = chapter.start();
        if (start.isEmpty()) {
            return Optional.empty();
        }
        Line main;
        try {
            main = new Line(0, 0, start.get());
        } catch (RuntimeException exception) {
            return Optional.empty();
        }
        var sideLines = new ArrayList<Line>();
        String intro = readLines(new PgnTokens(chapter.movetext()), main, sideLines, budget);
        String name = text(headers.getOrDefault("ChapterName", afterColon(headers.get("Event"))), 120);
        String url = headers.get("ChapterURL");
        return Optional.of(new ParsedChapter(
                name == null ? "Chapter " + (index + 1) : name,
                url != null && CHAPTER_URL.matcher(url).matches() && url.contains("/study/" + studyId + "/")
                        ? url : "https://lichess.org/study/" + studyId,
                start.get().fen(),
                clean(intro),
                main.moves,
                main.keys,
                sideLines.stream()
                        .map(line -> new SideLine(line.index, line.parent, line.branchPly, line.moves, line.keys))
                        .toList()));
    }

    /** Reads the main line and adds each side line with a legal move; returns the opening comment. */
    private static String readLines(PgnTokens tokens, Line main, List<Line> sideLines, Budget budget) {
        String intro = null;
        // The lines being read: the main line below, the innermost side line on top.
        var open = new ArrayDeque<Line>();
        open.push(main);
        PgnTokens.Token token;
        reading:
        while ((token = tokens.next()) != null) {
            Line line = open.peek();
            switch (token.kind()) {
                case COMMENT -> {
                    if (line == main && main.moves.isEmpty()) {
                        intro = joined(intro, token.text());
                    } else {
                        line.comment(token.text());
                    }
                }
                case OPEN -> {
                    if (line.moves.isEmpty()) {
                        // Nothing was played that it could replace.
                        tokens.skipSideLine();
                    } else if (budget.spent() || open.size() > MAX_DEPTH) {
                        budget.leftOut += 1 + tokens.skipSideLine();
                    } else {
                        open.push(new Line(line.index, line.branchPly + line.moves.size() - 1, line.before));
                    }
                }
                case CLOSE -> {
                    if (line != main) {
                        line.finish();
                        open.pop();
                    }
                }
                case RESULT -> {
                    if (line == main) {
                        break reading;
                    }
                }
                case MOVE -> {
                    if (!line.play(token.text())) {
                        if (line == main) {
                            break reading;
                        }
                        line.finish();
                        tokens.skipSideLine();
                        open.pop();
                    } else if (line != main) {
                        budget.moves++;
                        if (line.moves.size() == 1) {
                            budget.lines++;
                            sideLines.add(line);
                            line.index = sideLines.size();
                        }
                    }
                }
            }
        }
        open.forEach(Line::finish);
        return intro;
    }

    /** Joins comments on one place, reading only so much of what was written. */
    private static String joined(String first, String second) {
        if (first != null && first.length() >= MAX_RAW_COMMENT) {
            return first;
        }
        return PgnGames.join(first, second.length() <= MAX_RAW_COMMENT ? second : cut(second, MAX_RAW_COMMENT));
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
