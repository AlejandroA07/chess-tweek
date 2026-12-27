package com.chesstweek.shared.chess;

import java.text.Normalizer;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * The opening table's line for a Lichess Puzzle opening tag, such as "Caro-Kann_Defense" or
 * "Caro-Kann_Defense_Advance_Variation": the shortest line whose whole name gives the tag, else the
 * shortest whose name before a comma does, else, for an opening no line names alone, the shortest
 * whose name before a colon does.
 */
public final class OpeningTagLines {

    private final List<Map<String, OpeningTable.Line>> byTag = List.of(new HashMap<>(), new HashMap<>(), new HashMap<>());

    public OpeningTagLines(OpeningTable openings) {
        for (OpeningTable.Line line : openings.lines()) {
            String name = line.opening().name();
            shortest(byTag.get(0), name, line);
            shortest(byTag.get(1), before(name, ','), line);
            shortest(byTag.get(2), before(name, ':'), line);
        }
    }

    /** The lines of the bundled opening table; built once. */
    public static OpeningTagLines bundled() {
        return Bundled.LINES;
    }

    /** The line whose whole name gives the tag. */
    public Optional<OpeningTable.Line> exact(String tag) {
        return Optional.ofNullable(byTag.get(0).get(tag));
    }

    public Optional<OpeningTable.Line> line(String tag) {
        return byTag.stream().filter(lines -> lines.containsKey(tag)).findFirst().map(lines -> lines.get(tag));
    }

    /**
     * The Lichess Puzzle opening tag for an opening name: accents and other non-ASCII letters
     * dropped, spaces as underscores, and anything but letters, digits, underscores, and hyphens
     * removed, as Lichess writes the tags ("Caro-Kann Defense: Advance Variation" becomes
     * "Caro-Kann_Defense_Advance_Variation").
     */
    public static String tagKey(String name) {
        String ascii = Normalizer.normalize(name, Normalizer.Form.NFD).replaceAll("[^\\x00-\\x7F]", "");
        return ascii.strip().replace(' ', '_').replaceAll("[^A-Za-z0-9_-]", "");
    }

    private static String before(String name, char separator) {
        int end = name.indexOf(separator);
        return end < 0 ? name : name.substring(0, end);
    }

    private static void shortest(Map<String, OpeningTable.Line> lines, String name, OpeningTable.Line line) {
        lines.merge(tagKey(name), line, (known, other) -> other.moves().size() < known.moves().size() ? other : known);
    }

    private static final class Bundled {
        static final OpeningTagLines LINES = new OpeningTagLines(OpeningTable.bundled());
    }
}
