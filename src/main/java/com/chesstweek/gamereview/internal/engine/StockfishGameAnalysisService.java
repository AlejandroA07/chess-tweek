package com.chesstweek.gamereview.internal.engine;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.Executor;
import java.util.function.Supplier;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import com.chesstweek.gamereview.AnalysisCompletionListener;
import com.chesstweek.gamereview.CatalogGame;
import com.chesstweek.gamereview.EngineProfile;
import com.chesstweek.gamereview.EngineStatus;
import com.chesstweek.gamereview.GameAnalysis;
import com.chesstweek.gamereview.GameRef;
import com.chesstweek.gamereview.internal.analysis.Evaluation;
import com.chesstweek.gamereview.internal.analysis.GamePhases;
import com.chesstweek.gamereview.internal.analysis.MoveRules;
import com.chesstweek.gamereview.internal.analysis.ReplayedGame;
import com.chesstweek.gamereview.internal.analysis.TwoPassAnalysis;
import com.chesstweek.gamereview.internal.persistence.AnalysisVersionReader;
import com.chesstweek.gamereview.internal.persistence.AnalysisVersionStore;
import com.chesstweek.gamereview.internal.persistence.EngineProfileStore;
import com.chesstweek.gamereview.internal.persistence.GameLookup;

/**
 * Runs one owner-requested analysis at a time in the background. The engine runs with the
 * stored profile's settings and node budgets, and only when it is the engine that was
 * benchmarked. Findings are stored only after every search succeeded, in one transaction, as
 * one new version per analyzed side; a failed or canceled analysis stores nothing. A side that
 * already has a stored version is never analyzed again. Completion listeners hear about each
 * stored analysis after its job is reported as completed.
 *
 * <p>Automatic analysis is unattended background work with its own job slot: the owner's moves
 * only, on {@link #AUTOMATIC_THREADS} thread with the profile's node budgets, on a
 * lower-priority engine that yields whenever the owner needs it. Node budgets fix how much each
 * search examines, so the thread count changes only how long a search takes, and a version
 * still references the measured profile. It starts only when no other analysis is running, and
 * an owner-requested analysis asks a running automatic one to yield; the yielded one ends
 * canceled and stores nothing.
 */
@Service
class StockfishGameAnalysisService implements GameAnalysis, AutomaticJobs {

    static final Duration SETTINGS_TIMEOUT = Duration.ofSeconds(15);
    static final Duration SEARCH_TIMEOUT = Duration.ofSeconds(60);
    static final int AUTOMATIC_THREADS = 1;
    private static final Logger LOG = LoggerFactory.getLogger(StockfishGameAnalysisService.class);

    private final StockfishEngineAccess engine;
    private final GameLookup catalog;
    private final EngineProfileStore profiles;
    private final AnalysisVersionStore versions;
    private final AnalysisVersionReader stored;
    private final Supplier<List<AnalysisCompletionListener>> listeners;
    private final Executor executor;
    private final Clock clock;
    private final Object jobLock = new Object();
    private RunningJob latest;
    private RunningJob automatic;

    @Autowired
    StockfishGameAnalysisService(
            StockfishEngineAccess engine,
            GameLookup catalog,
            EngineProfileStore profiles,
            AnalysisVersionStore versions,
            AnalysisVersionReader stored,
            ObjectProvider<AnalysisCompletionListener> listeners) {
        this(engine, catalog, profiles, versions, stored,
                () -> listeners.orderedStream().toList(),
                task -> Thread.ofVirtual().name("game-analysis").start(task),
                Clock.systemUTC());
    }

    StockfishGameAnalysisService(
            StockfishEngineAccess engine,
            GameLookup catalog,
            EngineProfileStore profiles,
            AnalysisVersionStore versions,
            AnalysisVersionReader stored,
            List<AnalysisCompletionListener> listeners,
            Executor executor,
            Clock clock) {
        this(engine, catalog, profiles, versions, stored, () -> List.copyOf(listeners), executor,
                clock);
    }

    private StockfishGameAnalysisService(
            StockfishEngineAccess engine,
            GameLookup catalog,
            EngineProfileStore profiles,
            AnalysisVersionStore versions,
            AnalysisVersionReader stored,
            Supplier<List<AnalysisCompletionListener>> listeners,
            Executor executor,
            Clock clock) {
        this.engine = engine;
        this.catalog = catalog;
        this.profiles = profiles;
        this.versions = versions;
        this.stored = stored;
        this.listeners = listeners;
        this.executor = executor;
        this.clock = clock;
    }

    @Override
    public StartResult start(String accountId, GameRef gameRef, Perspective perspective) {
        return start(accountId, gameRef, perspective, false);
    }

    /**
     * Starts an automatic analysis of the owner's moves in {@code gameRef}, only when no other
     * analysis is running.
     */
    @Override
    public StartResult startAutomatic(String accountId, GameRef gameRef) {
        return start(accountId, gameRef, Perspective.MY_MOVES, true);
    }

    /** The automatic analysis running, or the most recent finished one, of the account. */
    @Override
    public Optional<Job> currentAutomatic(String accountId) {
        synchronized (jobLock) {
            return automatic != null && automatic.accountId.equals(accountId)
                    ? Optional.of(automatic.snapshot())
                    : Optional.empty();
        }
    }

    /** Asks the account's running automatic analysis to stop after its current search. */
    @Override
    public void cancelAutomatic(String accountId) {
        synchronized (jobLock) {
            if (automatic != null && automatic.accountId.equals(accountId)) {
                automatic.cancelRequested = true;
            }
        }
    }

    private StartResult start(
            String accountId, GameRef gameRef, Perspective perspective, boolean unattended) {
        CatalogGame game = catalog.find(accountId, gameRef).orElse(null);
        if (game == null) {
            return new StartResult(StartResult.Outcome.GAME_NOT_FOUND, null);
        }
        if (!game.analysisEligible()) {
            return new StartResult(StartResult.Outcome.NOT_ELIGIBLE, null);
        }
        ReplayedGame replay;
        try {
            replay = ReplayedGame.fromSan(game.movesSan());
        } catch (IllegalArgumentException exception) {
            return new StartResult(StartResult.Outcome.NOT_ELIGIBLE, null);
        }
        EngineProfile profile = profiles.latest().orElse(null);
        if (profile == null) {
            return new StartResult(StartResult.Outcome.NO_PROFILE, null);
        }
        RunningJob job;
        synchronized (jobLock) {
            boolean automaticRunning = automatic != null && automatic.isRunning();
            if ((latest != null && latest.isRunning()) || (unattended && automaticRunning)) {
                return new StartResult(StartResult.Outcome.BUSY, null);
            }
            // Checked under the lock so a just-finished analysis of the same side is seen.
            if (alreadyAnalyzed(accountId, game.ref(), perspective)) {
                return new StartResult(StartResult.Outcome.ALREADY_ANALYZED, null);
            }
            job = new RunningJob(accountId, game.ref(), perspective, unattended, now());
            if (unattended) {
                automatic = job;
            } else {
                if (automaticRunning) {
                    // The owner comes first; the automatic analysis yields the engine.
                    automatic.cancelRequested = true;
                }
                latest = job;
            }
        }
        try {
            executor.execute(() -> run(job, game, replay, profile));
        } catch (RuntimeException exception) {
            job.fail(Failure.ENGINE_FAILED, now());
        }
        return new StartResult(StartResult.Outcome.STARTED, job.snapshot());
    }

    @Override
    public Optional<Job> current(String accountId) {
        synchronized (jobLock) {
            return latest != null && latest.accountId.equals(accountId)
                    ? Optional.of(latest.snapshot())
                    : Optional.empty();
        }
    }

    @Override
    public Optional<Job> cancel(String accountId) {
        synchronized (jobLock) {
            if (latest == null || !latest.accountId.equals(accountId) || !latest.isRunning()) {
                return Optional.empty();
            }
            latest.cancelRequested = true;
            return Optional.of(latest.snapshot());
        }
    }

    private void run(RunningJob job, CatalogGame game, ReplayedGame replay, EngineProfile profile) {
        try {
            GamePhases phases = GamePhases.of(game.phaseDivision(), replay);
            Set<ReplayedGame.Color> sides = sides(job.perspective, color(game.ownerColor()));
            StockfishEngineAccess.EngineTask<EngineRun> task = (connection, engineName) ->
                    analyze(connection, engineName, profile, replay, phases, sides, job);
            var outcome = job.automatic
                    ? engine.withReadyEngineInBackground(() -> job.cancelRequested = true, task)
                    : engine.withReadyEngine(task);
            if (outcome.status().state() == EngineStatus.State.BUSY) {
                job.fail(Failure.ENGINE_BUSY, now());
                return;
            }
            if (outcome.status().state() != EngineStatus.State.READY) {
                job.fail(Failure.ENGINE_UNAVAILABLE, now());
                return;
            }
            EngineRun result = outcome.value();
            if (result == null) {
                job.fail(Failure.ENGINE_FAILED, now());
                return;
            }
            switch (result.ending()) {
                case PROFILE_OUTDATED -> job.fail(Failure.PROFILE_OUTDATED, now());
                case CANCELED -> job.finish(State.CANCELED, null, List.of(), now());
                case SEARCH_FAILED -> job.fail(Failure.ENGINE_FAILED, now());
                case COMPLETED -> store(job, game, profile, phases, result.findings());
            }
        } catch (RuntimeException exception) {
            job.fail(Failure.ENGINE_FAILED, now());
        } finally {
            // Whatever happened, the slot must never stay running and block later analyses.
            job.failIfRunning(Failure.ENGINE_FAILED, now());
        }
    }

    private EngineRun analyze(
            UciConnection connection,
            String engineName,
            EngineProfile profile,
            ReplayedGame replay,
            GamePhases phases,
            Set<ReplayedGame.Color> sides,
            RunningJob job) throws UciConnection.UciException {
        if (!engineName.equals(profile.engineName())) {
            return EngineRun.ended(EngineRun.Ending.PROFILE_OUTDATED);
        }
        int threads = job.automatic ? AUTOMATIC_THREADS : profile.threads();
        connection.send("setoption name Threads value " + threads);
        connection.send("setoption name Hash value " + profile.hashMb());
        connection.send("setoption name MultiPV value " + profile.multiPv());
        connection.send("setoption name UCI_ShowWDL value true");
        connection.send("ucinewgame");
        connection.send("isready");
        connection.awaitLine("readyok"::equals, line -> {}, SETTINGS_TIMEOUT);
        TwoPassAnalysis.PositionSearch search = (position, nodes) -> search(connection, job, position, nodes);
        try {
            List<TwoPassAnalysis.MoveFinding> findings =
                    new TwoPassAnalysis(search, profile.quickNodes(), profile.deepNodes())
                            .analyze(replay, phases, sides, job);
            return new EngineRun(EngineRun.Ending.COMPLETED, findings);
        } catch (TwoPassAnalysis.SearchFailedException exception) {
            return EngineRun.ended(job.cancelRequested
                    ? EngineRun.Ending.CANCELED
                    : EngineRun.Ending.SEARCH_FAILED);
        }
    }

    private static Evaluation search(
            UciConnection connection, RunningJob job, ReplayedGame.Position position, long nodes)
            throws TwoPassAnalysis.SearchFailedException {
        if (job.cancelRequested) {
            throw new TwoPassAnalysis.SearchFailedException("Analysis canceled");
        }
        List<String> moves = position.movesFromStart();
        try {
            connection.send(moves.isEmpty()
                    ? "position startpos"
                    : "position startpos moves " + String.join(" ", moves));
            connection.send("go nodes " + nodes);
            var output = new UciSearchOutput();
            String bestMove = connection.awaitLine(
                    line -> line.startsWith("bestmove "), output::accept, SEARCH_TIMEOUT);
            Evaluation evaluation = output.finish(bestMove);
            if (evaluation == null) {
                throw new TwoPassAnalysis.SearchFailedException("Engine gave no usable evaluation");
            }
            return evaluation;
        } catch (UciConnection.UciException exception) {
            throw new TwoPassAnalysis.SearchFailedException("Engine search failed");
        }
    }

    private void store(
            RunningJob job,
            CatalogGame game,
            EngineProfile profile,
            GamePhases phases,
            List<TwoPassAnalysis.MoveFinding> findings) {
        if (job.cancelRequested) {
            job.finish(State.CANCELED, null, List.of(), now());
            return;
        }
        job.saving();
        ReplayedGame.Color owner = color(game.ownerColor());
        Instant completedAt = now();
        Set<ReplayedGame.Color> requested = sides(job.perspective, owner);
        var newVersions = new ArrayList<AnalysisVersionStore.NewVersion>();
        // The owner's version is always stored first, so ids follow a stable order.
        for (ReplayedGame.Color side : List.of(owner, opponent(owner))) {
            if (!requested.contains(side)) {
                continue;
            }
            boolean ownerSide = side == owner;
            newVersions.add(new AnalysisVersionStore.NewVersion(
                    job.accountId,
                    game.ref(),
                    ownerSide ? AnalysisVersionStore.Side.OWNER : AnalysisVersionStore.Side.OPPONENT,
                    job.perspective,
                    side == ReplayedGame.Color.WHITE ? CatalogGame.Color.WHITE : CatalogGame.Color.BLACK,
                    profile.id(),
                    MoveRules.RULES_VERSION,
                    phases,
                    findings.stream().filter(finding -> finding.move().mover() == side).toList(),
                    job.startedAt,
                    completedAt));
        }
        List<Long> ids;
        try {
            ids = versions.saveAll(newVersions);
        } catch (RuntimeException exception) {
            job.fail(Failure.STORAGE_FAILED, now());
            return;
        }
        job.finish(State.COMPLETED, null, ids, now());
        notifyCompleted(job);
    }

    private boolean alreadyAnalyzed(String accountId, GameRef game, Perspective perspective) {
        List<AnalysisVersionStore.Side> requested = switch (perspective) {
            case MY_MOVES -> List.of(AnalysisVersionStore.Side.OWNER);
            case OPPONENT_MOVES -> List.of(AnalysisVersionStore.Side.OPPONENT);
            case BOTH -> List.of(AnalysisVersionStore.Side.OWNER, AnalysisVersionStore.Side.OPPONENT);
        };
        return requested.stream()
                .anyMatch(side -> stored.newest(accountId, game, side).isPresent());
    }

    /** Every listener runs; a failing one is logged and never changes the completed job. */
    private void notifyCompleted(RunningJob job) {
        for (AnalysisCompletionListener listener : listeners.get()) {
            try {
                listener.completed(job.accountId, job.game, job.perspective);
            } catch (RuntimeException exception) {
                LOG.warn("An analysis completion listener failed", exception);
            }
        }
    }

    static Set<ReplayedGame.Color> sides(Perspective perspective, ReplayedGame.Color owner) {
        return switch (perspective) {
            case MY_MOVES -> EnumSet.of(owner);
            case OPPONENT_MOVES -> EnumSet.of(opponent(owner));
            case BOTH -> EnumSet.allOf(ReplayedGame.Color.class);
        };
    }

    private static ReplayedGame.Color opponent(ReplayedGame.Color color) {
        return color == ReplayedGame.Color.WHITE ? ReplayedGame.Color.BLACK : ReplayedGame.Color.WHITE;
    }

    private static ReplayedGame.Color color(CatalogGame.Color color) {
        return color == CatalogGame.Color.WHITE ? ReplayedGame.Color.WHITE : ReplayedGame.Color.BLACK;
    }

    private Instant now() {
        return clock.instant().truncatedTo(ChronoUnit.MILLIS);
    }

    private record EngineRun(Ending ending, List<TwoPassAnalysis.MoveFinding> findings) {

        static EngineRun ended(Ending ending) {
            return new EngineRun(ending, List.of());
        }

        enum Ending {
            COMPLETED,
            CANCELED,
            SEARCH_FAILED,
            PROFILE_OUTDATED
        }
    }

    /**
     * Mutable progress of the analysis in flight; read only through {@link #snapshot()}. Its own
     * monitor guards its fields. The service's {@code jobLock} only guards which job is latest,
     * and is always taken before this monitor, never after.
     */
    private static final class RunningJob implements TwoPassAnalysis.Progress {

        private final String accountId;
        private final GameRef game;
        private final Perspective perspective;
        private final boolean automatic;
        private final Instant startedAt;
        private volatile boolean cancelRequested;
        private State state = State.RUNNING;
        private Pass pass = Pass.STARTING;
        private int judged;
        private int total;
        private Failure failure;
        private Instant finishedAt;
        private List<Long> versionIds = List.of();

        RunningJob(
                String accountId,
                GameRef game,
                Perspective perspective,
                boolean automatic,
                Instant startedAt) {
            this.accountId = accountId;
            this.game = game;
            this.perspective = perspective;
            this.automatic = automatic;
            this.startedAt = startedAt;
        }

        synchronized boolean isRunning() {
            return state == State.RUNNING;
        }

        @Override
        public synchronized void quick(int judged, int total) {
            progress(Pass.QUICK, judged, total);
        }

        @Override
        public synchronized void deep(int judged, int total) {
            progress(Pass.DEEP, judged, total);
        }

        synchronized void saving() {
            pass = Pass.SAVING;
        }

        synchronized void fail(Failure reason, Instant at) {
            finish(State.FAILED, reason, List.of(), at);
        }

        synchronized void failIfRunning(Failure reason, Instant at) {
            if (state == State.RUNNING) {
                fail(reason, at);
            }
        }

        synchronized void finish(State ending, Failure reason, List<Long> ids, Instant at) {
            state = ending;
            failure = reason;
            versionIds = List.copyOf(ids);
            finishedAt = at;
        }

        synchronized Job snapshot() {
            return new Job(game, perspective, state, pass, judged, total, failure, startedAt,
                    finishedAt, versionIds);
        }

        private void progress(Pass current, int judgedMoves, int totalMoves) {
            pass = current;
            judged = judgedMoves;
            total = totalMoves;
        }
    }
}
