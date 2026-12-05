package com.chesstweek.training.internal.repertoire;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.training.OpeningExplorer;
import com.chesstweek.training.OpeningNotes;
import com.chesstweek.training.Repertoires;
import com.chesstweek.training.Repertoires.RepertoireException.Reason;
import com.chesstweek.training.internal.persistence.RepertoireStore;
import com.chesstweek.training.internal.persistence.RepertoireStore.StoredMove;
import com.chesstweek.training.internal.persistence.RepertoireStore.StoredRepertoire;

@Service
public class RepertoireService implements Repertoires {

    /** The most positions one coverage check looks up, and how long it may take. */
    static final int MAX_COVERAGE_POSITIONS = 600;
    static final Duration COVERAGE_BUDGET = Duration.ofSeconds(25);

    private static final ExplorerPosition START = ExplorerPosition.parse(RepertoirePgn.START_FEN).orElseThrow();

    /** The starting repertoires: a name, a colour, start moves, and lines of prepared moves. */
    private record Seed(String name, Color color, List<String> start, List<List<String>> lines) {}

    private static final List<Seed> SEEDS = List.of(
            new Seed("London System", Color.WHITE, List.of(), List.of(
                    List.of("d2d4", "d7d5", "c1f4"),
                    List.of("d2d4", "g8f6", "c1f4"))),
            new Seed("Caro-Kann Defense", Color.BLACK, List.of("e2e4"), List.of(
                    List.of("c7c6", "d2d4", "d7d5"),
                    List.of("c7c6", "b1c3", "d7d5"))));

    private final RepertoireStore store;
    private final OpeningNotes notes;
    private final OpeningExplorer explorer;
    private final Clock clock;

    @Autowired
    public RepertoireService(RepertoireStore store, OpeningNotes notes, OpeningExplorer explorer) {
        this(store, notes, explorer, Clock.systemUTC());
    }

    RepertoireService(RepertoireStore store, OpeningNotes notes, OpeningExplorer explorer, Clock clock) {
        this.store = store;
        this.notes = notes;
        this.explorer = explorer;
        this.clock = clock;
    }

    @Override
    @Transactional
    public List<Summary> list(String accountId) {
        seed(accountId);
        return store.all(accountId).stream()
                .map(stored -> summary(accountId, stored))
                .toList();
    }

    @Override
    public Optional<Detail> detail(String accountId, long id) {
        return store.find(accountId, id).map(stored -> detail(accountId, stored));
    }

    @Override
    public Detail create(String accountId, String name, Color color, List<String> startUci) {
        Objects.requireNonNull(color);
        if (!Repertoires.validName(name) || startUci == null || startUci.size() > MAX_START_MOVES) {
            throw new IllegalArgumentException("Invalid repertoire");
        }
        ExplorerLine line = ExplorerLine.play(START, startUci)
                .orElseThrow(() -> new RepertoireException(Reason.ILLEGAL_MOVE));
        String cleanName = name.strip();
        if (store.count(accountId) >= MAX_REPERTOIRES) {
            throw new RepertoireException(Reason.TOO_MANY_REPERTOIRES);
        }
        if (store.nameTaken(accountId, cleanName, null)) {
            throw new RepertoireException(Reason.NAME_TAKEN);
        }
        String start = String.join(",", line.steps().stream().map(ExplorerLine.Step::uci).toList());
        long id = store.create(accountId, cleanName, color.value(), start, DEFAULT_TARGET, clock.instant());
        return detail(accountId, id).orElseThrow();
    }

    @Override
    public Detail update(String accountId, long id, String name, long coverageTarget) {
        if (!Repertoires.validName(name) || coverageTarget < 1 || coverageTarget > MAX_TARGET) {
            throw new IllegalArgumentException("Invalid repertoire");
        }
        found(accountId, id);
        String cleanName = name.strip();
        if (store.nameTaken(accountId, cleanName, id)) {
            throw new RepertoireException(Reason.NAME_TAKEN);
        }
        store.update(accountId, id, cleanName, coverageTarget, clock.instant());
        return detail(accountId, id).orElseThrow();
    }

    @Override
    public void delete(String accountId, long id) {
        found(accountId, id);
        store.delete(accountId, id);
    }

    @Override
    public Detail addMove(String accountId, long id, String fromFen, String uci) {
        StoredRepertoire repertoire = found(accountId, id);
        ExplorerPosition from = ExplorerPosition.parse(fromFen)
                .orElseThrow(() -> new IllegalArgumentException("Invalid position"));
        Graph graph = graph(accountId, repertoire);
        if (!graph.reachable().contains(from.key())) {
            throw new RepertoireException(Reason.NOT_IN_REPERTOIRE);
        }
        ExplorerLine.Step step = ExplorerLine.play(from, List.of(uci))
                .map(line -> line.steps().getFirst())
                .orElseThrow(() -> new RepertoireException(Reason.ILLEGAL_MOVE));
        List<StoredMove> here = graph.from(from.key());
        if (here.stream().anyMatch(move -> move.uci().equals(step.uci()))) {
            return detail(accountId, repertoire);
        }
        if (ownerToMove(repertoire, from) && !here.isEmpty()) {
            throw new RepertoireException(Reason.ALREADY_PREPARED);
        }
        if (graph.size() >= MAX_MOVES) {
            throw new RepertoireException(Reason.TOO_MANY_MOVES);
        }
        store.addMoves(accountId, id, List.of(new StoredMove(
                from.key(), step.uci(), step.san(), step.position().key(), step.position().fen(),
                graph.nextOrdinal())), clock.instant());
        return detail(accountId, id).orElseThrow();
    }

    @Override
    public Detail removeMove(String accountId, long id, String fromFen, String uci) {
        StoredRepertoire repertoire = found(accountId, id);
        ExplorerPosition from = ExplorerPosition.parse(fromFen)
                .orElseThrow(() -> new IllegalArgumentException("Invalid position"));
        Graph graph = graph(accountId, repertoire);
        Optional<StoredMove> removed = graph.from(from.key()).stream()
                .filter(move -> move.uci().equals(uci))
                .findFirst();
        if (removed.isEmpty()) {
            throw new RepertoireException(Reason.NOT_IN_REPERTOIRE);
        }
        // Everything that the start no longer reaches without this move goes with it.
        Set<String> kept = reachable(graph.start().key(), graph.byFrom(), removed.get());
        var gone = new ArrayList<StoredMove>();
        for (StoredMove move : graph.all()) {
            if (move == removed.get() || !kept.contains(move.positionKey())) {
                gone.add(move);
            }
        }
        store.removeMoves(accountId, id, gone, clock.instant());
        return detail(accountId, id).orElseThrow();
    }

    @Override
    @Transactional
    public ImportResult importPgn(String accountId, long id, String pgn) {
        if (pgn == null || pgn.isBlank() || pgn.length() > MAX_PGN_LENGTH) {
            throw new IllegalArgumentException("Invalid PGN");
        }
        StoredRepertoire repertoire = found(accountId, id);
        RepertoirePgn.Parsed parsed = RepertoirePgn.parse(pgn);
        if (parsed.games().stream().allMatch(game -> game.children.isEmpty())) {
            throw new RepertoireException(Reason.UNREADABLE_PGN);
        }
        Graph graph = graph(accountId, repertoire);
        var importer = new Importer(repertoire, graph);
        for (RepertoirePgn.Node game : parsed.games()) {
            importer.walk(game);
        }
        if (!importer.added.isEmpty()) {
            store.addMoves(accountId, id, importer.added, clock.instant());
        }
        // Comments become notes only where no note shows yet, so the owner's text is never replaced.
        int notesAdded = 0;
        int notesKept = 0;
        for (Map.Entry<String, Commented> entry : importer.comments.entrySet()) {
            ExplorerPosition position = entry.getValue().position();
            if (notes.note(accountId, position).isPresent()) {
                notesKept++;
                continue;
            }
            String text = RepertoirePgn.noteText(entry.getValue().text());
            if (text != null && OpeningNotes.validText(text)) {
                notes.save(accountId, position, text);
                notesAdded++;
            }
        }
        return new ImportResult(
                detail(accountId, id).orElseThrow(),
                parsed.games().size(),
                importer.added.size(),
                importer.alreadyThere,
                importer.skipped,
                notesAdded,
                notesKept,
                parsed.illegalLines(),
                importer.truncated);
    }

    @Override
    public Optional<String> exportPgn(String accountId, long id) {
        return store.find(accountId, id).map(repertoire -> {
            Graph graph = graph(accountId, repertoire);
            return new PgnWriter(accountId, repertoire, graph).write();
        });
    }

    @Override
    public Coverage coverage(String accountId, long id, String accessToken) {
        Objects.requireNonNull(accessToken);
        StoredRepertoire repertoire = found(accountId, id);
        Graph graph = graph(accountId, repertoire);
        var walk = new CoverageWalk(repertoire, graph, accessToken, clock.instant().plus(COVERAGE_BUDGET));
        walk.visit(graph.start(), new ArrayList<>());
        long startGames = walk.startGames == null ? 0 : walk.startGames;
        long gapGames = walk.gaps.stream().mapToLong(Gap::games).sum();
        int percent = startGames <= 0 ? (walk.stop == CoverageStop.COMPLETE ? 100 : 0)
                : (int) Math.max(0, Math.min(100, Math.floor(100.0 * (startGames - gapGames) / startGames)));
        return new Coverage(
                repertoire.coverageTarget(),
                startGames,
                percent,
                walk.stop,
                walk.retryAfterSeconds,
                walk.checked,
                walk.gaps);
    }

    private final class CoverageWalk {

        private final StoredRepertoire repertoire;
        private final Graph graph;
        private final String token;
        private final Instant deadline;
        private final Set<String> visited = new HashSet<>();
        private final List<Gap> gaps = new ArrayList<>();
        private Long startGames;
        private CoverageStop stop = CoverageStop.COMPLETE;
        private Long retryAfterSeconds;
        private int checked;

        CoverageWalk(StoredRepertoire repertoire, Graph graph, String token, Instant deadline) {
            this.repertoire = repertoire;
            this.graph = graph;
            this.token = token;
            this.deadline = deadline;
        }

        void visit(ExplorerPosition position, List<String> path) {
            if (stop != CoverageStop.COMPLETE || !visited.add(position.key())) {
                return;
            }
            if (checked >= MAX_COVERAGE_POSITIONS || clock.instant().isAfter(deadline)) {
                stop = CoverageStop.UNFINISHED;
                return;
            }
            OpeningExplorer.Answer answer = explorer.lichess(token, position, COVERAGE_SPEEDS, COVERAGE_RATINGS);
            checked++;
            if (answer.status() != OpeningExplorer.Answer.Status.SUCCESS) {
                stop = answer.status() == OpeningExplorer.Answer.Status.RATE_LIMITED
                        ? CoverageStop.RATE_LIMITED : CoverageStop.UNAVAILABLE;
                retryAfterSeconds = answer.retryAfterSeconds();
                return;
            }
            OpeningExplorer.Statistics statistics = answer.statistics();
            long games = games(statistics.results());
            if (startGames == null) {
                startGames = games;
            }
            if (games < repertoire.coverageTarget()) {
                return;
            }
            List<StoredMove> prepared = graph.from(position.key());
            if (ownerToMove(repertoire, position)) {
                if (prepared.isEmpty()) {
                    gaps.add(new Gap(GapKind.OWN_MOVE, path, position.fen(), null, null, games));
                    return;
                }
            } else {
                var replies = new ArrayList<>(statistics.moves());
                replies.sort((first, second) -> Long.compare(games(second.results()), games(first.results())));
                for (OpeningExplorer.NextMove reply : replies) {
                    long replyGames = games(reply.results());
                    if (replyGames < repertoire.coverageTarget()) {
                        continue;
                    }
                    Optional<ExplorerLine.Step> step = ExplorerLine.play(position, List.of(reply.uci()))
                            .map(line -> line.steps().getFirst());
                    if (step.isEmpty()) {
                        continue;
                    }
                    boolean answered = prepared.stream().anyMatch(move -> move.uci().equals(step.get().uci()))
                            // A reply into a position the repertoire already holds is a transposition.
                            || graph.reachable().contains(step.get().position().key());
                    if (!answered) {
                        gaps.add(new Gap(GapKind.REPLY, path, position.fen(), step.get().uci(), step.get().san(), replyGames));
                    }
                }
            }
            for (StoredMove move : prepared) {
                path.add(move.uci());
                visit(graph.position(move), path);
                path.removeLast();
            }
        }
    }

    private static long games(OpeningExplorer.Results results) {
        return results.white() + results.draws() + results.black();
    }

    private record Commented(ExplorerPosition position, String text) {}

    private final class Importer {

        private final StoredRepertoire repertoire;
        private final Map<String, List<StoredMove>> byFrom;
        private final Set<String> nodes;
        private final List<StoredMove> added = new ArrayList<>();
        private final Map<String, Commented> comments = new LinkedHashMap<>();
        private int ordinal;
        private int total;
        private int alreadyThere;
        private int skipped;
        private boolean truncated;

        Importer(StoredRepertoire repertoire, Graph graph) {
            this.repertoire = repertoire;
            this.byFrom = new HashMap<>();
            graph.byFrom().forEach((key, moves) -> byFrom.put(key, new ArrayList<>(moves)));
            this.nodes = new HashSet<>(graph.reachable());
            this.ordinal = graph.nextOrdinal();
            this.total = graph.size();
        }

        void walk(RepertoirePgn.Node node) {
            var seen = new HashSet<String>();
            walk(node, seen);
        }

        private void walk(RepertoirePgn.Node node, Set<String> seen) {
            ExplorerPosition position = node.position;
            if (!seen.add(position.key())) {
                return;
            }
            boolean inRepertoire = nodes.contains(position.key());
            if (inRepertoire && node.comment != null) {
                comments.merge(position.key(), new Commented(position, node.comment),
                        (first, second) -> first.text().equals(second.text()) ? first
                                : new Commented(first.position(), first.text() + "\n\n" + second.text()));
            }
            boolean owner = ownerToMove(repertoire, position);
            for (RepertoirePgn.Edge edge : node.children) {
                if (!inRepertoire) {
                    // Moves before the repertoire's start are played through, not added.
                    walk(edge.child(), seen);
                    continue;
                }
                List<StoredMove> here = byFrom.computeIfAbsent(position.key(), key -> new ArrayList<>());
                if (here.stream().anyMatch(move -> move.uci().equals(edge.uci()))) {
                    alreadyThere++;
                    walk(edge.child(), seen);
                    continue;
                }
                if (owner && !here.isEmpty()) {
                    // One prepared move per position for the repertoire's colour.
                    skipped++;
                    continue;
                }
                if (total >= MAX_MOVES) {
                    truncated = true;
                    return;
                }
                ExplorerPosition child = edge.child().position;
                var move = new StoredMove(position.key(), edge.uci(), edge.san(), child.key(), child.fen(), ordinal++);
                here.add(move);
                added.add(move);
                nodes.add(child.key());
                total++;
                walk(edge.child(), seen);
            }
        }
    }

    private final class PgnWriter {

        private final String accountId;
        private final StoredRepertoire repertoire;
        private final Graph graph;
        private final StringBuilder out = new StringBuilder();
        private final Set<String> written = new HashSet<>();
        private final Set<String> commented = new HashSet<>();

        PgnWriter(String accountId, StoredRepertoire repertoire, Graph graph) {
            this.accountId = accountId;
            this.repertoire = repertoire;
            this.graph = graph;
        }

        String write() {
            out.append("[Event \"").append(header(repertoire.name())).append("\"]\n");
            out.append("[Site \"Chess Tweek\"]\n");
            out.append("[Date \"????.??.??\"]\n");
            out.append("[Round \"-\"]\n");
            out.append("[White \"").append(repertoire.color().equals("white") ? "Repertoire" : "?").append("\"]\n");
            out.append("[Black \"").append(repertoire.color().equals("black") ? "Repertoire" : "?").append("\"]\n");
            out.append("[Result \"*\"]\n\n");
            ExplorerPosition position = START;
            comment(position);
            boolean needNumber = true;
            // The start moves lead from the standard start, so the PGN needs no FEN header.
            for (ExplorerLine.Step step : graph.startLine().steps()) {
                move(position, step.san(), needNumber);
                position = step.position();
                needNumber = comment(position);
            }
            line(position, needNumber);
            separate();
            out.append("*\n");
            return out.toString();
        }

        /** Writes the moves from a position: the main move, its alternatives in brackets, then on. */
        private void line(ExplorerPosition position, boolean needNumber) {
            if (!written.add(position.key())) {
                return;
            }
            List<StoredMove> moves = graph.from(position.key());
            if (moves.isEmpty()) {
                return;
            }
            StoredMove main = moves.getFirst();
            move(position, main.san(), needNumber);
            ExplorerPosition mainChild = graph.position(main);
            boolean commented = comment(mainChild);
            for (StoredMove alternative : moves.subList(1, moves.size())) {
                separate();
                out.append('(');
                move(position, alternative.san(), true);
                ExplorerPosition child = graph.position(alternative);
                boolean afterComment = comment(child);
                line(child, afterComment);
                out.append(")");
            }
            line(mainChild, commented || moves.size() > 1);
        }

        private void move(ExplorerPosition position, String san, boolean needNumber) {
            String[] fields = position.fen().split(" ");
            int number = Integer.parseInt(fields[5]);
            boolean white = fields[1].equals("w");
            separate();
            if (white) {
                out.append(number).append(". ");
            } else if (needNumber) {
                out.append(number).append("... ");
            }
            out.append(san);
        }

        /** A space before the next token, except at a line start or just inside a bracket. */
        private void separate() {
            char last = out.isEmpty() ? '\n' : out.charAt(out.length() - 1);
            if (last != '\n' && last != '(') {
                out.append(' ');
            }
        }

        /** Writes the note at a position as a comment, once; true when one was written. */
        private boolean comment(ExplorerPosition position) {
            if (written.contains(position.key()) || !commented.add(position.key())) {
                return false;
            }
            Optional<OpeningNotes.Note> note = notes.note(accountId, position);
            if (note.isEmpty() || note.get().text().isBlank()) {
                return false;
            }
            // PGN comments cannot hold a closing brace.
            separate();
            out.append('{').append(note.get().text().replace('}', ')').replace('{', '(')).append('}');
            return true;
        }

        private static String header(String value) {
            return value.replace("\\", "\\\\").replace("\"", "\\\"");
        }
    }

    /** A repertoire's moves by position, the positions the start reaches, and its start line. */
    private record Graph(
            ExplorerLine startLine,
            Map<String, List<StoredMove>> byFrom,
            List<StoredMove> all,
            Set<String> reachable) {

        ExplorerPosition start() {
            return startLine.end();
        }

        List<StoredMove> from(String key) {
            return byFrom.getOrDefault(key, List.of());
        }

        int size() {
            return all.size();
        }

        int nextOrdinal() {
            return all.stream().mapToInt(StoredMove::ordinal).max().orElse(-1) + 1;
        }

        ExplorerPosition position(StoredMove move) {
            return ExplorerPosition.parse(move.childFen()).orElseThrow();
        }
    }

    private Graph graph(String accountId, StoredRepertoire repertoire) {
        ExplorerLine startLine = startLine(repertoire);
        List<StoredMove> all = store.moves(accountId, repertoire.id());
        var byFrom = new LinkedHashMap<String, List<StoredMove>>();
        for (StoredMove move : all) {
            byFrom.computeIfAbsent(move.positionKey(), key -> new ArrayList<>()).add(move);
        }
        Set<String> reachable = reachable(startLine.end().key(), byFrom, null);
        return new Graph(startLine, byFrom, all, reachable);
    }

    private static Set<String> reachable(String start, Map<String, List<StoredMove>> byFrom, StoredMove without) {
        var reached = new HashSet<String>();
        var pending = new ArrayList<String>();
        pending.add(start);
        reached.add(start);
        while (!pending.isEmpty()) {
            String key = pending.removeLast();
            for (StoredMove move : byFrom.getOrDefault(key, List.of())) {
                if (move != without && reached.add(move.childKey())) {
                    pending.add(move.childKey());
                }
            }
        }
        return reached;
    }

    private static ExplorerLine startLine(StoredRepertoire repertoire) {
        List<String> moves = repertoire.startMoves().isEmpty()
                ? List.of()
                : Arrays.asList(repertoire.startMoves().split(","));
        return ExplorerLine.play(START, moves)
                .orElseThrow(() -> new IllegalStateException("Stored start moves are not legal"));
    }

    private Detail detail(String accountId, StoredRepertoire repertoire) {
        Graph graph = graph(accountId, repertoire);
        var moves = new ArrayList<Move>();
        var visited = new HashSet<String>();
        collect(graph, repertoire, graph.start(), visited, moves);
        ExplorerLine startLine = graph.startLine();
        return new Detail(
                summary(repertoire, startLine, moves.size()),
                graph.start().fen(),
                startLine.steps().stream().map(ExplorerLine.Step::uci).toList(),
                moves);
    }

    /** Every move the start reaches, depth first with the main move first. */
    private static void collect(
            Graph graph, StoredRepertoire repertoire, ExplorerPosition position, Set<String> visited, List<Move> moves) {
        if (!visited.add(position.key())) {
            return;
        }
        boolean owner = ownerToMove(repertoire, position);
        for (StoredMove move : graph.from(position.key())) {
            ExplorerPosition child = graph.position(move);
            moves.add(new Move(position.fen(), move.uci(), move.san(), child.fen(), owner));
            collect(graph, repertoire, child, visited, moves);
        }
    }

    private Summary summary(String accountId, StoredRepertoire repertoire) {
        return summary(repertoire, startLine(repertoire), store.moveCount(accountId, repertoire.id()));
    }

    private static Summary summary(StoredRepertoire repertoire, ExplorerLine startLine, int moveCount) {
        return new Summary(
                repertoire.id(),
                repertoire.name(),
                Color.fromValue(repertoire.color()).orElseThrow(),
                startLine.steps().stream().map(ExplorerLine.Step::san).toList(),
                moveCount,
                repertoire.coverageTarget(),
                repertoire.updatedAt());
    }

    private static boolean ownerToMove(StoredRepertoire repertoire, ExplorerPosition position) {
        return position.whiteToMove() == repertoire.color().equals("white");
    }

    private StoredRepertoire found(String accountId, long id) {
        return store.find(accountId, id).orElseThrow(() -> new RepertoireException(Reason.NOT_FOUND));
    }

    /** Creates the London System and Caro-Kann repertoires the first time the account lists them. */
    private void seed(String accountId) {
        Instant now = clock.instant();
        if (!store.markSeeded(accountId, now)) {
            return;
        }
        for (Seed seed : SEEDS) {
            if (store.nameTaken(accountId, seed.name(), null)) {
                continue;
            }
            ExplorerLine start = ExplorerLine.play(START, seed.start()).orElseThrow();
            long id = store.create(accountId, seed.name(), seed.color().value(), String.join(",", seed.start()), DEFAULT_TARGET, now);
            var moves = new ArrayList<StoredMove>();
            var known = new HashSet<String>();
            int ordinal = 0;
            for (List<String> line : seed.lines()) {
                ExplorerLine played = ExplorerLine.play(start.end(), line).orElseThrow();
                ExplorerPosition from = start.end();
                for (ExplorerLine.Step step : played.steps()) {
                    if (known.add(from.key() + " " + step.uci())) {
                        moves.add(new StoredMove(from.key(), step.uci(), step.san(),
                                step.position().key(), step.position().fen(), ordinal++));
                    }
                    from = step.position();
                }
            }
            store.addMoves(accountId, id, moves, now);
        }
    }
}
