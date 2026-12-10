package com.chesstweek.gamereview.internal.engine;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.Executor;
import java.util.function.Supplier;

import jakarta.annotation.PreDestroy;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import com.chesstweek.gamereview.AutomaticAnalysis;
import com.chesstweek.gamereview.GameAnalysis;
import com.chesstweek.gamereview.GameRef;
import com.chesstweek.gamereview.internal.persistence.AutomaticAnalysisQueue;

/**
 * Runs the owner's automatic analysis on one background thread: waits until the owner has left
 * the engine alone for {@link #OWNER_QUIET} and the previous game's {@link #REST} is over, then
 * analyzes the newest waiting Chess.com game. Its state lives only in memory.
 */
@Service
class AutomaticAnalysisRunner implements AutomaticAnalysis {

    static final Duration REST = Duration.ofSeconds(60);
    static final Duration OWNER_QUIET = Duration.ofMinutes(3);
    static final Duration STEP = Duration.ofSeconds(1);
    /** Consecutive engine failures that mean the engine, not a game, is the problem. */
    static final int FAILURES_TO_HALT = 3;
    private static final GameRef.Source SOURCE = GameRef.Source.CHESSCOM;
    private static final Logger LOG = LoggerFactory.getLogger(AutomaticAnalysisRunner.class);

    private final AutomaticJobs jobs;
    private final AutomaticAnalysisQueue queue;
    private final Supplier<Optional<Instant>> lastOwnerUse;
    private final Executor executor;
    private final Sleeper sleeper;
    private final Clock clock;
    private Run run;

    @Autowired
    AutomaticAnalysisRunner(
            AutomaticJobs jobs, AutomaticAnalysisQueue queue, StockfishEngineAccess engine) {
        this(jobs, queue, engine::lastOwnerUse,
                task -> Thread.ofVirtual().name("automatic-analysis").start(task),
                duration -> Thread.sleep(duration), Clock.systemUTC());
    }

    AutomaticAnalysisRunner(
            AutomaticJobs jobs,
            AutomaticAnalysisQueue queue,
            Supplier<Optional<Instant>> lastOwnerUse,
            Executor executor,
            Sleeper sleeper,
            Clock clock) {
        this.jobs = jobs;
        this.queue = queue;
        this.lastOwnerUse = lastOwnerUse;
        this.executor = executor;
        this.sleeper = sleeper;
        this.clock = clock;
    }

    @Override
    public StartOutcome start(String accountId) {
        Run started;
        synchronized (this) {
            if (run != null && run.isOn()) {
                return run.accountId.equals(accountId) ? StartOutcome.ALREADY_ON : StartOutcome.BUSY;
            }
            started = new Run(accountId);
            run = started;
        }
        try {
            executor.execute(() -> loop(started));
        } catch (RuntimeException exception) {
            started.halt(Problem.ENGINE_FAILED);
        }
        return StartOutcome.STARTED;
    }

    @Override
    public void stop(String accountId) {
        Run stopping;
        synchronized (this) {
            if (run == null || !run.accountId.equals(accountId)) {
                return;
            }
            stopping = run;
            run = null;
        }
        stopping.stopRequested = true;
        jobs.cancelAutomatic(accountId);
    }

    @PreDestroy
    void stopOnShutdown() {
        Run stopping;
        synchronized (this) {
            stopping = run;
            run = null;
        }
        if (stopping != null) {
            stopping.stopRequested = true;
            jobs.cancelAutomatic(stopping.accountId);
        }
    }

    @Override
    public Status status(String accountId) {
        AutomaticAnalysisQueue.Progress progress = queue.progress(accountId, SOURCE);
        Run current;
        synchronized (this) {
            current = run != null && run.accountId.equals(accountId) ? run : null;
        }
        if (current == null) {
            return new Status(State.OFF, progress.eligible(), progress.analyzed(), 0, null, null,
                    0, 0, null, null, null);
        }
        return current.status(progress, jobs.currentAutomatic(accountId).orElse(null));
    }

    private void loop(Run current) {
        try {
            Instant restUntil = Instant.MIN;
            int failures = 0;
            while (!current.stopRequested) {
                Instant ownerQuietAt = lastOwnerUse.get()
                        .map(used -> used.plus(OWNER_QUIET))
                        .orElse(Instant.MIN);
                Instant now = clock.instant();
                if (now.isBefore(restUntil) || now.isBefore(ownerQuietAt)) {
                    boolean owner = ownerQuietAt.isAfter(restUntil);
                    Instant until = owner ? ownerQuietAt : restUntil;
                    current.waiting(owner ? WaitReason.OWNER_USING_ENGINE : WaitReason.REST, until);
                    pause(current, until);
                    continue;
                }
                GameRef next = next(current);
                if (next == null) {
                    current.end(State.FINISHED, null);
                    return;
                }
                GameAnalysis.StartResult started = jobs.startAutomatic(current.accountId, next);
                switch (started.outcome()) {
                    case STARTED -> {
                        current.analyzing(next);
                        GameAnalysis.Job job = await(current, started.job());
                        if (current.stopRequested) {
                            return;
                        }
                        restUntil = clock.instant().plus(REST);
                        if (job.state() == GameAnalysis.State.COMPLETED) {
                            failures = 0;
                        } else if (job.state() == GameAnalysis.State.FAILED) {
                            Problem problem = problem(job.failure());
                            if (problem != null) {
                                current.end(State.HALTED, problem);
                                return;
                            }
                            if (job.failure() == GameAnalysis.Failure.ENGINE_FAILED) {
                                current.skipped.add(next);
                                if (++failures >= FAILURES_TO_HALT) {
                                    current.end(State.HALTED, Problem.ENGINE_FAILED);
                                    return;
                                }
                            }
                        }
                        // A canceled job yielded the engine to the owner; it is tried again.
                    }
                    case BUSY -> restUntil = clock.instant().plus(REST);
                    case NO_PROFILE -> {
                        current.end(State.HALTED, Problem.NO_PROFILE);
                        return;
                    }
                    case GAME_NOT_FOUND, NOT_ELIGIBLE, ALREADY_ANALYZED -> current.skipped.add(next);
                }
            }
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            current.end(State.HALTED, Problem.ENGINE_FAILED);
        } catch (RuntimeException exception) {
            LOG.warn("Automatic analysis stopped", exception);
            current.end(State.HALTED, Problem.STORAGE_FAILED);
        }
    }

    /** The newest waiting game not skipped in this run, if any. */
    private GameRef next(Run current) {
        List<GameRef> waiting = queue.waiting(current.accountId, SOURCE, current.skipped.size() + 1);
        return waiting.stream().filter(game -> !current.skipped.contains(game)).findFirst().orElse(null);
    }

    /**
     * Waits for the job this run started to finish. A stopped run stops waiting at once: stopping
     * already asked the job to end, and a later job in the slot belongs to another run.
     */
    private GameAnalysis.Job await(Run current, GameAnalysis.Job started) throws InterruptedException {
        while (!current.stopRequested) {
            GameAnalysis.Job job = jobs.currentAutomatic(current.accountId).orElse(null);
            if (job == null || !sameJob(job, started)) {
                return lostJob();
            }
            if (job.state() != GameAnalysis.State.RUNNING) {
                return job;
            }
            sleeper.sleep(STEP);
        }
        return lostJob();
    }

    private static boolean sameJob(GameAnalysis.Job job, GameAnalysis.Job started) {
        return job.game().equals(started.game()) && job.startedAt().equals(started.startedAt());
    }

    private void pause(Run current, Instant until) throws InterruptedException {
        while (!current.stopRequested) {
            Duration remaining = Duration.between(clock.instant(), until);
            if (remaining.isNegative() || remaining.isZero()) {
                return;
            }
            sleeper.sleep(remaining.compareTo(STEP) < 0 ? remaining : STEP);
        }
    }

    /** A failure that would stop every game, or null when only this game is affected. */
    private static Problem problem(GameAnalysis.Failure failure) {
        if (failure == null) {
            return null;
        }
        return switch (failure) {
            case ENGINE_UNAVAILABLE -> Problem.ENGINE_UNAVAILABLE;
            case PROFILE_OUTDATED -> Problem.PROFILE_OUTDATED;
            case STORAGE_FAILED -> Problem.STORAGE_FAILED;
            case ENGINE_BUSY, ENGINE_FAILED -> null;
        };
    }

    /** Stands for a job this run no longer sees; its game is tried again, not skipped. */
    private static GameAnalysis.Job lostJob() {
        return new GameAnalysis.Job(null, GameAnalysis.Perspective.MY_MOVES, GameAnalysis.State.CANCELED,
                GameAnalysis.Pass.STARTING, 0, 0, null, null, null, null);
    }

    @FunctionalInterface
    interface Sleeper {

        void sleep(Duration duration) throws InterruptedException;
    }

    /** One run of one account. Only the loop thread changes {@code skipped}. */
    private static final class Run {

        private final String accountId;
        private final Set<GameRef> skipped = Collections.synchronizedSet(new HashSet<>());
        private volatile boolean stopRequested;
        private State state = State.WAITING;
        private GameRef current;
        private WaitReason waitReason = WaitReason.REST;
        private Instant resumesAt;
        private Problem problem;

        Run(String accountId) {
            this.accountId = accountId;
        }

        synchronized boolean isOn() {
            return !stopRequested && (state == State.ANALYZING || state == State.WAITING);
        }

        synchronized void waiting(WaitReason reason, Instant until) {
            state = State.WAITING;
            current = null;
            waitReason = reason;
            resumesAt = until;
        }

        synchronized void analyzing(GameRef game) {
            state = State.ANALYZING;
            current = game;
            waitReason = null;
            resumesAt = null;
        }

        synchronized void end(State ending, Problem reason) {
            state = ending;
            current = null;
            waitReason = null;
            resumesAt = null;
            problem = reason;
        }

        void halt(Problem reason) {
            end(State.HALTED, reason);
        }

        synchronized Status status(AutomaticAnalysisQueue.Progress progress, GameAnalysis.Job job) {
            boolean showsJob = state == State.ANALYZING && job != null && current != null
                    && current.equals(job.game());
            return new Status(
                    state,
                    progress.eligible(),
                    progress.analyzed(),
                    skipped.size(),
                    current,
                    showsJob ? job.pass() : null,
                    showsJob ? job.judged() : 0,
                    showsJob ? job.total() : 0,
                    state == State.WAITING ? waitReason : null,
                    state == State.WAITING ? resumesAt : null,
                    problem);
        }
    }
}
