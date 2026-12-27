package com.chesstweek.puzzles.application;

import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.Random;

import org.jspecify.annotations.Nullable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import io.github.wolfraam.chessgame.ChessGame;
import io.github.wolfraam.chessgame.move.Move;

import com.chesstweek.openings.api.OpeningCards;
import com.chesstweek.puzzles.api.PuzzleCorpus;
import com.chesstweek.puzzles.api.PuzzleFeature;
import com.chesstweek.puzzles.api.PuzzleLevel;
import com.chesstweek.puzzles.api.PuzzleLibrary;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;
import com.chesstweek.puzzles.api.Woodpecker;
import com.chesstweek.puzzles.application.WoodpeckerStore.AttemptRow;
import com.chesstweek.puzzles.application.WoodpeckerStore.CycleRow;
import com.chesstweek.puzzles.application.WoodpeckerStore.SetRow;

/** The Woodpecker mode over its own tables; it shares only the move checking with other Puzzles. */
@Service
public class WoodpeckerService implements Woodpecker {

    private final WoodpeckerStore store;
    private final OpeningCards cards;
    private final PuzzleLibrary library;
    private final PuzzleCorpus corpus;
    private final PuzzleLevel level;
    private final Clock clock;
    private final Random random = new SecureRandom();

    @Autowired
    public WoodpeckerService(
            WoodpeckerStore store, OpeningCards cards, PuzzleLibrary library, PuzzleCorpus corpus, PuzzleLevel level) {
        this(store, cards, library, corpus, level, Clock.systemUTC());
    }

    WoodpeckerService(
            WoodpeckerStore store, OpeningCards cards, PuzzleLibrary library, PuzzleCorpus corpus, PuzzleLevel level,
            Clock clock) {
        this.store = store;
        this.cards = cards;
        this.library = library;
        this.corpus = corpus;
        this.level = level;
        this.clock = clock;
    }

    @Override
    @Transactional(readOnly = true)
    public Overview overview(String accountId) {
        Source source = source();
        List<SetRow> sets = store.sets(accountId);
        List<CycleRow> cycles = store.cycles(accountId, null);
        List<KindEntry> kinds = new ArrayList<>();
        for (Kind kind : Kind.values()) {
            SetEntry current = null;
            List<SetEntry> earlier = new ArrayList<>();
            for (SetRow set : sets) {
                if (set.kind() != kind) {
                    continue;
                }
                SetEntry entry = entry(set, cycles, source.ownRating());
                if (set.closedAtMs() == null) {
                    current = entry;
                } else {
                    earlier.add(entry);
                }
            }
            kinds.add(new KindEntry(kind, current, List.copyOf(earlier)));
        }
        return new Overview(source.ratings().low(), source.ratings().high(), source.library(), List.copyOf(kinds));
    }

    @Override
    @Transactional
    public CreateOutcome create(String accountId, Kind kind) {
        store.lock();
        Source source = source();
        if (source.library() != Library.READY) {
            return CreateOutcome.LIBRARY_NOT_READY;
        }
        List<WoodpeckerPicker.Picked> picked = switch (kind) {
            case MIXED -> WoodpeckerPicker.balanced(store.candidates(source.ratings(), false), random);
            case MIDDLEGAME -> WoodpeckerPicker.balanced(store.candidates(source.ratings(), true), random);
            case OPENING -> {
                List<WoodpeckerPicker.Picked> all = new ArrayList<>(store.openings(source.ratings(), cards.cards(accountId)));
                Collections.shuffle(all, random);
                yield List.copyOf(all.subList(0, Math.min(all.size(), SET_SIZE)));
            }
        };
        if (picked.isEmpty()) {
            return CreateOutcome.NO_PUZZLES;
        }
        store.create(new WoodpeckerStore.NewSet(accountId, kind, source.ratings(), source.ownRating(), picked,
                FIRST_CYCLE_DAYS, clock.millis()));
        return CreateOutcome.CREATED;
    }

    @Override
    @Transactional
    public boolean startCycle(String accountId, long setId) {
        store.lock();
        SetRow set = openSet(accountId, setId);
        if (set == null || set.finishedAtMs() != null) {
            return false;
        }
        CycleRow last = lastCycle(accountId, setId);
        long endedAt;
        if (last.finishedAtMs() != null) {
            endedAt = last.finishedAtMs();
        } else if (timeUp(last)) {
            endedAt = WoodpeckerRules.firstCycleEnd(last.startedAtMs());
            store.trim(setId, last.done());
            store.finishCycle(setId, last.number(), endedAt, false);
        } else {
            return false;
        }
        store.addCycle(setId, last.number() + 1,
                WoodpeckerRules.nextTargetDays(WoodpeckerRules.days(last.startedAtMs(), endedAt)),
                last.elapsedMillis() / 2);
        return true;
    }

    @Override
    @Transactional
    public Opened open(String accountId, long setId) {
        store.lock();
        SetRow set = openSet(accountId, setId);
        if (set == null) {
            return new Opened(OpenOutcome.NOT_FOUND, null);
        }
        CycleRow cycle = lastCycle(accountId, setId);
        if (cycle.finishedAtMs() != null || timeUp(cycle)) {
            return new Opened(OpenOutcome.CYCLE_OVER, null);
        }
        long now = clock.millis();
        // The days count from the first Puzzle that is solved or missed, not from one that was only opened.
        if (cycle.done() == 0) {
            store.startCycle(setId, cycle.number(), now);
        }
        int position = cycle.done() + 1;
        PuzzleLibrary.Puzzle puzzle = puzzle(store.puzzleId(setId, position));
        long attemptId = store.open(setId, cycle.number(), position, now);
        return new Opened(OpenOutcome.OPENED, new Attempt(
                attemptId, puzzle.positionFen(), puzzle.setupMove(), cycle.number(), position, set.size()));
    }

    @Override
    @Transactional
    public Step move(String accountId, long attemptId, String moveUci) {
        store.lock();
        AttemptRow attempt = store.attempt(accountId, attemptId).orElse(null);
        if (attempt == null) {
            return step(StepOutcome.NOT_FOUND);
        }
        if (attempt.runningSinceMs() == null) {
            return step(StepOutcome.PAUSED);
        }
        PuzzleLibrary.Puzzle puzzle = puzzle(attempt.puzzleId());
        List<String> solution = puzzle.solutionMoves();
        ChessGame game = AttemptSolver.position(
                new AttemptSolver.SolutionLine(puzzle.positionFen(), solution), attempt.nextPly());
        Move move = AttemptSolver.legal(game, moveUci);
        if (move == null) {
            return step(StepOutcome.ILLEGAL);
        }
        boolean mates = AttemptSolver.mates(game, move);
        if (!mates && !moveUci.equals(solution.get(attempt.nextPly()))) {
            return finish(accountId, attempt, puzzle, false);
        }
        int replyPly = attempt.nextPly() + 1;
        if (mates || replyPly >= solution.size() - 1) {
            return finish(accountId, attempt, puzzle, true);
        }
        return store.advance(attempt, replyPly + 1)
                ? new Step(StepOutcome.CORRECT, solution.get(replyPly), null)
                : step(StepOutcome.NOT_FOUND);
    }

    @Override
    @Transactional
    public Step giveUp(String accountId, long attemptId) {
        store.lock();
        AttemptRow attempt = store.attempt(accountId, attemptId).orElse(null);
        return attempt == null
                ? step(StepOutcome.NOT_FOUND)
                : finish(accountId, attempt, puzzle(attempt.puzzleId()), false);
    }

    @Override
    @Transactional
    public boolean pause(String accountId, long attemptId, boolean paused) {
        store.lock();
        AttemptRow attempt = store.attempt(accountId, attemptId).orElse(null);
        if (attempt == null) {
            return false;
        }
        long now = clock.millis();
        if (paused != (attempt.runningSinceMs() == null)) {
            store.clock(attemptId, elapsed(attempt, now), paused ? null : Long.valueOf(now));
        }
        return true;
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<List<ThemeResult>> themes(String accountId, long setId) {
        return store.set(accountId, setId).map(set -> store.themes(set.id()));
    }

    private Step finish(String accountId, AttemptRow attempt, PuzzleLibrary.Puzzle puzzle, boolean solved) {
        long now = clock.millis();
        List<String> solution = puzzle.solutionMoves();
        int maxPoints = (solution.size() + 1) / 2;
        // One point for each right move before a mistake; the cursor is at an owner move.
        int points = solved ? maxPoints : attempt.nextPly() / 2;
        long elapsed = elapsed(attempt, now);
        if (!store.finish(attempt, new WoodpeckerStore.ResultRow(solved, points, maxPoints, elapsed, now))) {
            return step(StepOutcome.NOT_FOUND);
        }
        boolean cycleOver = attempt.position() >= attempt.size();
        if (cycleOver) {
            int days = WoodpeckerRules.days(lastCycle(accountId, attempt.setId()).startedAtMs(), now);
            store.finishCycle(attempt.setId(), attempt.cycle(), now,
                    WoodpeckerRules.finishes(attempt.cycle(), days));
        }
        return new Step(solved ? StepOutcome.SOLVED : StepOutcome.MISSED, null, new Result(
                solved ? List.of() : List.copyOf(solution.subList(attempt.nextPly(), solution.size())),
                points, maxPoints, elapsed, puzzle.gameUrl(), cycleOver));
    }

    private static Step step(StepOutcome outcome) {
        return new Step(outcome, null, null);
    }

    private static long elapsed(AttemptRow attempt, long now) {
        return attempt.elapsedMillis()
                + (attempt.runningSinceMs() == null ? 0 : Math.max(0, now - attempt.runningSinceMs()));
    }

    private PuzzleLibrary.Puzzle puzzle(long puzzleId) {
        return library.puzzle(puzzleId)
                .orElseThrow(() -> new IllegalStateException("A Woodpecker Puzzle is missing"));
    }

    /** The account's set, or null when it is closed or not there. */
    private @Nullable SetRow openSet(String accountId, long setId) {
        return store.set(accountId, setId).filter(set -> set.closedAtMs() == null).orElse(null);
    }

    private CycleRow lastCycle(String accountId, long setId) {
        return store.cycles(accountId, setId).getLast();
    }

    private boolean timeUp(CycleRow cycle) {
        return cycle.number() == 1 && cycle.finishedAtMs() == null && cycle.done() > 0
                && clock.millis() >= WoodpeckerRules.firstCycleEnd(cycle.startedAtMs());
    }

    private SetEntry entry(SetRow set, List<CycleRow> all, @Nullable Integer ownRating) {
        List<CycleRow> cycles = all.stream().filter(cycle -> cycle.setId() == set.id()).toList();
        return new SetEntry(set.id(), set.low(), set.high(), set.size(), Instant.ofEpochMilli(set.createdAtMs()),
                status(set, cycles.getLast()), !Objects.equals(set.ownRating(), ownRating),
                cycles.stream().map(this::entry).toList());
    }

    private Status status(SetRow set, CycleRow last) {
        if (set.finishedAtMs() != null) {
            return Status.FINISHED;
        }
        if (set.closedAtMs() != null) {
            return Status.CLOSED;
        }
        if (last.finishedAtMs() != null) {
            return Status.RESTING;
        }
        return timeUp(last) ? Status.TIME_UP : Status.SOLVING;
    }

    private CycleEntry entry(CycleRow cycle) {
        int days = cycle.startedAtMs() == null ? 0 : WoodpeckerRules.days(cycle.startedAtMs(),
                cycle.finishedAtMs() == null ? clock.millis() : cycle.finishedAtMs());
        return new CycleEntry(cycle.number(), cycle.targetDays(), cycle.targetMillis(),
                instant(cycle.startedAtMs()), instant(cycle.finishedAtMs()), days, cycle.done(), cycle.solved(),
                cycle.points(), cycle.maxPoints(), cycle.elapsedMillis());
    }

    private static @Nullable Instant instant(@Nullable Long millis) {
        return millis == null ? null : Instant.ofEpochMilli(millis);
    }

    /** The ratings of a new set, and whether the library has them. */
    private record Source(PuzzleLibraryFilter.Range ratings, @Nullable Integer ownRating, Library library) {}

    private Source source() {
        PuzzleLevel.State state = level.state();
        PuzzleLevel.FeatureRating own = level.features().stream()
                .filter(feature -> feature.feature() == PuzzleFeature.WOODPECKER).findFirst().orElseThrow();
        PuzzleLibraryFilter.Range ratings = PuzzleLevel.range(
                PuzzleFeature.WOODPECKER, own.rating() == null ? state.rating() : own.rating());
        PuzzleCorpus.Status status = corpus.status();
        Library ready;
        if (status.stored() == null || PuzzleCorpus.STARTER_VERSION.equals(status.stored().importerVersion())) {
            ready = Library.DOWNLOADING;
        } else if (status.filter() == null || status.filter().stores(ratings)) {
            ready = Library.READY;
        } else {
            ready = state.waiting() || own.waiting() ? Library.PREPARING : Library.OTHER_RATINGS;
        }
        return new Source(ratings, own.rating(), ready);
    }
}
