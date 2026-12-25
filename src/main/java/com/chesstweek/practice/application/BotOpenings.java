package com.chesstweek.practice.application;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import org.springframework.stereotype.Component;

import com.chesstweek.openings.api.Repertoires;
import com.chesstweek.practice.api.BotGames;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.shared.chess.OpeningTable;

/**
 * The openings the bot can play (docs/specs/bot-games.md, decisions 10 to 13): the owner's
 * repertoires, and every name of the bundled opening table. A name covers its own lines and those
 * of every variation below it, so "London System" is the whole opening and "Caro-Kann Defense:
 * Advance Variation" one variation with its own branches.
 */
@Component
class BotOpenings {

    static final int MAX_RESULTS = 40;
    private static final ExplorerPosition START =
            ExplorerPosition.parse("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1").orElseThrow();

    private final Repertoires repertoires;

    BotOpenings(Repertoires repertoires) {
        this.repertoires = repertoires;
    }

    /** The bot's side and its moves for each position of the opening; empty when it no longer exists. */
    Optional<Book> book(String accountId, BotGames.Opening opening) {
        return opening.name() != null
                ? Optional.ofNullable(Names.LINES.get(opening.name())).map(BotOpenings::book)
                : repertoires.detail(accountId, opening.repertoireId()).map(BotOpenings::book);
    }

    /** The side of a listed opening without building its book; empty for an unknown name. */
    static Optional<BotGames.Side> side(String name) {
        return Optional.ofNullable(Names.LINES.get(name)).map(lines -> side(name, lines));
    }

    static List<BotGames.NamedOpening> search(String text) {
        List<String> words = List.of(plain(text).strip().split("\\s+"));
        String first = words.getFirst();
        return Names.PLAIN.entrySet().stream()
                .filter(entry -> words.stream().allMatch(entry.getValue()::contains))
                .sorted(Comparator
                        .comparing((Map.Entry<String, String> entry) -> !entry.getValue().startsWith(first))
                        .thenComparing(entry -> entry.getKey().length())
                        .thenComparing(Map.Entry::getKey))
                .limit(MAX_RESULTS)
                .map(entry -> new BotGames.NamedOpening(entry.getKey(), side(entry.getKey()).orElseThrow()))
                .toList();
    }

    /** The bot's moves by {@linkplain ExplorerPosition#key() position}, so transpositions count. */
    record Book(BotGames.Side botSide, Map<String, Set<String>> moves) {

        List<String> at(ExplorerPosition position) {
            return List.copyOf(moves.getOrDefault(position.key(), Set.of()));
        }
    }

    private static Book book(NamedLines named) {
        BotGames.Side side = side(named.name(), named);
        Map<String, Set<String>> moves = new HashMap<>();
        named.lines().forEach(line -> addLine(moves, side, line.moves()));
        return new Book(side, moves);
    }

    private static Book book(Repertoires.Detail repertoire) {
        BotGames.Side side = repertoire.summary().color() == Repertoires.Color.WHITE
                ? BotGames.Side.WHITE : BotGames.Side.BLACK;
        Map<String, Set<String>> moves = new HashMap<>();
        addLine(moves, side, repertoire.startUci());
        for (Repertoires.Move move : repertoire.moves()) {
            if (move.ownerMove()) {
                add(moves, ExplorerPosition.parse(move.fromFen()).orElseThrow(), move.uci());
            }
        }
        return new Book(side, moves);
    }

    private static void addLine(Map<String, Set<String>> moves, BotGames.Side side, List<String> line) {
        ExplorerPosition before = START;
        for (ExplorerLine.Step step : ExplorerLine.play(START, line).orElseThrow().steps()) {
            if (before.whiteToMove() == (side == BotGames.Side.WHITE)) {
                add(moves, before, step.uci());
            }
            before = step.position();
        }
    }

    private static void add(Map<String, Set<String>> moves, ExplorerPosition position, String uci) {
        moves.computeIfAbsent(position.key(), ignored -> new LinkedHashSet<>()).add(uci);
    }

    /**
     * The side that makes the last move of the named position (decision 12): of the shortest line
     * with exactly this name, or, for a name only variations carry, of the shortest variation.
     */
    private static BotGames.Side side(String name, NamedLines named) {
        OpeningTable.Line line = named.lines().stream()
                .min(Comparator
                        .comparing((OpeningTable.Line candidate) -> !candidate.opening().name().equals(name))
                        .thenComparing(candidate -> candidate.moves().size()))
                .orElseThrow();
        return line.moves().size() % 2 == 1 ? BotGames.Side.WHITE : BotGames.Side.BLACK;
    }

    /** Lower case without accents, so "reti" finds "Réti Opening". */
    private static String plain(String text) {
        return Normalizer.normalize(text, Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT);
    }

    private record NamedLines(String name, Collection<OpeningTable.Line> lines) {}

    /** Every name and what it covers, built once when an opening is first needed. */
    private static final class Names {

        static final Map<String, NamedLines> LINES = lines();
        static final Map<String, String> PLAIN = plainNames();

        private static Map<String, NamedLines> lines() {
            Map<String, NamedLines> byName = new HashMap<>();
            for (OpeningTable.Line line : OpeningTable.bundled().lines()) {
                for (String name : covering(line.opening().name())) {
                    byName.computeIfAbsent(name, key -> new NamedLines(key, new ArrayList<>())).lines().add(line);
                }
            }
            return Map.copyOf(byName);
        }

        private static Map<String, String> plainNames() {
            Map<String, String> plain = new HashMap<>();
            LINES.keySet().forEach(name -> plain.put(name, plain(name)));
            return Map.copyOf(plain);
        }

        /** "A: B, C" is covered by itself, "A: B" and "A". */
        private static List<String> covering(String name) {
            List<String> names = new ArrayList<>();
            names.add(name);
            for (int index = 1; index < name.length(); index++) {
                if (name.charAt(index) == ':' || name.charAt(index) == ',') {
                    names.add(name.substring(0, index));
                }
            }
            return names;
        }
    }
}
