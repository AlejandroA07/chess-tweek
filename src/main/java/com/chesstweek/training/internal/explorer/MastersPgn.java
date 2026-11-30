package com.chesstweek.training.internal.explorer;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import io.github.wolfraam.chessgame.ChessGame;
import io.github.wolfraam.chessgame.move.Move;
import io.github.wolfraam.chessgame.notation.NotationType;

import com.chesstweek.training.OpeningExplorer;

/**
 * Reads the PGN of one Lichess Masters game. The upstream text is untrusted: header values are
 * bounded, comments, variations, and annotation glyphs are dropped, and every move must be legal
 * when replayed from the standard start. Anything else rejects the whole game.
 */
final class MastersPgn {

    private static final Pattern HEADER = Pattern.compile("^\\[([A-Za-z0-9_]{1,40}) \"((?:[^\"\\\\]|\\\\.){0,200})\"\\]$");
    private static final Pattern SAN = Pattern.compile(
            "(O-O(-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](=[QRBN])?)[+#]?[!?]{0,2}");
    private static final Pattern MOVE_NUMBER = Pattern.compile("\\d{1,4}\\.(\\.\\.)?");
    private static final Pattern NUMBER_THEN_MOVE = Pattern.compile("(\\d{1,4}\\.(?:\\.\\.)?)(\\S+)");
    private static final Pattern RESULT = Pattern.compile("1-0|0-1|1/2-1/2|\\*");
    private static final Pattern NAG = Pattern.compile("\\$\\d{1,3}");
    private static final Pattern RATING = Pattern.compile("\\d{1,4}");
    private static final Pattern TITLE = Pattern.compile("[A-Z]{1,4}");
    private static final Pattern YEAR = Pattern.compile("(\\d{4})[.?\\d]*");

    private MastersPgn() {}

    /** @throws IllegalArgumentException when the text is not one valid standard game */
    static OpeningExplorer.MastersGame parse(String gameId, String pgn) {
        if (pgn == null || pgn.isBlank()) {
            throw new IllegalArgumentException("Empty PGN");
        }
        Map<String, String> headers = new HashMap<>();
        var movetext = new StringBuilder();
        boolean inMoves = false;
        for (String raw : pgn.replace("\r", "").split("\n", -1)) {
            String line = raw.strip();
            if (!inMoves && line.startsWith("[")) {
                Matcher header = HEADER.matcher(line);
                if (!header.matches()) {
                    throw new IllegalArgumentException("Malformed PGN header");
                }
                if (headers.putIfAbsent(header.group(1), unescape(header.group(2))) != null) {
                    throw new IllegalArgumentException("Repeated PGN header");
                }
            } else if (!line.isEmpty()) {
                inMoves = true;
                int lineComment = line.indexOf(';');
                movetext.append(lineComment < 0 ? line : line.substring(0, lineComment)).append(' ');
            } else if (inMoves) {
                // A blank line after the moves ends the first game; anything later is ignored.
                break;
            }
        }
        String variant = headers.get("Variant");
        if (headers.containsKey("FEN") || headers.containsKey("SetUp")
                || (variant != null && !variant.equalsIgnoreCase("standard"))) {
            throw new IllegalArgumentException("Only standard games from the start are kept");
        }
        String result = headers.getOrDefault("Result", "*");
        if (!RESULT.matcher(result).matches()) {
            throw new IllegalArgumentException("Invalid result");
        }
        List<String> moves = replay(sanTokens(movetext.toString()));
        return new OpeningExplorer.MastersGame(
                gameId,
                player(headers, "White"),
                player(headers, "Black"),
                result,
                year(headers.get("Date")),
                optionalText(headers.get("Event"), 120),
                moves);
    }

    /** The SAN moves of the main line, in order. */
    static List<String> sanTokens(String movetext) {
        String withoutComments = stripNested(movetext);
        var tokens = new ArrayList<String>();
        for (String token : withoutComments.trim().split("\\s+")) {
            if (token.isEmpty() || NAG.matcher(token).matches() || MOVE_NUMBER.matcher(token).matches()) {
                continue;
            }
            if (RESULT.matcher(token).matches()) {
                break;
            }
            Matcher numbered = NUMBER_THEN_MOVE.matcher(token);
            String san = numbered.matches() ? numbered.group(2) : token;
            if (!SAN.matcher(san).matches()) {
                throw new IllegalArgumentException("Unexpected PGN token");
            }
            tokens.add(san.replaceAll("[!?]+$", ""));
            if (tokens.size() > OpeningExplorer.MastersGame.MAX_PLIES) {
                throw new IllegalArgumentException("Game is too long");
            }
        }
        return tokens;
    }

    /** Drops {comments} and (variations), which may nest. */
    private static String stripNested(String text) {
        var kept = new StringBuilder(text.length());
        int depth = 0;
        boolean comment = false;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (comment) {
                comment = c != '}';
                if (!comment) {
                    kept.append(' ');
                }
            } else if (c == '{') {
                comment = true;
            } else if (c == '(') {
                depth++;
            } else if (c == ')') {
                if (depth == 0) {
                    throw new IllegalArgumentException("Unbalanced variation");
                }
                depth--;
                kept.append(' ');
            } else if (depth == 0) {
                kept.append(c);
            }
        }
        if (comment || depth != 0) {
            throw new IllegalArgumentException("Unclosed comment or variation");
        }
        return kept.toString();
    }

    private static List<String> replay(List<String> sans) {
        var game = new ChessGame();
        var ucis = new ArrayList<String>(sans.size());
        for (String san : sans) {
            Move move;
            try {
                move = game.getMove(NotationType.SAN, san);
            } catch (RuntimeException exception) {
                throw new IllegalArgumentException("Illegal move in PGN", exception);
            }
            if (move == null || !game.isLegalMove(move)) {
                throw new IllegalArgumentException("Illegal move in PGN");
            }
            ucis.add(game.getNotation(NotationType.UCI, move));
            game.playMove(move);
        }
        return ucis;
    }

    private static OpeningExplorer.Player player(Map<String, String> headers, String color) {
        String name = optionalText(headers.get(color), 80);
        String rating = headers.get(color + "Elo");
        String title = headers.get(color + "Title");
        return new OpeningExplorer.Player(
                name == null ? "?" : name,
                rating != null && RATING.matcher(rating).matches() && Integer.parseInt(rating) > 0
                        ? Integer.parseInt(rating) : null,
                title != null && TITLE.matcher(title).matches() ? title : null);
    }

    private static Integer year(String date) {
        if (date == null) {
            return null;
        }
        Matcher matcher = YEAR.matcher(date);
        if (!matcher.matches()) {
            return null;
        }
        int year = Integer.parseInt(matcher.group(1));
        return year >= 1400 && year <= 3000 ? year : null;
    }

    private static String optionalText(String value, int maxLength) {
        if (value == null) {
            return null;
        }
        String trimmed = value.strip();
        if (trimmed.isEmpty() || trimmed.equals("?") || trimmed.length() > maxLength
                || trimmed.codePoints().anyMatch(Character::isISOControl)) {
            return null;
        }
        return trimmed;
    }

    private static String unescape(String value) {
        return value.replace("\\\"", "\"").replace("\\\\", "\\");
    }
}
