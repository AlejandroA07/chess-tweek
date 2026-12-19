package com.chesstweek.training.internal.repertoire;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.random.RandomGenerator;

import io.github.wolfraam.chessgame.ChessGame;
import io.github.wolfraam.chessgame.move.Move;
import io.github.wolfraam.chessgame.notation.NotationType;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import com.chesstweek.shared.chess.ExplorerLine;
import com.chesstweek.shared.chess.ExplorerPosition;
import com.chesstweek.training.OpeningExplorer;
import com.chesstweek.training.OpeningNotes;
import com.chesstweek.training.RepertoireTrainer;
import com.chesstweek.training.Repertoires;
import com.chesstweek.training.internal.persistence.RepertoireStore;
import com.chesstweek.training.internal.persistence.RepertoireStore.StoredMove;
import com.chesstweek.training.internal.persistence.RepertoireStore.StoredRepertoire;
import com.chesstweek.training.internal.persistence.RepertoireTrainerStore;
import com.chesstweek.training.internal.persistence.RepertoireTrainerStore.Progress;
import com.chesstweek.training.internal.persistence.RepertoireTrainerStore.Return;
import com.chesstweek.training.internal.persistence.RepertoireTrainerStore.StoredSession;

/**
 * The repertoire trainer (Stage 12). A session is a small state machine kept in the database:
 * {@code pending} (the trainer's step: find the owner's move, or choose the opponent's reply),
 * {@code your_move}, {@code replay} (after a mistake), and {@code finished}. Engine and Lichess
 * work runs outside any transaction; each session is handled one request at a time.
 */
@Service
public class RepertoireTrainerService implements RepertoireTrainer {

    /** Days until a position comes back, by its streak of right answers (index = streak). */
    private static final int[] INTERVAL_DAYS = {1, 1, 3, 7, 14, 30};
    /** The most lines one step may begin before it gives up, so a repertoire with nothing to ask ends. */
    private static final int MAX_LINE_STARTS = 12;
    private static final int MAX_LINE_MOVES = ExplorerLine.MAX_MOVES;
    private static final int WEAKEST = 5;
    /** A mate outranks every centipawn score when two scores are compared. */
    private static final int MATE_VALUE = 100_000;

    private final RepertoireStore repertoires;
    private final RepertoireTrainerStore store;
    private final OpeningNotes notes;
    private final OpeningExplorer explorer;
    private final Clock clock;
    private final RandomGenerator random;
    private final ConcurrentHashMap<Long, Object> locks = new ConcurrentHashMap<>();

    @Autowired
    public RepertoireTrainerService(
            RepertoireStore repertoires, RepertoireTrainerStore store, OpeningNotes notes, OpeningExplorer explorer) {
        this(repertoires, store, notes, explorer, Clock.systemUTC(), RandomGenerator.getDefault());
    }

    RepertoireTrainerService(
            RepertoireStore repertoires,
            RepertoireTrainerStore store,
            OpeningNotes notes,
            OpeningExplorer explorer,
            Clock clock,
            RandomGenerator random) {
        this.repertoires = repertoires;
        this.store = store;
        this.notes = notes;
        this.explorer = explorer;
        this.clock = clock;
        this.random = random;
    }

    @Override
    public Drill start(String accountId, long repertoireId, String accessToken, Engine engine) {
        StoredRepertoire repertoire = repertoires.find(accountId, repertoireId)
                .orElseThrow(() -> new TrainerException(TrainerException.Reason.NOT_FOUND));
        long id = store.createSession(accountId, repertoireId, clock.instant());
        synchronized (lock(id)) {
            StoredSession session = store.session(accountId, id).orElseThrow();
            return new Context(accountId, repertoire, accessToken, engine).beginLine(session, null);
        }
    }

    @Override
    public Optional<Drill> current(String accountId, long sessionId) {
        return store.session(accountId, sessionId).flatMap(session -> repertoires.find(accountId, session.repertoireId())
                .map(repertoire -> new Context(accountId, repertoire, null, null).drill(session, false, null, null, null)));
    }

    @Override
    public Drill proceed(String accountId, long sessionId, String accessToken, Engine engine) {
        synchronized (lock(sessionId)) {
            StoredSession session = session(accountId, sessionId);
            Context context = context(accountId, session, accessToken, engine);
            if (session.stage().equals("finished")) {
                throw new TrainerException(TrainerException.Reason.FINISHED);
            }
            if (!session.stage().equals("pending")) {
                return context.drill(session, false, null, null, null);
            }
            return context.resolve(session, false, null);
        }
    }

    @Override
    public Drill answer(String accountId, long sessionId, String uci, String accessToken, Engine engine) {
        synchronized (lock(sessionId)) {
            StoredSession session = session(accountId, sessionId);
            if (session.stage().equals("finished")) {
                throw new TrainerException(TrainerException.Reason.FINISHED);
            }
            if (!session.stage().equals("your_move") && !session.stage().equals("replay")) {
                throw new TrainerException(TrainerException.Reason.WRONG_STAGE);
            }
            return context(accountId, session, accessToken, engine).answer(session, uci);
        }
    }

    @Override
    public Drill acceptBetterMove(String accountId, long sessionId, String uci) {
        synchronized (lock(sessionId)) {
            StoredSession session = session(accountId, sessionId);
            if (!session.stage().equals("replay") || session.betterUci() == null || !session.betterUci().equals(uci)) {
                throw new TrainerException(TrainerException.Reason.NO_BETTER_MOVE);
            }
            return context(accountId, session, null, null).replaceSavedMove(session, uci);
        }
    }

    @Override
    public Drill stop(String accountId, long sessionId) {
        synchronized (lock(sessionId)) {
            StoredSession session = session(accountId, sessionId);
            Context context = context(accountId, session, null, null);
            StoredSession finished = session.with("finished", session.line(), null, null);
            store.updateSession(accountId, finished, clock.instant());
            return context.drill(finished, false, null, null, null);
        }
    }

    @Override
    public Optional<Summary> summary(String accountId, long sessionId) {
        return store.session(accountId, sessionId).flatMap(session -> repertoires.find(accountId, session.repertoireId())
                .map(repertoire -> {
                    ExplorerLine startLine = RepertoireGraph.startLine(repertoire);
                    var weakest = new ArrayList<WeakPosition>();
                    for (Progress progress : store.weakest(accountId, repertoire.id(), WEAKEST)) {
                        ExplorerLine.play(startLine.end(), progress.line()).ifPresent(line -> weakest.add(new WeakPosition(
                                line.end().fen(), progress.line(), progress.wrongTotal(), progress.rightTotal())));
                    }
                    return new Summary(
                            session.id(),
                            repertoire.id(),
                            session.stage().equals("finished"),
                            session.answered(),
                            session.rightFirst(),
                            session.newPositions(),
                            store.countLearned(accountId, repertoire.id(), LEARNED_STREAK),
                            store.countKnown(accountId, repertoire.id()),
                            weakest);
                }));
    }

    private StoredSession session(String accountId, long sessionId) {
        return store.session(accountId, sessionId)
                .orElseThrow(() -> new TrainerException(TrainerException.Reason.NOT_FOUND));
    }

    private Context context(String accountId, StoredSession session, String accessToken, Engine engine) {
        StoredRepertoire repertoire = repertoires.find(accountId, session.repertoireId())
                .orElseThrow(() -> new TrainerException(TrainerException.Reason.NOT_FOUND));
        return new Context(accountId, repertoire, accessToken, engine);
    }

    private Object lock(long sessionId) {
        return locks.computeIfAbsent(sessionId, key -> new Object());
    }

    /** One request's work on one session of one repertoire. */
    private final class Context {

        private final String accountId;
        private final StoredRepertoire repertoire;
        private final String token;
        private final Engine engine;
        private final ExplorerLine startLine;

        Context(String accountId, StoredRepertoire repertoire, String token, Engine engine) {
            this.accountId = accountId;
            this.repertoire = repertoire;
            this.token = token;
            this.engine = engine;
            this.startLine = RepertoireGraph.startLine(repertoire);
        }

        /** Starts the next line, or ends the session after {@value RepertoireTrainer#SESSION_MOVES} answers. */
        Drill beginLine(StoredSession session, Feedback feedback) {
            if (session.answered() >= SESSION_MOVES) {
                return finish(session, feedback);
            }
            return resolve(nextLine(session), true, feedback);
        }

        /** Takes the session from {@code pending} to the owner's next move, saving what it finds. */
        Drill resolve(StoredSession session, boolean newLine, Feedback feedback) {
            int lineStarts = newLine ? 1 : 0;
            Set<String> rightAlready = store.answeredPositions(accountId, session.id(), true);
            while (true) {
                Optional<ExplorerLine> played = ExplorerLine.play(startLine.end(), session.line());
                if (played.isEmpty() || session.line().size() >= MAX_LINE_MOVES || !played.get().end().hasLegalMove()) {
                    // A line that cannot go on ends here.
                    if (++lineStarts > MAX_LINE_STARTS || session.answered() >= SESSION_MOVES) {
                        return finish(session, feedback);
                    }
                    session = nextLine(session);
                    newLine = true;
                    continue;
                }
                ExplorerPosition position = played.get().end();
                RepertoireGraph graph = graph();
                if (ownerToMove(position)) {
                    Optional<String> saved = graph.from(position.key()).stream().findFirst().map(StoredMove::uci);
                    String expected;
                    if (saved.isPresent()) {
                        expected = saved.get();
                    } else {
                        Found found = findOwnerMove(position, session.line());
                        if (found.problem() != null) {
                            return waiting(session, newLine, feedback, found.problem(), null);
                        }
                        expected = found.uci();
                        save(position, expected);
                        session = session.counted(session.answered(), session.rightFirst(), session.newPositions() + 1);
                    }
                    // In a new line, a position already answered right this session is played on.
                    if (rightAlready.contains(position.key())) {
                        session = session.with("pending", append(session.line(), expected), null, null);
                        continue;
                    }
                    StoredSession ready = session.with("your_move", session.line(), expected, null);
                    store.updateSession(accountId, ready, clock.instant());
                    return drill(ready, newLine, feedback, null, null);
                }
                Optional<ExplorerLine.Step> reply;
                if (token == null) {
                    // Without Lichess the stored lines are trained (owner decision 21).
                    reply = storedReply(position, graph);
                } else {
                    OpeningExplorer.Answer answer = explorer.lichess(
                            token, position, Repertoires.COVERAGE_SPEEDS, Repertoires.COVERAGE_RATINGS);
                    if (answer.status() != OpeningExplorer.Answer.Status.SUCCESS) {
                        Problem problem = answer.status() == OpeningExplorer.Answer.Status.RATE_LIMITED
                                ? Problem.LICHESS_RATE_LIMITED : Problem.LICHESS_UNAVAILABLE;
                        return waiting(session, newLine, feedback, problem, answer.retryAfterSeconds());
                    }
                    reply = chooseReply(position, answer.statistics());
                }
                if (reply.isEmpty()) {
                    // Played too rarely to prepare further: the line is covered.
                    if (++lineStarts > MAX_LINE_STARTS || session.answered() >= SESSION_MOVES) {
                        return finish(session, feedback);
                    }
                    session = nextLine(session);
                    newLine = true;
                    continue;
                }
                if (token != null) {
                    save(position, reply.get().uci());
                }
                if (feedback != null && feedback.right() && feedback.reply() == null && !newLine) {
                    feedback = new Feedback(true, feedback.played(), feedback.expected(), null, null, null, null, null,
                            new PlayedMove(reply.get().uci(), reply.get().san()));
                }
                session = session.with("pending", append(session.line(), reply.get().uci()), null, null);
            }
        }

        /**
         * The next line's start: a position answered wrong earlier in the session whose turn came,
         * then a position due again, then the repertoire's start.
         */
        private StoredSession nextLine(StoredSession session) {
            RepertoireGraph graph = graph();
            Optional<Return> target = store.takeRetry(accountId, session.id(), session.answered());
            while (target.isEmpty()) {
                List<Return> due = store.due(accountId, repertoire.id(), clock.instant(),
                        store.answeredPositions(accountId, session.id(), false), 1);
                if (due.isEmpty()) {
                    break;
                }
                if (reaches(graph, due.getFirst())) {
                    target = Optional.of(due.getFirst());
                } else {
                    // A position the repertoire no longer reaches (its saved move was replaced) is forgotten.
                    store.resetProgress(accountId, repertoire.id(), due.getFirst().positionKey());
                }
            }
            return session.with("pending", target.map(Return::line).orElse(List.of()), null, null);
        }

        Drill answer(StoredSession session, String uci) {
            ExplorerPosition position = position(session);
            Optional<ExplorerLine.Step> step = ExplorerLine.play(position, List.of(uci)).map(line -> line.steps().getFirst());
            if (step.isEmpty()) {
                throw new TrainerException(TrainerException.Reason.ILLEGAL_MOVE);
            }
            ExplorerLine.Step expectedStep = ExplorerLine.play(position, List.of(session.expectedUci()))
                    .map(line -> line.steps().getFirst())
                    .orElseThrow(() -> new IllegalStateException("The saved move is not legal"));
            var played = new PlayedMove(step.get().uci(), step.get().san());
            var expected = new PlayedMove(expectedStep.uci(), expectedStep.san());
            boolean right = played.uci().equals(expected.uci());
            if (session.stage().equals("replay")) {
                if (!right) {
                    return drill(session, false, new Feedback(false, played, expected, null, null, moveNote(position, expectedStep), null, null, null),
                            null, null);
                }
                // The right move after a mistake goes on without counting again.
                StoredSession next = session.with("pending", append(session.line(), expected.uci()), null, null);
                return resolve(next, false, new Feedback(true, played, expected, null, null, null, null, null, null));
            }
            Instant now = clock.instant();
            StoredSession counted = session.counted(
                    session.answered() + 1, session.rightFirst() + (right ? 1 : 0), session.newPositions());
            store.addAnswer(accountId, session.id(), session.answered(), position.key(), right);
            record(position, session.line(), right, now);
            if (right) {
                StoredSession next = counted.with("pending", append(session.line(), expected.uci()), null, null);
                store.updateSession(accountId, next, now);
                return resolve(next, false, new Feedback(true, played, expected, null, null, null, null, null, null));
            }
            store.addRetry(accountId, session.id(), new Return(position.key(), session.line()),
                    counted.answered() + RETRY_AFTER_ANSWERS);
            Evaluation evaluation = evaluate(position, played.uci(), expected.uci());
            PlayedMove better = null;
            Score betterScore = null;
            if (evaluation.best() != null && !evaluation.best().uci().equals(expected.uci())
                    && evaluation.expectedScore() != null
                    && value(evaluation.bestScore()) - value(evaluation.expectedScore()) >= BETTER_MOVE_CENTIPAWNS) {
                better = ExplorerLine.play(position, List.of(evaluation.best().uci()))
                        .map(line -> new PlayedMove(line.steps().getFirst().uci(), line.steps().getFirst().san()))
                        .orElse(null);
                betterScore = better == null ? null : evaluation.bestScore();
            }
            StoredSession replay = counted.with("replay", session.line(), expected.uci(), better == null ? null : better.uci());
            store.updateSession(accountId, replay, now);
            return drill(replay, false, new Feedback(false, played, expected, evaluation.playedScore(),
                    evaluation.expectedScore(), moveNote(position, expectedStep), better, betterScore, null), null, null);
        }

        Drill replaceSavedMove(StoredSession session, String uci) {
            ExplorerPosition position = position(session);
            RepertoireGraph graph = graph();
            Optional<StoredMove> old = graph.from(position.key()).stream().findFirst();
            Instant now = clock.instant();
            if (old.isPresent()) {
                // The old move and every move only it led to go; positions still reached another way stay.
                Set<String> kept = RepertoireGraph.reachable(graph.start().key(), graph.byFrom(), old.get());
                var gone = new ArrayList<StoredMove>();
                for (StoredMove move : graph.all()) {
                    if (move == old.get() || !kept.contains(move.positionKey())) {
                        gone.add(move);
                    }
                }
                repertoires.removeMoves(accountId, repertoire.id(), gone, now);
            }
            save(position, uci);
            store.resetProgress(accountId, repertoire.id(), position.key());
            StoredSession replay = session.with("replay", session.line(), uci, null);
            store.updateSession(accountId, replay, now);
            return drill(replay, false, null, null, null);
        }

        Drill finish(StoredSession session, Feedback feedback) {
            StoredSession finished = session.with("finished", session.line(), null, null);
            store.updateSession(accountId, finished, clock.instant());
            return drill(finished, false, feedback, null, null);
        }

        private Drill waiting(StoredSession session, boolean newLine, Feedback feedback, Problem problem, Long retryAfter) {
            StoredSession pending = session.with("pending", session.line(), null, null);
            store.updateSession(accountId, pending, clock.instant());
            return drill(pending, newLine, feedback, problem, retryAfter);
        }

        Drill drill(StoredSession session, boolean newLine, Feedback feedback, Problem problem, Long retryAfter) {
            ExplorerPosition position = ExplorerLine.play(startLine.end(), session.line())
                    .map(ExplorerLine::end)
                    .orElse(startLine.end());
            Stage stage = switch (session.stage()) {
                case "your_move" -> Stage.YOUR_MOVE;
                case "replay" -> Stage.REPLAY;
                case "finished" -> Stage.FINISHED;
                default -> Stage.PENDING;
            };
            return new Drill(
                    session.id(),
                    repertoire.id(),
                    repertoire.name(),
                    repertoire.color(),
                    stage,
                    startLine.end().fen(),
                    session.line(),
                    position.fen(),
                    newLine,
                    session.answered(),
                    SESSION_MOVES,
                    feedback,
                    problem,
                    retryAfter,
                    stage == Stage.FINISHED ? null : note(position));
        }

        /** The repertoire's fixed move for this turn when it is legal, otherwise Stockfish's best. */
        private Found findOwnerMove(ExplorerPosition position, List<String> line) {
            Optional<String> fixed = fixedMove(position, line);
            if (fixed.isPresent()) {
                return new Found(fixed.get(), null);
            }
            Search search = engine.best(position, true);
            if (search.status() != EngineStatus.READY) {
                return new Found(null, problem(search.status()));
            }
            if (ExplorerLine.play(position, List.of(search.uci())).isEmpty()) {
                // Engine output is untrusted: a move that is not legal here is not saved.
                return new Found(null, Problem.ENGINE_FAILED);
            }
            return new Found(search.uci(), null);
        }

        private Optional<String> fixedMove(ExplorerPosition position, List<String> line) {
            List<String> fixed = repertoire.fixedMoves().isEmpty()
                    ? List.of() : Arrays.asList(repertoire.fixedMoves().split(","));
            int plies = startLine.steps().size() + line.size();
            // The owner's moves before this one: White moves on even plies, Black on odd ones.
            int ownMovesBefore = repertoire.color() == Repertoires.Color.WHITE ? (plies + 1) / 2 : plies / 2;
            if (ownMovesBefore >= fixed.size()) {
                return Optional.empty();
            }
            try {
                var game = new ChessGame(position.fen());
                Move move = game.getMove(NotationType.SAN, fixed.get(ownMovesBefore));
                return move != null && game.isLegalMove(move)
                        ? Optional.of(game.getNotation(NotationType.UCI, move)) : Optional.empty();
            } catch (RuntimeException notLegalHere) {
                return Optional.empty();
            }
        }

        /**
         * Without Lichess, the other side's reply is one the repertoire already holds from this
         * position, chosen at random; none means the stored line ends here.
         */
        private Optional<ExplorerLine.Step> storedReply(ExplorerPosition position, RepertoireGraph graph) {
            List<ExplorerLine.Step> stored = graph.from(position.key()).stream()
                    .flatMap(move -> ExplorerLine.play(position, List.of(move.uci())).stream())
                    .map(line -> line.steps().getFirst())
                    .toList();
            return stored.isEmpty() ? Optional.empty() : Optional.of(stored.get(random.nextInt(stored.size())));
        }

        /** One of the most played replies that reach the target, at random by how often each is played. */
        private Optional<ExplorerLine.Step> chooseReply(ExplorerPosition position, OpeningExplorer.Statistics statistics) {
            if (games(statistics.results()) < repertoire.coverageTarget()) {
                return Optional.empty();
            }
            var candidates = new ArrayList<ExplorerLine.Step>();
            var weights = new ArrayList<Long>();
            statistics.moves().stream()
                    .sorted(Comparator.comparingLong((OpeningExplorer.NextMove move) -> games(move.results())).reversed())
                    .filter(move -> games(move.results()) >= repertoire.coverageTarget())
                    .limit(OPPONENT_REPLIES)
                    .forEach(move -> ExplorerLine.play(position, List.of(move.uci())).ifPresent(line -> {
                        candidates.add(line.steps().getFirst());
                        weights.add(games(move.results()));
                    }));
            if (candidates.isEmpty()) {
                return Optional.empty();
            }
            long total = weights.stream().mapToLong(Long::longValue).sum();
            long pick = random.nextLong(total);
            for (int i = 0; i < candidates.size(); i++) {
                pick -= weights.get(i);
                if (pick < 0) {
                    return Optional.of(candidates.get(i));
                }
            }
            return Optional.of(candidates.getLast());
        }

        /** Updates a position's spaced repetition after a first answer. */
        private void record(ExplorerPosition position, List<String> line, boolean right, Instant now) {
            long today = Math.floorDiv(now.toEpochMilli(), Duration.ofDays(1).toMillis());
            Progress old = store.progress(accountId, repertoire.id(), position.key())
                    .orElse(new Progress(position.key(), line, 0, null, now, 0, 0));
            Progress next;
            if (right) {
                // At most one step a day, so learning takes five different days.
                boolean newDay = old.lastRightDay() == null || old.lastRightDay() != today;
                int streak = newDay ? old.streak() + 1 : old.streak();
                int days = INTERVAL_DAYS[Math.min(streak, INTERVAL_DAYS.length - 1)];
                next = new Progress(position.key(), old.line(), streak, newDay ? Long.valueOf(today) : old.lastRightDay(),
                        now.plus(Duration.ofDays(days)), old.rightTotal() + 1, old.wrongTotal());
            } else {
                next = new Progress(position.key(), old.line(), 0, old.lastRightDay(),
                        now.plus(Duration.ofDays(1)), old.rightTotal(), old.wrongTotal() + 1);
            }
            store.saveProgress(accountId, repertoire.id(), next);
        }

        /** Stockfish's view of a mistake: its best move here, and the played and saved moves' scores. */
        private Evaluation evaluate(ExplorerPosition position, String playedUci, String expectedUci) {
            Search best = engine.best(position, true);
            if (best.status() != EngineStatus.READY) {
                return new Evaluation(null, null, null, null);
            }
            Score bestScore = ownerScore(best);
            Score playedScore = scoreAfter(position, playedUci);
            Score expectedScore = best.uci().equals(expectedUci) ? bestScore : scoreAfter(position, expectedUci);
            return new Evaluation(best, bestScore, playedScore, expectedScore);
        }

        /** The owner's score after a move: Stockfish's quick search from the position it reaches. */
        private Score scoreAfter(ExplorerPosition position, String uci) {
            ExplorerPosition after = ExplorerLine.play(position, List.of(uci)).orElseThrow().end();
            if (!after.hasLegalMove()) {
                return null;
            }
            Search search = engine.best(after, false);
            return search.status() == EngineStatus.READY ? ownerScore(search) : null;
        }

        private Score ownerScore(Search search) {
            int sign = repertoire.color() == Repertoires.Color.WHITE ? 1 : -1;
            return search.mate() != null
                    ? new Score(null, sign * search.mate())
                    : new Score(sign * search.centipawns(), null);
        }

        private void save(ExplorerPosition position, String uci) {
            ExplorerLine.Step step = ExplorerLine.play(position, List.of(uci)).orElseThrow().steps().getFirst();
            repertoires.addMoves(accountId, repertoire.id(), List.of(new StoredMove(
                    position.key(), step.uci(), step.san(), step.position().key(), step.position().fen(),
                    graph().nextOrdinal())), clock.instant());
        }

        private boolean reaches(RepertoireGraph graph, Return target) {
            return ExplorerLine.play(startLine.end(), target.line())
                    .map(line -> graph.reachable().contains(line.end().key()) && line.end().key().equals(target.positionKey()))
                    .orElse(false);
        }

        private ExplorerPosition position(StoredSession session) {
            return ExplorerLine.play(startLine.end(), session.line())
                    .orElseThrow(() -> new IllegalStateException("The session's line is not legal"))
                    .end();
        }

        private boolean ownerToMove(ExplorerPosition position) {
            return position.whiteToMove() == (repertoire.color() == Repertoires.Color.WHITE);
        }

        private RepertoireGraph graph() {
            return RepertoireGraph.of(startLine, repertoires.moves(accountId, repertoire.id()));
        }

        /** The note that explains the right move: the one after it, or else the one here. */
        private String moveNote(ExplorerPosition position, ExplorerLine.Step right) {
            String after = note(right.position());
            return after != null ? after : note(position);
        }

        private String note(ExplorerPosition position) {
            return notes.note(accountId, position)
                    .map(OpeningNotes.Note::text)
                    .filter(text -> !text.isBlank())
                    .orElse(null);
        }
    }

    private record Found(String uci, Problem problem) {}

    private record Evaluation(Search best, Score bestScore, Score playedScore, Score expectedScore) {}

    private static List<String> append(List<String> line, String uci) {
        var next = new ArrayList<>(line);
        next.add(uci);
        return next;
    }

    private static long games(OpeningExplorer.Results results) {
        return results.white() + results.draws() + results.black();
    }

    /** A score as one number for comparing: centipawns, or a mate beyond any centipawn score. */
    private static int value(Score score) {
        if (score.mate() == null) {
            return score.centipawns();
        }
        return score.mate() > 0 ? MATE_VALUE - score.mate() : -MATE_VALUE - score.mate();
    }

    private static Problem problem(EngineStatus status) {
        return switch (status) {
            case NO_PROFILE -> Problem.ENGINE_NO_PROFILE;
            case PROFILE_OUTDATED -> Problem.ENGINE_PROFILE_OUTDATED;
            case ENGINE_BUSY -> Problem.ENGINE_BUSY;
            case ENGINE_UNAVAILABLE -> Problem.ENGINE_UNAVAILABLE;
            case READY, FAILED -> Problem.ENGINE_FAILED;
        };
    }
}
