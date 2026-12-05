package com.chesstweek.training.internal.studies;

import java.util.regex.Pattern;

/**
 * Cleans comments from PGN text written by people: Lichess studies and imported repertoires. The
 * text is untrusted, so drawing commands and control characters go, line breaks stay, and the
 * length is bounded.
 */
public final class PgnComments {

    private static final Pattern COMMAND = Pattern.compile("\\[%[^\\]]{0,4000}\\]");

    private PgnComments() {}

    /** The cleaned comment, at most {@code maxLength} characters, or null when nothing is left. */
    public static String clean(String comment, int maxLength) {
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
        return result.length() <= maxLength ? result : cut(result, maxLength - 1) + "…";
    }

    /** The first {@code length} characters, never splitting a surrogate pair. */
    public static String cut(String text, int length) {
        int end = Character.isHighSurrogate(text.charAt(length - 1)) ? length - 1 : length;
        return text.substring(0, end).strip();
    }
}
