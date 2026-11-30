package com.chesstweek.training.internal.performance;

import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import com.chesstweek.training.PuzzleTraining;
import com.chesstweek.training.VariationPuzzles;
import com.chesstweek.training.internal.persistence.JdbcVariationPuzzleStore;

/**
 * The variation packages over the shared Puzzle training: the store picks the next Puzzle, hardest
 * first, and the attempt is an ordinary category attempt of {@link PuzzleTrainingService}.
 */
@Service
public class VariationPuzzleService implements VariationPuzzles {

    private final JdbcVariationPuzzleStore store;
    private final PuzzleTrainingService training;
    private final Clock clock;

    @Autowired
    public VariationPuzzleService(JdbcVariationPuzzleStore store, PuzzleTrainingService training) {
        this(store, training, Clock.systemUTC());
    }

    VariationPuzzleService(JdbcVariationPuzzleStore store, PuzzleTrainingService training, Clock clock) {
        this.store = store;
        this.training = training;
        this.clock = clock;
    }

    @Override
    public Optional<Packages> packages(String accountId, String openingName) {
        if (openingName == null || openingName.isBlank()) {
            return Optional.empty();
        }
        // "Family: Variation, Sub-variation" is tagged as the family and "Family: Variation"; a name
        // such as "London System, with Be2" has no variation level, so its family ends at the comma.
        int colon = openingName.indexOf(':');
        int comma = openingName.indexOf(',');
        int familyEnd = colon < 0 ? (comma < 0 ? openingName.length() : comma)
                : comma < 0 ? colon : Math.min(colon, comma);
        String family = openingName.substring(0, familyEnd);
        String variation = colon < 0 || (comma >= 0 && comma < colon) ? null
                : comma < 0 ? openingName : openingName.substring(0, comma);
        List<Source> candidates = new ArrayList<>();
        if (variation != null) {
            candidates.add(new Source(Kind.VARIATION, VariationPuzzles.tagKey(variation), null));
        }
        candidates.add(new Source(Kind.FAMILY, VariationPuzzles.tagKey(family), null));
        Packages first = null;
        for (Source candidate : candidates) {
            Optional<Packages> packages = packagesOf(accountId, candidate);
            if (packages.isEmpty()) {
                continue;
            }
            if (packages.get().packages().stream().anyMatch(entry -> entry.puzzles() > 0)) {
                return packages;
            }
            if (first == null) {
                first = packages.get();
            }
        }
        return Optional.ofNullable(first);
    }

    private Optional<Packages> packagesOf(String accountId, Source source) {
        if (!Source.validKey(source.key())) {
            return Optional.empty();
        }
        return store.category(source.kind(), source.key()).map(category -> {
            Map<Phase, Integer> sizes = store.sizes(category.id());
            Map<Phase, Progress> progress = store.progress(accountId, category.id());
            List<PackageEntry> entries = new ArrayList<>();
            for (Phase phase : Phase.values()) {
                entries.add(new PackageEntry(phase, sizes.get(phase), progress.get(phase)));
            }
            return new Packages(new Source(source.kind(), source.key(), category.displayName()), entries);
        });
    }

    @Override
    public Next next(String accountId, Source source, Phase phase) {
        Optional<JdbcVariationPuzzleStore.Category> category = category(source);
        if (category.isEmpty() || phase == null) {
            return new Next(NextOutcome.NOT_FOUND, null, null);
        }
        while (true) {
            Optional<JdbcVariationPuzzleStore.Advance> advance =
                    store.advance(accountId, category.get().id(), phase, clock.millis());
            if (advance.isEmpty()) {
                return new Next(NextOutcome.COMPLETE, null, null);
            }
            // A Puzzle removed between the seek and the start is skipped; the place moved past it.
            Optional<PuzzleTraining.Attempt> attempt = training.startInCategory(accountId, advance.get().puzzleId());
            if (attempt.isPresent()) {
                return new Next(NextOutcome.STARTED, attempt.get(), advance.get().progress());
            }
        }
    }

    @Override
    public boolean restart(String accountId, Source source, Phase phase) {
        Optional<JdbcVariationPuzzleStore.Category> category = category(source);
        if (category.isEmpty() || phase == null) {
            return false;
        }
        store.restart(accountId, category.get().id(), phase);
        return true;
    }

    private Optional<JdbcVariationPuzzleStore.Category> category(Source source) {
        return source == null || !Source.validKey(source.key())
                ? Optional.empty()
                : store.category(source.kind(), source.key());
    }
}
