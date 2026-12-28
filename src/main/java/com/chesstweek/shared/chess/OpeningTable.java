package com.chesstweek.shared.chess;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.Reader;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.regex.Pattern;

import io.github.wolfraam.chessgame.ChessGame;
import io.github.wolfraam.chessgame.move.Move;
import io.github.wolfraam.chessgame.notation.NotationType;

/**
 * The Lichess opening-name table (CC0), bundled as data: an ECO code and a name for each named
 * position. Positions are matched with the explorer key, so a transposition finds its name too.
 */
public final class OpeningTable {

    /** The bundled files, in the order Lichess publishes them. */
    static final List<String> BUNDLED_FILES = List.of("a.tsv", "b.tsv", "c.tsv", "d.tsv", "e.tsv");
    private static final String BUNDLED_DIRECTORY = "/chess/openings/";
    private static final String HEADER = "eco\tname\tpgn";
    private static final Pattern ECO = Pattern.compile("[A-E][0-9]{2}");
    private static final Pattern MOVE_NUMBER = Pattern.compile("[0-9]{1,3}\\.(?:\\.\\.)?");
    private static final int MAX_NAME_LENGTH = 160;
    private static final int MAX_PLIES = 60;
    /** A line can reach a named position a little later than the table does, by losing moves. */
    private static final int PLY_MARGIN = 10;

    private final Map<String, Opening> byPosition;
    private final List<Line> lines;
    private final int deepestPly;

    private OpeningTable(Map<String, Opening> byPosition, List<Line> lines, int deepestPly) {
        this.byPosition = Map.copyOf(byPosition);
        this.lines = List.copyOf(lines);
        this.deepestPly = deepestPly;
    }

    /** A named line of the table: its opening and its moves from the starting position, in UCI. */
    public record Line(Opening opening, List<String> moves) {

        public Line {
            Objects.requireNonNull(opening);
            moves = List.copyOf(moves);
        }
    }

    public record Opening(String eco, String name) {

        public Opening {
            Objects.requireNonNull(eco);
            Objects.requireNonNull(name);
        }
    }

    /** The bundled table; loaded once, and a malformed bundle fails loudly. */
    public static OpeningTable bundled() {
        return Bundled.TABLE;
    }

    /** Reads tables in the Lichess TSV format; any malformed line rejects the whole table. */
    static OpeningTable read(List<Reader> files) {
        var byPosition = new HashMap<String, Opening>();
        var named = new ArrayList<Line>();
        int deepest = 0;
        for (Reader file : files) {
            try (var lines = new BufferedReader(file)) {
                String header = lines.readLine();
                if (!HEADER.equals(header)) {
                    throw new IllegalStateException("Opening table has an unexpected header");
                }
                int lineNumber = 1;
                for (String line = lines.readLine(); line != null; line = lines.readLine()) {
                    lineNumber++;
                    if (line.isEmpty()) {
                        continue;
                    }
                    Entry entry = entry(line, lineNumber);
                    if (byPosition.putIfAbsent(entry.key(), entry.opening()) != null) {
                        throw new IllegalStateException("Opening table repeats a position at line " + lineNumber);
                    }
                    named.add(new Line(entry.opening(), entry.moves()));
                    deepest = Math.max(deepest, entry.plies());
                }
            } catch (IOException exception) {
                throw new UncheckedIOException(exception);
            }
        }
        if (byPosition.isEmpty()) {
            throw new IllegalStateException("Opening table is empty");
        }
        return new OpeningTable(byPosition, named, deepest);
    }

    /** The name of this exact position, if the table names it. */
    public Optional<Opening> at(ExplorerPosition position) {
        return Optional.ofNullable(byPosition.get(position.key()));
    }

    /** A named position of a line: how many moves it takes to reach it, and its opening. */
    public record Named(int ply, Opening opening) {}

    /**
     * The named positions among a line's, given as FEN with its start first. Only the first ones are
     * looked up: a line cannot reach a named position much later than the table's deepest one.
     */
    public List<Named> along(List<String> positions) {
        var found = new ArrayList<Named>();
        int last = Math.min(positions.size() - 1, deepestPly + PLY_MARGIN);
        for (int ply = 0; ply <= last; ply++) {
            int reached = ply;
            ExplorerPosition.parse(positions.get(ply)).flatMap(this::at).ifPresent(opening -> found.add(new Named(reached, opening)));
        }
        return List.copyOf(found);
    }

    /** Every named line, in the order of the bundled files. */
    public List<Line> lines() {
        return lines;
    }

    /** The most plies any named line in the table has. */
    public int deepestPly() {
        return deepestPly;
    }

    public int size() {
        return byPosition.size();
    }

    private record Entry(String key, Opening opening, List<String> moves) {

        int plies() {
            return moves.size();
        }
    }

    private static Entry entry(String line, int lineNumber) {
        String[] fields = line.split("\t", -1);
        if (fields.length != 3 || !ECO.matcher(fields[0]).matches() || !validName(fields[1])) {
            throw new IllegalStateException("Opening table line " + lineNumber + " is malformed");
        }
        var game = new ChessGame();
        var moves = new ArrayList<String>();
        for (String token : fields[2].strip().split(" +")) {
            if (MOVE_NUMBER.matcher(token).matches()) {
                continue;
            }
            Move move;
            try {
                move = game.getMove(NotationType.SAN, token);
            } catch (RuntimeException exception) {
                move = null;
            }
            if (move == null || !game.isLegalMove(move) || moves.size() >= MAX_PLIES) {
                throw new IllegalStateException("Opening table line " + lineNumber + " has an illegal move");
            }
            moves.add(game.getNotation(NotationType.UCI, move));
            game.playMove(move);
        }
        if (moves.isEmpty()) {
            throw new IllegalStateException("Opening table line " + lineNumber + " has no moves");
        }
        return new Entry(ExplorerPosition.of(game).key(), new Opening(fields[0], fields[1]), moves);
    }

    private static boolean validName(String name) {
        if (name.isBlank() || name.length() > MAX_NAME_LENGTH || !name.equals(name.strip())) {
            return false;
        }
        return name.codePoints().noneMatch(Character::isISOControl);
    }

    private static final class Bundled {

        static final OpeningTable TABLE = load();

        private static OpeningTable load() {
            var readers = new ArrayList<Reader>();
            for (String name : BUNDLED_FILES) {
                InputStream stream = OpeningTable.class.getResourceAsStream(BUNDLED_DIRECTORY + name);
                if (stream == null) {
                    throw new IllegalStateException("Bundled opening table is missing " + name);
                }
                readers.add(new InputStreamReader(stream, StandardCharsets.UTF_8));
            }
            return read(readers);
        }
    }
}
