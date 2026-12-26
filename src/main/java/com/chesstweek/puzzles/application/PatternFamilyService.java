package com.chesstweek.puzzles.application;

import java.time.Clock;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import com.chesstweek.puzzles.api.PatternFamilies;
import com.chesstweek.puzzles.api.PuzzleTraining;
import com.chesstweek.puzzles.application.PatternFamilyStore;

/**
 * Pattern families over the shared Puzzle training: the store seeks the next Puzzle in package
 * order and the attempt is an ordinary category attempt of {@link PuzzleTrainingService}.
 */
@Service
public class PatternFamilyService implements PatternFamilies {

    private static final Pattern ACCOUNT_ID = Pattern.compile("[A-Za-z0-9_-]{1,32}");
    private static final Pattern FAMILY_KEY = Pattern.compile(FAMILY_KEY_PATTERN);

    private final PatternFamilyStore store;
    private final PuzzleTrainingService training;
    private final Clock clock;

    @Autowired
    public PatternFamilyService(PatternFamilyStore store, PuzzleTrainingService training) {
        this(store, training, Clock.systemUTC());
    }

    PatternFamilyService(PatternFamilyStore store, PuzzleTrainingService training, Clock clock) {
        this.store = store;
        this.training = training;
        this.clock = clock;
    }

    @Override
    public List<FamilyList> families() {
        return MOTIFS.stream().map(motif -> families(motif).orElseThrow()).toList();
    }

    @Override
    public Optional<FamilyList> families(String motif) {
        if (!MOTIFS.contains(motif)) {
            return Optional.empty();
        }
        return Optional.of(new FamilyList(motif, summaries(store.packages(motif))));
    }

    /** The rows as one summary per key, the largest first. */
    private static List<FamilySummary> summaries(List<PatternFamilyStore.PackageRow> rows) {
        Map<String, List<BandSize>> byFamily = new LinkedHashMap<>();
        for (PatternFamilyStore.PackageRow row : rows) {
            byFamily.computeIfAbsent(row.familyKey(), key -> new ArrayList<>())
                    .add(new BandSize(row.band(), row.puzzles()));
        }
        List<FamilySummary> families = new ArrayList<>();
        for (Map.Entry<String, List<BandSize>> family : byFamily.entrySet()) {
            List<BandSize> packages = new ArrayList<>(family.getValue());
            packages.sort(Comparator.comparingInt(size -> size.band().low()));
            int puzzles = packages.stream().mapToInt(BandSize::puzzles).sum();
            families.add(new FamilySummary(family.getKey(), puzzles, List.copyOf(packages)));
        }
        families.sort(Comparator.comparingInt(FamilySummary::puzzles).reversed()
                .thenComparing(FamilySummary::key));
        return List.copyOf(families);
    }

    /** Whether a group's key is an exact one: only those hold the end of the moves before the pattern. */
    private static boolean exact(String groupKey) {
        return groupKey.indexOf('_') >= 0;
    }

    @Override
    public Optional<Groups> groups(String motif, String familyKey) {
        if (!known(motif, familyKey)
                || store.packages(motif).stream().noneMatch(row -> row.familyKey().equals(familyKey))) {
            return Optional.empty();
        }
        Map<Boolean, List<FamilySummary>> byExact = summaries(store.groupPackages(motif, familyKey)).stream()
                .collect(Collectors.partitioningBy(group -> exact(group.key())));
        return Optional.of(new Groups(motif, familyKey, byExact.get(false), byExact.get(true)));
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
        for (Map.Entry<Band, Integer> size : sizes.entrySet()) {
            packages.add(new PackageEntry(size.getKey(), size.getValue(), progress.get(size.getKey())));
        }
        Set<String> groups = store.groupPackages(motif, familyKey).stream()
                .map(PatternFamilyStore.PackageRow::familyKey).collect(Collectors.toSet());
        int exact = (int) groups.stream().filter(PatternFamilyService::exact).count();
        return Optional.of(new Family(
                motif, familyKey, List.copyOf(packages), groups.size() - exact, exact));
    }

    @Override
    public Next next(String accountId, String motif, String familyKey, Band band) {
        requireAccount(accountId);
        if (!shown(motif, familyKey, band)) {
            return new Next(NextOutcome.NOT_FOUND, null, null);
        }
        while (true) {
            PatternFamilyStore.Advance advance = store.advance(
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
