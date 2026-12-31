package com.chesstweek.puzzles.application;

import java.time.Clock;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.random.RandomGenerator;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import com.chesstweek.puzzles.api.PuzzleTraining;
import com.chesstweek.puzzles.api.Tactics;

/**
 * Sets of one tactic over the shared Puzzle training: {@link TacticSetPicker} draws the set, the store
 * remembers it, and each attempt is an ordinary category attempt of {@link PuzzleTrainingService}.
 */
@Service
public class TacticsService implements Tactics {

    private static final Pattern ACCOUNT_ID = Pattern.compile("[A-Za-z0-9_-]{1,32}");

    private final TacticStore store;
    private final PuzzleTrainingService training;
    private final Clock clock;
    private final RandomGenerator random;

    @Autowired
    public TacticsService(TacticStore store, PuzzleTrainingService training) {
        this(store, training, Clock.systemUTC(), new java.security.SecureRandom());
    }

    TacticsService(TacticStore store, PuzzleTrainingService training, Clock clock, RandomGenerator random) {
        this.store = store;
        this.training = training;
        this.clock = clock;
        this.random = random;
    }

    @Override
    public List<Size> sizes() {
        return store.sizes();
    }

    @Override
    public Optional<SetState> set(String accountId, Choice choice) {
        requireAccount(accountId);
        return store.set(accountId, choice);
    }

    @Override
    public Next next(String accountId, Choice choice) {
        requireAccount(accountId);
        if (!playable(choice)) {
            return new Next(NextOutcome.NOT_FOUND, null, null);
        }
        while (true) {
            if (store.set(accountId, choice).isEmpty() && !draw(accountId, choice)) {
                return new Next(NextOutcome.ALL_MASTERED, null, null);
            }
            TacticStore.Item item = store.nextItem(accountId, choice).orElse(null);
            if (item == null) {
                return new Next(NextOutcome.SET_COMPLETE, null, null);
            }
            Optional<PuzzleTraining.Attempt> attempt = training.startInCategory(accountId, item.puzzleId());
            if (attempt.isPresent()) {
                store.started(item, attempt.get().attemptId());
                return new Next(NextOutcome.STARTED, attempt.get(), store.set(accountId, choice).orElseThrow());
            }
            // An import removed the Puzzle after the set was drawn.
            store.remove(item);
        }
    }

    @Override
    public NewSet newSet(String accountId, Choice choice) {
        requireAccount(accountId);
        if (!playable(choice)) {
            return NewSet.NOT_FOUND;
        }
        return draw(accountId, choice) ? NewSet.DRAWN : NewSet.ALL_MASTERED;
    }

    /** False, changing nothing, when every Puzzle of the choice is Mastered. */
    private boolean draw(String accountId, Choice choice) {
        List<Long> picked = TacticSetPicker.pick(
                store.candidates(accountId, choice), choice.order(), SET_SIZE, random);
        if (picked.isEmpty()) {
            return false;
        }
        store.replaceSet(accountId, choice, picked, clock.millis());
        return true;
    }

    private boolean playable(Choice choice) {
        int puzzles = store.sizes().stream()
                .filter(size -> size.tactic().equals(choice.tactic()) && (choice.band() == null || size.band().equals(choice.band()))
                        && (choice.first() == null || choice.first().equals(size.first()))
                        && (choice.second() == null || Objects.equals(choice.second(), size.second())))
                .mapToInt(Size::puzzles).sum();
        return puzzles >= MIN_PUZZLES;
    }

    private static void requireAccount(String accountId) {
        if (accountId == null || !ACCOUNT_ID.matcher(accountId).matches()) {
            throw new IllegalArgumentException("Account ID is invalid");
        }
    }
}
