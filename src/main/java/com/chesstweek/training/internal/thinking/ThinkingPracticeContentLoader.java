package com.chesstweek.training.internal.thinking;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

import org.springframework.stereotype.Component;

import tools.jackson.databind.ObjectMapper;

import com.chesstweek.training.ThinkingPractice;

import io.github.wolfraam.chessgame.ChessGame;
import io.github.wolfraam.chessgame.move.Move;
import io.github.wolfraam.chessgame.notation.NotationType;

/**
 * Loads and validates the Thinking Practice content at startup. Every position, the opponent's
 * last move, each accepted board answer, and each reference line must be legal, or the application
 * refuses to start.
 */
@Component
public final class ThinkingPracticeContentLoader {

    static final String RESOURCE = "/training/thinking-practice.json";
    private static final Pattern KEY = Pattern.compile("[a-z0-9]+(?:-[a-z0-9]+)*");
    private static final Pattern UCI = Pattern.compile("[a-h][1-8][a-h][1-8][qrbn]?");
    private static final Pattern GAME_ID = Pattern.compile("[A-Za-z0-9]{8}");
    private static final Pattern PUZZLE_ID = Pattern.compile("[A-Za-z0-9]{5,8}");

    private final ThinkingPracticeContent content;

    public ThinkingPracticeContentLoader(ObjectMapper mapper) {
        this.content = load(mapper);
    }

    public ThinkingPracticeContent content() {
        return content;
    }

    private static ThinkingPracticeContent load(ObjectMapper mapper) {
        try (InputStream input = ThinkingPracticeContentLoader.class.getResourceAsStream(RESOURCE)) {
            if (input == null) {
                throw new IllegalStateException("Thinking Practice content is missing");
            }
            return validate(mapper.readValue(input, ThinkingPracticeDefinition.class));
        } catch (IOException exception) {
            throw new IllegalStateException("Thinking Practice content could not be loaded", exception);
        }
    }

    static ThinkingPracticeContent validate(ThinkingPracticeDefinition definition) {
        if (!ThinkingPractice.CONTENT_KEY.equals(definition.key())
                || definition.version() < 1
                || definition.version() > 1000) {
            throw new IllegalStateException("Thinking Practice identity is invalid");
        }
        requireText(definition.title(), 1, 100, "title");
        requireText(definition.attribution(), 1, 400, "attribution");
        List<ThinkingPractice.RoutineStep> routine = routine(definition.routine());

        if (definition.themes() == null || definition.themes().isEmpty()
                || definition.themes().size() > 8) {
            throw new IllegalStateException("Thinking Practice themes are invalid");
        }
        Set<String> themeKeys = new HashSet<>();
        List<ThinkingPractice.Theme> themes = new ArrayList<>();
        for (ThinkingPracticeDefinition.ThemeDefinition theme : definition.themes()) {
            requireUniqueKey(theme.key(), themeKeys, "theme");
            requireText(theme.title(), 1, 80, "theme title");
            requireText(theme.description(), 1, 200, "theme description");
            themes.add(new ThinkingPractice.Theme(theme.key(), theme.title(), theme.description()));
        }

        if (definition.positions() == null || definition.positions().isEmpty()
                || definition.positions().size() > 60) {
            throw new IllegalStateException("Thinking Practice positions are invalid");
        }
        Set<String> positionKeys = new HashSet<>();
        Map<String, ThinkingPractice.Position> positions = new LinkedHashMap<>();
        Map<String, ThinkingPractice.Reference> references = new LinkedHashMap<>();
        for (ThinkingPracticeDefinition.PositionDefinition position : definition.positions()) {
            requireUniqueKey(position.key(), positionKeys, "position");
            if (!themeKeys.contains(position.theme())) {
                throw new IllegalStateException("Position theme is unknown: " + position.key());
            }
            ThinkingPractice.Stage stage = stage(position.stage());
            ThinkingPractice.Source source = source(position.source());
            String fen = positionAfter(position.previousFen(), position.lastMove(), position.key());
            List<String> accepted = acceptedMoves(fen, position.acceptedMoves(), position.key());
            List<String> line = line(fen, position.referenceLine(), position.key());
            if (!accepted.contains(line.getFirst())) {
                throw new IllegalStateException(
                        "Reference line must start with an accepted move: " + position.key());
            }
            Map<ThinkingPractice.Step, String> steps = steps(position.steps(), position.key());
            requireText(position.summary(), 1, 300, "summary");
            ThinkingPractice.Reference reference = new ThinkingPractice.Reference(
                    accepted,
                    accepted.stream().map(move -> san(fen, move)).toList(),
                    line,
                    sanLine(fen, line),
                    steps,
                    position.summary());
            Map<ThinkingPractice.Step, String> given = switch (stage) {
                case WORKED_EXAMPLE -> steps;
                case PREDICTION -> Map.of(
                        ThinkingPractice.Step.READ, steps.get(ThinkingPractice.Step.READ));
                case FULL_ROUTINE -> Map.of();
            };
            positions.put(position.key(), new ThinkingPractice.Position(
                    position.key(),
                    position.theme(),
                    stage,
                    source,
                    position.previousFen(),
                    position.lastMove(),
                    san(position.previousFen(), position.lastMove()),
                    fen,
                    orientation(fen),
                    given,
                    stage == ThinkingPractice.Stage.WORKED_EXAMPLE ? reference : null));
            references.put(position.key(), reference);
        }
        ThinkingPractice.Catalog catalog = new ThinkingPractice.Catalog(
                definition.key(),
                definition.version(),
                definition.title(),
                definition.attribution(),
                routine,
                List.copyOf(themes),
                List.copyOf(positions.values()));
        return new ThinkingPracticeContent(
                catalog, Map.copyOf(positions), Map.copyOf(references));
    }

    private static List<ThinkingPractice.RoutineStep> routine(
            List<ThinkingPracticeDefinition.RoutineStepDefinition> definitions) {
        ThinkingPractice.Step[] order = ThinkingPractice.Step.values();
        if (definitions == null || definitions.size() != order.length) {
            throw new IllegalStateException("The routine needs exactly its four steps");
        }
        List<ThinkingPractice.RoutineStep> routine = new ArrayList<>();
        for (int index = 0; index < order.length; index++) {
            ThinkingPracticeDefinition.RoutineStepDefinition step = definitions.get(index);
            if (!order[index].name().toLowerCase(Locale.ROOT).equals(step.key())) {
                throw new IllegalStateException("Routine steps are out of order");
            }
            requireText(step.title(), 1, 40, "step title");
            requireText(step.cue(), 1, 80, "step cue");
            if (step.questions() == null || step.questions().isEmpty()
                    || step.questions().size() > 4) {
                throw new IllegalStateException("Routine questions are invalid");
            }
            step.questions().forEach(question -> requireText(question, 1, 200, "question"));
            routine.add(new ThinkingPractice.RoutineStep(
                    order[index], step.title(), step.cue(), List.copyOf(step.questions())));
        }
        return List.copyOf(routine);
    }

    private static ThinkingPractice.Source source(
            ThinkingPracticeDefinition.SourceDefinition source) {
        if (source == null || source.gameId() == null
                || !GAME_ID.matcher(source.gameId()).matches()
                || source.ply() < 1 || source.ply() > 1000) {
            throw new IllegalStateException("Position source is invalid");
        }
        switch (String.valueOf(source.kind())) {
            case "lichess-game" -> {
                if (source.puzzleId() != null) {
                    throw new IllegalStateException("A game source has no puzzle ID");
                }
            }
            case "lichess-puzzle" -> {
                if (source.puzzleId() == null || !PUZZLE_ID.matcher(source.puzzleId()).matches()) {
                    throw new IllegalStateException("Puzzle source ID is invalid");
                }
            }
            default -> throw new IllegalStateException("Position source kind is invalid");
        }
        return new ThinkingPractice.Source(
                source.kind(), source.gameId(), source.puzzleId(), source.ply());
    }

    private static String positionAfter(String previousFen, String lastMove, String key) {
        if (previousFen == null || previousFen.length() > 120
                || lastMove == null || !UCI.matcher(lastMove).matches()) {
            throw new IllegalStateException("Position setup is invalid: " + key);
        }
        try {
            ChessGame game = new ChessGame(previousFen);
            play(game, lastMove, key);
            return game.getFen();
        } catch (RuntimeException exception) {
            throw new IllegalStateException("Position setup is illegal: " + key, exception);
        }
    }

    private static List<String> acceptedMoves(String fen, List<String> moves, String key) {
        if (moves == null || moves.isEmpty() || moves.size() > 8
                || new HashSet<>(moves).size() != moves.size()) {
            throw new IllegalStateException("Accepted moves are invalid: " + key);
        }
        for (String move : moves) {
            if (!isLegal(fen, move)) {
                throw new IllegalStateException("Accepted move is illegal: " + key + " " + move);
            }
        }
        return List.copyOf(moves);
    }

    private static List<String> line(String fen, List<String> moves, String key) {
        if (moves == null || moves.isEmpty() || moves.size() > 12) {
            throw new IllegalStateException("Reference line is invalid: " + key);
        }
        try {
            ChessGame game = new ChessGame(fen);
            for (String move : moves) {
                play(game, move, key);
            }
            return List.copyOf(moves);
        } catch (RuntimeException exception) {
            throw new IllegalStateException("Reference line is illegal: " + key, exception);
        }
    }

    /** The standard notation of a legal UCI move in {@code fen}. */
    static String san(String fen, String uci) {
        return sanLine(fen, List.of(uci)).getFirst();
    }

    /** The standard notation of a legal UCI line played from {@code fen}. */
    static List<String> sanLine(String fen, List<String> moves) {
        ChessGame game = new ChessGame(fen);
        List<String> sans = new ArrayList<>();
        for (String uci : moves) {
            Move move = game.getMove(NotationType.UCI, uci);
            if (move == null || !game.isLegalMove(move)) {
                throw new IllegalStateException("Move is illegal: " + uci);
            }
            sans.add(game.getNotation(NotationType.SAN, move));
            game.playMove(move);
        }
        return List.copyOf(sans);
    }

    /** Whether {@code move} is a legal UCI move in {@code fen}. */
    static boolean isLegal(String fen, String move) {
        if (move == null || !UCI.matcher(move).matches()) {
            return false;
        }
        try {
            ChessGame game = new ChessGame(fen);
            Move parsed = game.getMove(NotationType.UCI, move);
            return parsed != null && game.isLegalMove(parsed);
        } catch (RuntimeException exception) {
            return false;
        }
    }

    private static void play(ChessGame game, String uci, String key) {
        if (uci == null || !UCI.matcher(uci).matches()) {
            throw new IllegalStateException("Move is invalid: " + key);
        }
        Move move = game.getMove(NotationType.UCI, uci);
        if (move == null || !game.isLegalMove(move)) {
            throw new IllegalStateException("Move is illegal: " + key + " " + uci);
        }
        game.playMove(move);
    }

    private static Map<ThinkingPractice.Step, String> steps(Map<String, String> steps, String key) {
        if (steps == null || steps.size() != ThinkingPractice.Step.values().length) {
            throw new IllegalStateException("Reference steps are invalid: " + key);
        }
        Map<ThinkingPractice.Step, String> mapped = new EnumMap<>(ThinkingPractice.Step.class);
        for (ThinkingPractice.Step step : ThinkingPractice.Step.values()) {
            String text = steps.get(step.name().toLowerCase(Locale.ROOT));
            requireText(text, 1, 600, "reference step");
            mapped.put(step, text);
        }
        return Map.copyOf(mapped);
    }

    private static ThinkingPractice.Stage stage(String value) {
        if (value == null) {
            throw new IllegalStateException("Position stage is missing");
        }
        try {
            return ThinkingPractice.Stage.valueOf(
                    value.replace('-', '_').toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException exception) {
            throw new IllegalStateException("Position stage is invalid", exception);
        }
    }

    private static ThinkingPractice.Orientation orientation(String fen) {
        String[] fields = fen.split(" ");
        return fields.length > 1 && fields[1].equals("b")
                ? ThinkingPractice.Orientation.BLACK
                : ThinkingPractice.Orientation.WHITE;
    }

    private static void requireUniqueKey(String value, Set<String> keys, String name) {
        if (value == null || value.length() > 64 || !KEY.matcher(value).matches()) {
            throw new IllegalStateException(name + " key is invalid");
        }
        if (!keys.add(value)) {
            throw new IllegalStateException("Duplicate " + name + " key");
        }
    }

    private static void requireText(String value, int minimum, int maximum, String name) {
        if (value == null || value.isBlank() || value.length() < minimum
                || value.length() > maximum) {
            throw new IllegalStateException(name + " is invalid");
        }
    }
}
