package com.chesstweek.training.internal.performance;

import java.time.Clock;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import com.chesstweek.training.PatternFamilies;
import com.chesstweek.training.PuzzleTraining;
import com.chesstweek.training.internal.families.PatternFamilyRefresher;
import com.chesstweek.training.internal.persistence.JdbcPatternFamilyStore;

/**
 * Pattern families over the shared Puzzle training: the store seeks the next Puzzle in package
 * order and the attempt is an ordinary category attempt of {@link PuzzleTrainingService}.
 */
@Service
public class PatternFamilyService implements PatternFamilies {

    private static final Pattern ACCOUNT_ID = Pattern.compile("[A-Za-z0-9_-]{1,32}");
    /** The characters a family key can hold (see {@code ForkFingerprints}). */
    private static final Pattern FAMILY_KEY = Pattern.compile("[a-z.=_-]{3,400}");

    private final JdbcPatternFamilyStore store;
    private final PuzzleTrainingService training;
    private final PatternFamilyRefresher refresher;
    private final Clock clock;

    @Autowired
    public PatternFamilyService(
            JdbcPatternFamilyStore store, PuzzleTrainingService training, PatternFamilyRefresher refresher) {
        this(store, training, refresher, Clock.systemUTC());
    }

    PatternFamilyService(
            JdbcPatternFamilyStore store, PuzzleTrainingService training, PatternFamilyRefresher refresher,
            Clock clock) {
        this.store = store;
        this.training = training;
        this.refresher = refresher;
        this.clock = clock;
    }

    @Override
    public Optional<FamilyList> families(String motif) {
        if (!MOTIFS.contains(motif)) {
            return Optional.empty();
        }
        Map<String, List<BandSize>> byFamily = new LinkedHashMap<>();
        for (JdbcPatternFamilyStore.PackageRow row : store.packages(motif)) {
            byFamily.computeIfAbsent(row.familyKey(), key -> new ArrayList<>())
                    .add(new BandSize(row.band(), row.puzzles()));
        }
        List<FamilySummary> families = new ArrayList<>();
        for (Map.Entry<String, List<BandSize>> family : byFamily.entrySet()) {
            List<BandSize> packages = new ArrayList<>(family.getValue());
            packages.sort(Comparator.comparing(BandSize::band));
            int puzzles = packages.stream().mapToInt(BandSize::puzzles).sum();
            families.add(new FamilySummary(family.getKey(), puzzles, List.copyOf(packages)));
        }
        families.sort(Comparator.comparingInt(FamilySummary::puzzles).reversed()
                .thenComparing(FamilySummary::key));
        return Optional.of(new FamilyList(motif, refresher.preparing(), List.copyOf(families)));
    }

    @Override
    public Optional<Family> family(String accountId, String motif, String familyKey) {
        requireAccount(accountId);
        if (!known(motif, familyKey)) {
            return Optional.empty();
        }
        Map<Band, Integer> sizes = store.packageSizes(motif, familyKey);
        if (sizes.isEmpty()) {
            return Optional.empty();
        }
        Map<Band, Progress> progress = store.progress(accountId, motif, familyKey);
        List<PackageEntry> packages = new ArrayList<>();
        for (Map.Entry<Band, Integer> size : new EnumMap<>(sizes).entrySet()) {
            packages.add(new PackageEntry(size.getKey(), size.getValue(), progress.get(size.getKey())));
        }
        return Optional.of(new Family(motif, familyKey, List.copyOf(packages)));
    }

    @Override
    public Next next(String accountId, String motif, String familyKey, Band band) {
        requireAccount(accountId);
        if (!shown(motif, familyKey, band)) {
            return new Next(NextOutcome.NOT_FOUND, null, null);
        }
        while (true) {
            JdbcPatternFamilyStore.Advance advance = store.advance(
                    accountId, motif, familyKey, band, clock.millis()).orElse(null);
            if (advance == null) {
                return new Next(NextOutcome.COMPLETE, null, null);
            }
            // A Puzzle removed between the seek and the start is skipped; the place has moved past it.
            Optional<PuzzleTraining.Attempt> attempt = training.startInCategory(accountId, advance.puzzleId());
            if (attempt.isPresent()) {
                return new Next(NextOutcome.STARTED, attempt.get(), advance.progress());
            }
        }
    }

    @Override
    public boolean restart(String accountId, String motif, String familyKey, Band band) {
        requireAccount(accountId);
        if (!shown(motif, familyKey, band)) {
            return false;
        }
        store.restart(accountId, motif, familyKey, band);
        return true;
    }

    private boolean shown(String motif, String familyKey, Band band) {
        return band != null && known(motif, familyKey)
                && store.packageSizes(motif, familyKey).containsKey(band);
    }

    private static boolean known(String motif, String familyKey) {
        return MOTIFS.contains(motif) && familyKey != null && FAMILY_KEY.matcher(familyKey).matches();
    }

    private static void requireAccount(String accountId) {
        if (accountId == null || !ACCOUNT_ID.matcher(accountId).matches()) {
            throw new IllegalArgumentException("Account ID is invalid");
        }
    }
}
