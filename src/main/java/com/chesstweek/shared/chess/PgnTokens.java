package com.chesstweek.shared.chess;

import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Reads one game's movetext token by token: comments, side-line brackets, moves, and the result.
 * Whitespace, line comments, annotation glyphs ({@code $1}), and move numbers are skipped, so a
 * reader sees only what it acts on.
 */
public final class PgnTokens {

    public enum Kind {
        /** A brace comment; {@link Token#text()} is its raw text. */
        COMMENT,
        /** An opening bracket: a side line starts. */
        OPEN,
        /** A closing bracket: a side line ends. */
        CLOSE,
        /** A move as written, without its move number. */
        MOVE,
        /** A game result: {@code 1-0}, {@code 0-1}, {@code 1/2-1/2}, or {@code *}. */
        RESULT
    }

    public record Token(Kind kind, String text) {}

    private static final Pattern SAN = Pattern.compile(
            "(O-O(-O)?|0-0(-0)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](=?[QRBN])?)[+#]?[!?]{0,2}");
    private static final Pattern NUMBERED = Pattern.compile("\\d{1,4}\\.+(.*)");
    private static final Pattern RESULT = Pattern.compile("1-0|0-1|1/2-1/2|\\*");
    private static final Pattern NAG = Pattern.compile("\\$\\d{1,3}");

    private final String text;
    private int index;

    public PgnTokens(String movetext) {
        this.text = movetext;
    }

    /** The next token, or null at the end of the movetext. */
    public Token next() {
        while (index < text.length()) {
            char c = text.charAt(index);
            if (c == '{') {
                int end = text.indexOf('}', index + 1);
                String comment = text.substring(index + 1, end < 0 ? text.length() : end);
                index = end < 0 ? text.length() : end + 1;
                return new Token(Kind.COMMENT, comment);
            }
            if (c == '(' || c == ')') {
                index++;
                return new Token(c == '(' ? Kind.OPEN : Kind.CLOSE, String.valueOf(c));
            }
            if (c == ';') {
                int end = text.indexOf('\n', index);
                index = end < 0 ? text.length() : end + 1;
                continue;
            }
            if (Character.isWhitespace(c)) {
                index++;
                continue;
            }
            int end = index;
            while (end < text.length() && "{}();".indexOf(text.charAt(end)) < 0
                    && !Character.isWhitespace(text.charAt(end))) {
                end++;
            }
            String token = text.substring(index, end);
            index = end;
            if (NAG.matcher(token).matches()) {
                continue;
            }
            Matcher numbered = NUMBERED.matcher(token);
            if (numbered.matches()) {
                token = numbered.group(1);
                if (token.isEmpty()) {
                    continue;
                }
            }
            return new Token(RESULT.matcher(token).matches() ? Kind.RESULT : Kind.MOVE, token);
        }
        return null;
    }

    /**
     * Skips the rest of the side line just opened, nested side lines and comments included.
     * Returns how many nested side lines were in it.
     */
    public int skipSideLine() {
        int nested = 0;
        int depth = 1;
        Token token;
        while (depth > 0 && (token = next()) != null) {
            if (token.kind() == Kind.OPEN) {
                depth++;
                nested++;
            } else if (token.kind() == Kind.CLOSE) {
                depth--;
            }
        }
        return nested;
    }

    /**
     * A written move as standard SAN for the chess library: castling with letters, a promotion
     * with {@code =}, and no {@code !} or {@code ?}. Empty when the text cannot be a move.
     */
    public static Optional<String> san(String move) {
        if (!SAN.matcher(move).matches()) {
            return Optional.empty();
        }
        String san = move.replaceAll("[!?]+$", "").replace("0-0-0", "O-O-O").replace("0-0", "O-O");
        return Optional.of(san.replaceAll("([a-h][18])([QRBN])", "$1=$2"));
    }
}
