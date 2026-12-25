package com.chesstweek.shared.chess;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Splits untrusted PGN text into games and reads where each one starts. Shared by the Lichess
 * study reader, the repertoires and the Imported page, which then walk each game's movetext with
 * {@link PgnTokens}.
 */
public final class PgnGames {

    public static final String START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    private static final Pattern HEADER = Pattern.compile("^\\[([A-Za-z0-9_]{1,40}) \"((?:[^\"\\\\]|\\\\.){0,2000})\"\\]\\s*$");

    private PgnGames() {}

    /** One game: its header values, unescaped, and its movetext as written. */
    public record Game(Map<String, String> headers, String movetext) {

        public Game {
            headers = Map.copyOf(headers);
        }

        /** Whether the game has any movetext. */
        public boolean hasMovetext() {
            return !movetext.isBlank();
        }

        /**
         * The position the game starts from: its FEN header or the standard start. Empty for a game
         * in another variant or with an unreadable FEN.
         */
        public Optional<ExplorerPosition> start() {
            String variant = headers.get("Variant");
            if (variant != null && !variant.equalsIgnoreCase("standard") && !variant.equalsIgnoreCase("from position")) {
                return Optional.empty();
            }
            String fen = headers.get("FEN");
            return ExplorerPosition.parse(fen == null ? START_FEN : fen);
        }
    }

    /**
     * Splits the text into games. A header line starts a new game only outside a comment, and a
     * line comment's braces open nothing. A last game with headers and no movetext is kept.
     */
    public static List<Game> split(String pgn) {
        var games = new ArrayList<Game>();
        Map<String, String> headers = new HashMap<>();
        var movetext = new StringBuilder();
        // Kept as it goes: scanning the movetext at every header would make a long text take minutes.
        boolean written = false;
        boolean inComment = false;
        for (String raw : pgn.replace("\r", "").split("\n", -1)) {
            Matcher header = inComment ? null : HEADER.matcher(raw.strip());
            if (header != null && header.matches()) {
                if (written) {
                    games.add(new Game(headers, movetext.toString()));
                    headers = new HashMap<>();
                    movetext.setLength(0);
                    written = false;
                }
                headers.putIfAbsent(header.group(1), header.group(2).replace("\\\"", "\"").replace("\\\\", "\\"));
                continue;
            }
            movetext.append(raw).append('\n');
            written |= !raw.isBlank();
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
        if (written || !headers.isEmpty()) {
            games.add(new Game(headers, movetext.toString()));
        }
        return games;
    }

    /** Two comments on one place, kept apart by a blank line. */
    public static String join(String first, String second) {
        return first == null ? second : first + "\n\n" + second;
    }
}
