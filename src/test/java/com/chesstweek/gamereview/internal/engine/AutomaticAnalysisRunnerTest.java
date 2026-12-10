package com.chesstweek.gamereview.internal.engine;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Consumer;

import org.junit.jupiter.api.Test;

import com.chesstweek.gamereview.AutomaticAnalysis;
import com.chesstweek.gamereview.AutomaticAnalysis.Problem;
import com.chesstweek.gamereview.AutomaticAnalysis.State;
import com.chesstweek.gamereview.GameAnalysis;
import com.chesstweek.gamereview.GameRef;
import com.chesstweek.gamereview.internal.persistence.AutomaticAnalysisQueue;

import static org.assertj.core.api.Assertions.assertThat;

class AutomaticAnalysisRunnerTest {

    private static final String ACCOUNT = "owner";
    private static final Instant START = Instant.parse("2026-12-11T10:00:00Z");
    private static final GameRef NEWEST = chesscom("3");
    private static final GameRef MIDDLE = chesscom("2");
    private static final GameRef OLDEST = chesscom("1");

    private final MovingClock clock = new MovingClock();
    private final Queue queue = new Queue();
    private final Jobs jobs = new Jobs();
    private final List<Runnable> pending = new ArrayList<>();
    private Optional<Instant> lastOwnerUse = Optional.empty();
    private Consumer<Instant> onSleep = now -> {};

    @Test
    void isOffUntilTheOwnerTurnsItOn() {
        queue.games(NEWEST, MIDDLE);

        AutomaticAnalysis.Status status = runner().status(ACCOUNT);

        assertThat(status.state()).isEqualTo(State.OFF);
        assertThat(status.eligible()).isEqualTo(2);
        assertThat(status.analyzed()).isZero();
        assertThat(jobs.started).isEmpty();
    }

    @Test
    void analyzesEveryWaitingGameNewestFirstOneAtATimeRestingBetweenGames() {
        queue.games(NEWEST, MIDDLE, OLDEST);
        var runner = runner();

        assertThat(runner.start(ACCOUNT)).isEqualTo(AutomaticAnalysis.StartOutcome.STARTED);
        runPending();

        assertThat(jobs.started).containsExactly(NEWEST, MIDDLE, OLDEST);
        // Each game starts only after the previous one finished and the rest is over.
        for (int index = 1; index < jobs.startedAt.size(); index++) {
            assertThat(Duration.between(jobs.startedAt.get(index - 1), jobs.startedAt.get(index)))
                    .isGreaterThanOrEqualTo(AutomaticAnalysisRunner.REST);
        }
        AutomaticAnalysis.Status status = runner.status(ACCOUNT);
        assertThat(status.state()).isEqualTo(State.FINISHED);
        assertThat(status.analyzed()).isEqualTo(3);
    }

    @Test
    void waitsUntilTheOwnerHasLeftTheEngineAloneBeforeStarting() {
        queue.games(NEWEST);
        lastOwnerUse = Optional.of(START.minusSeconds(30));
        var runner = runner();
        var reported = new ArrayList<AutomaticAnalysis.Status>();
        onSleep = now -> {
            if (reported.isEmpty()) {
                reported.add(runner.status(ACCOUNT));
            }
        };

        runner.start(ACCOUNT);
        runPending();

        assertThat(jobs.startedAt).containsExactly(
                START.minusSeconds(30).plus(AutomaticAnalysisRunner.OWNER_QUIET));
        assertThat(reported.getFirst().state()).isEqualTo(State.WAITING);
        assertThat(reported.getFirst().waitReason())
                .isEqualTo(AutomaticAnalysis.WaitReason.OWNER_USING_ENGINE);
        assertThat(reported.getFirst().resumesAt())
                .isEqualTo(START.minusSeconds(30).plus(AutomaticAnalysisRunner.OWNER_QUIET));
    }

    @Test
    void aGameThatYieldedToTheOwnerIsTriedAgain() {
        queue.games(NEWEST);
        jobs.endings.put(NEWEST, new ArrayList<>(List.of(
                job(NEWEST, GameAnalysis.State.CANCELED, null),
                job(NEWEST, GameAnalysis.State.COMPLETED, null))));
        var runner = runner();

        runner.start(ACCOUNT);
        runPending();

        assertThat(jobs.started).containsExactly(NEWEST, NEWEST);
        assertThat(runner.status(ACCOUNT).state()).isEqualTo(State.FINISHED);
        assertThat(runner.status(ACCOUNT).skipped()).isZero();
    }

    @Test
    void aGameTheEngineFailsOnIsSkippedAndTheRunGoesOn() {
        queue.games(NEWEST, MIDDLE);
        jobs.endings.put(NEWEST, new ArrayList<>(List.of(
                job(NEWEST, GameAnalysis.State.FAILED, GameAnalysis.Failure.ENGINE_FAILED))));
        var runner = runner();

        runner.start(ACCOUNT);
        runPending();

        assertThat(jobs.started).containsExactly(NEWEST, MIDDLE);
        AutomaticAnalysis.Status status = runner.status(ACCOUNT);
        assertThat(status.state()).isEqualTo(State.FINISHED);
        assertThat(status.skipped()).isEqualTo(1);
        assertThat(status.analyzed()).isEqualTo(1);
    }

    @Test
    void repeatedEngineFailuresTurnTheRunOff() {
        queue.games(chesscom("5"), chesscom("4"), NEWEST, MIDDLE, OLDEST);
        jobs.failEverything = GameAnalysis.Failure.ENGINE_FAILED;
        var runner = runner();

        runner.start(ACCOUNT);
        runPending();

        assertThat(jobs.started).hasSize(AutomaticAnalysisRunner.FAILURES_TO_HALT);
        AutomaticAnalysis.Status status = runner.status(ACCOUNT);
        assertThat(status.state()).isEqualTo(State.HALTED);
        assertThat(status.problem()).isEqualTo(Problem.ENGINE_FAILED);
    }

    @Test
    void problemsThatWouldStopEveryGameTurnTheRunOffAtOnce() {
        queue.games(NEWEST, MIDDLE);
        jobs.failEverything = GameAnalysis.Failure.ENGINE_UNAVAILABLE;
        var runner = runner();
        runner.start(ACCOUNT);
        runPending();
        assertThat(jobs.started).containsExactly(NEWEST);
        assertThat(runner.status(ACCOUNT).problem()).isEqualTo(Problem.ENGINE_UNAVAILABLE);

        jobs.failEverything = null;
        jobs.started.clear();
        jobs.refuse = GameAnalysis.StartResult.Outcome.NO_PROFILE;
        runner.start(ACCOUNT);
        runPending();
        assertThat(runner.status(ACCOUNT).state()).isEqualTo(State.HALTED);
        assertThat(runner.status(ACCOUNT).problem()).isEqualTo(Problem.NO_PROFILE);
    }

    @Test
    void aBusyAnalysisSlotIsWaitedOutNotSkipped() {
        queue.games(NEWEST);
        jobs.busyStarts = 2;
        var runner = runner();

        runner.start(ACCOUNT);
        runPending();

        assertThat(jobs.started).containsExactly(NEWEST);
        assertThat(jobs.startedAt.getFirst())
                .isAfterOrEqualTo(START.plus(AutomaticAnalysisRunner.REST.multipliedBy(2)));
        assertThat(runner.status(ACCOUNT).skipped()).isZero();
    }

    @Test
    void stoppingCancelsTheGameInProgressAndTurnsTheRunOff() {
        queue.games(NEWEST, MIDDLE);
        jobs.runningPolls = 5;
        var runner = runner();
        onSleep = now -> {
            if (jobs.started.size() == 1) {
                runner.stop(ACCOUNT);
            }
        };

        runner.start(ACCOUNT);
        runPending();

        assertThat(jobs.started).containsExactly(NEWEST);
        assertThat(jobs.cancels).isPositive();
        assertThat(runner.status(ACCOUNT).state()).isEqualTo(State.OFF);
    }

    @Test
    void aJobThatIsNotTheRunsOwnIsNeverCanceledAndItsGameIsTriedAgain() {
        queue.games(NEWEST);
        var runner = runner();
        var swapped = new boolean[1];
        onSleep = now -> {
            if (!swapped[0] && jobs.started.size() == 1) {
                // Another run's job now holds the slot.
                swapped[0] = true;
                jobs.replaceRunning(new GameAnalysis.Job(MIDDLE, GameAnalysis.Perspective.MY_MOVES,
                        GameAnalysis.State.RUNNING, GameAnalysis.Pass.QUICK, 1, 9, null,
                        START.plusSeconds(1), null, List.of()));
            }
        };
        jobs.runningPolls = 3;

        runner.start(ACCOUNT);
        runPending();

        assertThat(jobs.cancels).isZero();
        assertThat(jobs.started).containsExactly(NEWEST, NEWEST);
        assertThat(runner.status(ACCOUNT).skipped()).isZero();
    }

    @Test
    void anotherAccountCannotStartOrStopTheRun() {
        queue.games(NEWEST);
        var runner = runner();

        assertThat(runner.start(ACCOUNT)).isEqualTo(AutomaticAnalysis.StartOutcome.STARTED);
        assertThat(runner.start(ACCOUNT)).isEqualTo(AutomaticAnalysis.StartOutcome.ALREADY_ON);
        assertThat(runner.start("someone")).isEqualTo(AutomaticAnalysis.StartOutcome.BUSY);
        runner.stop("someone");
        assertThat(runner.status("someone").state()).isEqualTo(State.OFF);
        assertThat(runner.status(ACCOUNT).state()).isEqualTo(State.WAITING);
        assertThat(jobs.cancels).isZero();
    }

    @Test
    void aStorageProblemTurnsTheRunOff() {
        queue.games(NEWEST);
        queue.fail = true;
        var runner = runner();

        runner.start(ACCOUNT);
        runPending();

        assertThat(jobs.started).isEmpty();
        queue.fail = false;
        assertThat(runner.status(ACCOUNT).problem()).isEqualTo(Problem.STORAGE_FAILED);
    }

    private AutomaticAnalysisRunner runner() {
        return new AutomaticAnalysisRunner(
                jobs, queue, () -> lastOwnerUse, pending::add,
                duration -> {
                    clock.now = clock.now.plus(duration);
                    onSleep.accept(clock.now);
                },
                clock);
    }

    private void runPending() {
        while (!pending.isEmpty()) {
            pending.removeFirst().run();
        }
    }

    private static GameRef chesscom(String id) {
        return new GameRef(GameRef.Source.CHESSCOM, id);
    }

    private static GameAnalysis.Job job(GameRef game, GameAnalysis.State state, GameAnalysis.Failure failure) {
        return new GameAnalysis.Job(game, GameAnalysis.Perspective.MY_MOVES, state,
                GameAnalysis.Pass.DEEP, 4, 4, failure, START, START, List.of());
    }

    private final class Jobs implements AutomaticJobs {

        final List<GameRef> started = new ArrayList<>();
        final List<Instant> startedAt = new ArrayList<>();
        final Map<GameRef, List<GameAnalysis.Job>> endings = new HashMap<>();
        GameAnalysis.Failure failEverything;
        GameAnalysis.StartResult.Outcome refuse;
        int busyStarts;
        int runningPolls = 1;
        int cancels;
        private GameAnalysis.Job running;
        private GameAnalysis.Job ending;
        private int polls;

        @Override
        public GameAnalysis.StartResult startAutomatic(String accountId, GameRef game) {
            if (refuse != null) {
                return new GameAnalysis.StartResult(refuse, null);
            }
            if (busyStarts > 0) {
                busyStarts--;
                return new GameAnalysis.StartResult(GameAnalysis.StartResult.Outcome.BUSY, null);
            }
            started.add(game);
            startedAt.add(clock.now);
            running = job(game, GameAnalysis.State.RUNNING, null);
            List<GameAnalysis.Job> scripted = endings.get(game);
            if (failEverything != null) {
                ending = job(game, GameAnalysis.State.FAILED, failEverything);
            } else if (scripted != null && !scripted.isEmpty()) {
                ending = scripted.removeFirst();
            } else {
                ending = job(game, GameAnalysis.State.COMPLETED, null);
            }
            polls = 0;
            return new GameAnalysis.StartResult(GameAnalysis.StartResult.Outcome.STARTED, running);
        }

        @Override
        public Optional<GameAnalysis.Job> currentAutomatic(String accountId) {
            if (running == null) {
                return Optional.empty();
            }
            if (polls++ < runningPolls) {
                return Optional.of(running);
            }
            if (ending.state() == GameAnalysis.State.COMPLETED) {
                queue.analyzed.add(ending.game());
            }
            return Optional.of(ending);
        }

        void replaceRunning(GameAnalysis.Job other) {
            running = other;
            ending = other;
        }

        @Override
        public void cancelAutomatic(String accountId) {
            cancels++;
            if (running != null) {
                ending = job(running.game(), GameAnalysis.State.CANCELED, null);
                polls = runningPolls;
            }
        }
    }

    private static final class Queue implements AutomaticAnalysisQueue {

        final List<GameRef> games = new ArrayList<>();
        final List<GameRef> analyzed = new ArrayList<>();
        boolean fail;

        void games(GameRef... newestFirst) {
            games.addAll(List.of(newestFirst));
        }

        @Override
        public List<GameRef> waiting(String accountId, GameRef.Source source, int limit) {
            if (fail) {
                throw new IllegalStateException("database locked");
            }
            assertThat(source).isEqualTo(GameRef.Source.CHESSCOM);
            return games.stream().filter(game -> !analyzed.contains(game)).limit(limit).toList();
        }

        @Override
        public Progress progress(String accountId, GameRef.Source source) {
            return ACCOUNT.equals(accountId)
                    ? new Progress(games.size(), (int) games.stream().filter(analyzed::contains).count())
                    : new Progress(0, 0);
        }
    }

    private static final class MovingClock extends Clock {

        Instant now = START;

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return now;
        }
    }
}
