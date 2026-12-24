package com.chesstweek.openings.application;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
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

import com.chesstweek.openings.api.OpeningExplorer;
import com.chesstweek.openings.api.OpeningNotes;
import com.chesstweek.openings.api.Repertoires.RepertoireException.Reason;
import com.chesstweek.openings.api.Repertoires;
import com.chesstweek.openings.application.RepertoireStore.StoredMove;
import com.chesstweek.openings.application.RepertoireStore.StoredRepertoire;
import com.chesstweek.openings.application.RepertoireStore;
import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;

@Service
public class RepertoireService implements Repertoires {

    /** The most positions one coverage check looks up, and how long it may take. */
    static final int MAX_COVERAGE_POSITIONS = 600;
    static final Duration COVERAGE_BUDGET = Duration.ofSeconds(25);

    private static final ExplorerPosition START = ExplorerPosition.parse(RepertoirePgn.START_FEN).orElseThrow();

    /**
     * The starting repertoires: a name, a colour, start moves, the owner's fixed moves in SAN (the
     * trainer plays them whenever legal), and lines of prepared moves.
     */
    private record Seed(String name, Color color, List<String> start, List<String> fixed, List<List<String>> lines) {}

    private static final List<Seed> SEEDS = List.of(
            new Seed("London System", Color.WHITE, List.of(), List.of("d4", "Bf4"), List.of(
                    List.of("d2d4", "d7d5", "c1f4"),
                    List.of("d2d4", "g8f6", "c1f4"))),
            new Seed("Caro-Kann Defense", Color.BLACK, List.of("e2e4"), List.of("c6", "d5"), List.of(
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
        long id = store.create(accountId, cleanName, color, start, "", DEFAULT_TARGET, clock.instant());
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
    public Optional<String> exportPgn(String accountId, long id) {
        return store.find(accountId, id).map(repertoire -> RepertoirePgn.write(
                repertoire.name(),
                repertoire.color(),
                graph(accountId, repertoire),
                position -> visibleNote(accountId, position)));
    }

    @Override
    public Coverage coverage(String accountId, long id, String accessToken) {
        Objects.requireNonNull(accessToken);
        StoredRepertoire repertoire = found(accountId, id);
        RepertoireGraph graph = graph(accountId, repertoire);
        var walk = new CoverageWalk(repertoire, graph, accessToken, clock.instant().plus(COVERAGE_BUDGET));
        walk.visit(graph.start(), new ArrayList<>());
        long startGames = walk.startGames == null ? 0 : walk.startGames;
        List<Gap> gaps = List.copyOf(walk.gaps.values());
        long gapGames = gaps.stream().mapToLong(Gap::games).sum();
        // A stopped check has not found every gap yet, so its percentage is an upper bound.
        int percent = startGames <= 0 ? (walk.stop == CoverageStop.COMPLETE ? 100 : 0)
                : (int) Math.max(0, Math.min(100, Math.floor(100.0 * (startGames - gapGames) / startGames)));
        return new Coverage(
                repertoire.coverageTarget(),
                startGames,
                percent,
                walk.stop,
                walk.retryAfterSeconds,
                walk.checked,
                gaps);
    }

    private final class CoverageWalk {

        private final StoredRepertoire repertoire;
        private final RepertoireGraph graph;
        private final String token;
        private final Instant deadline;
        private final Set<String> visited = new HashSet<>();
        /** The SAN of each move in the path being visited, in step with it. */
        private final Deque<String> sans = new ArrayDeque<>();
        /** Gaps in repertoire order; reply gaps by the position they reach, so each is counted once. */
        private final Map<String, Gap> gaps = new LinkedHashMap<>();
        private Long startGames;
        private CoverageStop stop = CoverageStop.COMPLETE;
        private Long retryAfterSeconds;
        private int checked;

        CoverageWalk(StoredRepertoire repertoire, RepertoireGraph graph, String token, Instant deadline) {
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
                    gaps.put("own " + position.key(), new Gap(GapKind.OWN_MOVE, path, position.fen(), sans.peekLast(), null, null, games));
                    return;
                }
            } else {
                var replies = new ArrayList<>(statistics.moves());
                replies.sort((first, second) -> Long.compare(games(second.results()), games(first.results())));
                unlisted(position, path, games, replies);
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
                        // Replies from different positions into one position are one gap: preparing one answers all.
                        gaps.merge("reply " + step.get().position().key(),
                                new Gap(GapKind.REPLY, path, position.fen(), sans.peekLast(), step.get().uci(), step.get().san(),
                                        replyGames),
                                (first, second) -> new Gap(first.kind(), first.path(), first.fen(), first.afterSan(), first.uci(), first.san(),
                                        first.games() + second.games()));
                    }
                }
            }
            for (StoredMove move : prepared) {
                path.add(move.uci());
                sans.addLast(move.san());
                visit(RepertoireGraph.after(position, move), path);
                sans.removeLast();
                path.removeLast();
            }
        }

        /**
         * The explorer lists only its most played replies. When even the least played one it lists
         * reaches the target, a reply it leaves out may too; when the games it leaves out reach the
         * target together, they are one gap at this position.
         */
        private void unlisted(ExplorerPosition position, List<String> path, long games, List<OpeningExplorer.NextMove> replies) {
            if (replies.size() < OpeningExplorer.LISTED_MOVES
                    || games(replies.getLast().results()) < repertoire.coverageTarget()) {
                return;
            }
            long listed = replies.stream().mapToLong(reply -> games(reply.results())).sum();
            long left = games - listed;
            if (left >= repertoire.coverageTarget()) {
                gaps.put("unlisted " + position.key(), new Gap(GapKind.UNLISTED, path, position.fen(), sans.peekLast(), null, null, left));
            }
        }
    }

    private static long games(OpeningExplorer.Results results) {
        return results.white() + results.draws() + results.black();
    }

    private RepertoireGraph graph(String accountId, StoredRepertoire repertoire) {
        return RepertoireGraph.of(RepertoireGraph.startLine(repertoire), store.moves(accountId, repertoire.id()));
    }

    /** The note that shows at a position; a starter note the owner hid shows nothing. */
    private Optional<String> visibleNote(String accountId, ExplorerPosition position) {
        return notes.note(accountId, position)
                .map(OpeningNotes.Note::text)
                .filter(text -> !text.isBlank());
    }


    private Detail detail(String accountId, StoredRepertoire repertoire) {
        RepertoireGraph graph = graph(accountId, repertoire);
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
            RepertoireGraph graph, StoredRepertoire repertoire, ExplorerPosition position, Set<String> visited, List<Move> moves) {
        if (!visited.add(position.key())) {
            return;
        }
        boolean owner = ownerToMove(repertoire, position);
        for (StoredMove move : graph.from(position.key())) {
            ExplorerPosition child = RepertoireGraph.after(position, move);
            moves.add(new Move(position.fen(), move.uci(), move.san(), child.fen(), owner));
            collect(graph, repertoire, child, visited, moves);
        }
    }

    private Summary summary(String accountId, StoredRepertoire repertoire) {
        return summary(repertoire, RepertoireGraph.startLine(repertoire), store.moveCount(accountId, repertoire.id()));
    }

    private static Summary summary(StoredRepertoire repertoire, ExplorerLine startLine, int moveCount) {
        return new Summary(
                repertoire.id(),
                repertoire.name(),
                repertoire.color(),
                startLine.steps().stream().map(ExplorerLine.Step::san).toList(),
                moveCount,
                repertoire.coverageTarget(),
                repertoire.updatedAt());
    }

    private static boolean ownerToMove(StoredRepertoire repertoire, ExplorerPosition position) {
        return position.whiteToMove() == (repertoire.color() == Color.WHITE);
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
            long id = store.create(accountId, seed.name(), seed.color(), String.join(",", seed.start()),
                    String.join(",", seed.fixed()), DEFAULT_TARGET, now);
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
