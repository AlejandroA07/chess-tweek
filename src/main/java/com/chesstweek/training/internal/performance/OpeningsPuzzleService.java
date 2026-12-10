package com.chesstweek.training.internal.performance;

import java.time.Clock;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import com.chesstweek.shared.chess.OpeningTable;
import com.chesstweek.training.OpeningsPuzzles;
import com.chesstweek.training.PuzzleTraining;
import com.chesstweek.training.VariationPuzzles;
import com.chesstweek.training.internal.persistence.JdbcOpeningsPuzzleStore;

/**
 * Openings Puzzles over the shared Puzzle training. The catalogue is the five London System cards
 * and every Caro-Kann variation the index holds; each variation is named, and its starting line
 * found, in the bundled opening table. A Puzzle is started as an ordinary category attempt of
 * {@link PuzzleTrainingService}, and its first finished attempt in the package is kept on the
 * next read.
 */
@Service
public class OpeningsPuzzleService implements OpeningsPuzzles {

    /** The London System card names (owner decision 5), in the order of {@link #LONDON_TAGS}. */
    private static final List<String> LONDON_NAMES = List.of(
            "Queen's Pawn Game: London System",
            "Queen's Pawn Game: Accelerated London System",
            "Indian Defense: London System",
            "Indian Defense: Accelerated London System",
            "London System");
    private static final String OTHER_NAME = "Other Caro-Kann lines";

    private final JdbcOpeningsPuzzleStore store;
    private final PuzzleTrainingService training;
    private final Clock clock;
    /** The shortest line whose whole name gives a tag, and the shortest whose name before a comma does. */
    private final Map<String, OpeningTable.Line> exactLines = new HashMap<>();
    private final Map<String, OpeningTable.Line> prefixLines = new HashMap<>();

    @Autowired
    public OpeningsPuzzleService(JdbcOpeningsPuzzleStore store, PuzzleTrainingService training) {
        this(store, training, OpeningTable.bundled(), Clock.systemUTC());
    }

    OpeningsPuzzleService(
            JdbcOpeningsPuzzleStore store, PuzzleTrainingService training, OpeningTable openings, Clock clock) {
        this.store = store;
        this.training = training;
        this.clock = clock;
        for (OpeningTable.Line line : openings.lines()) {
            String name = line.opening().name();
            shortest(exactLines, VariationPuzzles.tagKey(name), line);
            int comma = name.indexOf(',');
            shortest(prefixLines, VariationPuzzles.tagKey(comma < 0 ? name : name.substring(0, comma)), line);
        }
    }

    @Override
    public Overview overview(String accountId) {
        requireAccount(accountId);
        store.settle(accountId);
        Map<String, Map<Phase, Integer>> sizes = store.sizes();
        Map<String, Map<Phase, JdbcOpeningsPuzzleStore.Done>> done = store.done(accountId);
        List<OpeningEntry> openings = new ArrayList<>();
        for (Opening opening : Opening.values()) {
            List<Variation> variations = new ArrayList<>();
            for (String key : keys(opening, sizes)) {
                variations.add(variation(key, sizes, done));
            }
            openings.add(new OpeningEntry(opening, variations));
        }
        return new Overview(LOW_RATING, HIGH_RATING, openings);
    }

    @Override
    public Optional<VariationDetail> variation(String accountId, String key) {
        requireAccount(accountId);
        Optional<Opening> opening = opening(key);
        if (opening.isEmpty()) {
            return Optional.empty();
        }
        store.settle(accountId);
        Map<String, Map<Phase, Integer>> sizes = store.sizes();
        if (!keys(opening.get(), sizes).contains(key)) {
            return Optional.empty();
        }
        Variation variation = variation(key, sizes, store.done(accountId));
        Optional<OpeningTable.Line> line = line(key);
        return Optional.of(new VariationDetail(opening.get(), variation,
                line.map(OpeningTable.Line::moves).orElse(List.of())));
    }

    @Override
    public Next next(String accountId, String key, Phase phase) {
        requireAccount(accountId);
        if (phase == null || !catalogued(key)) {
            return new Next(NextOutcome.NOT_FOUND, null, 0, null);
        }
        store.settle(accountId);
        JdbcOpeningsPuzzleStore.Member after = null;
        while (true) {
            Optional<JdbcOpeningsPuzzleStore.Member> member = store.firstUndone(accountId, key, phase, after);
            if (member.isEmpty()) {
                return new Next(NextOutcome.COMPLETE, null, 0, entry(key, phase, accountId));
            }
            // A Puzzle removed between the seek and the start is passed over.
            Optional<PuzzleTraining.Attempt> attempt = training.startInCategory(accountId, member.get().puzzleId());
            if (attempt.isPresent()) {
                store.started(accountId, key, phase, member.get().puzzleId(), attempt.get().attemptId(), clock.millis());
                return new Next(NextOutcome.STARTED, attempt.get(), store.position(key, phase, member.get()),
                        entry(key, phase, accountId));
            }
            after = member.get();
        }
    }

    @Override
    public boolean restart(String accountId, String key, Phase phase) {
        requireAccount(accountId);
        if (phase == null || !catalogued(key)) {
            return false;
        }
        store.restart(accountId, key, phase);
        return true;
    }

    /**
     * The variation keys of an opening: the five London cards, or every Caro-Kann variation in the
     * index largest first, with Other Caro-Kann lines last.
     */
    private static List<String> keys(Opening opening, Map<String, Map<Phase, Integer>> sizes) {
        if (opening == Opening.LONDON) {
            return LONDON_TAGS;
        }
        List<String> keys = new ArrayList<>();
        for (String key : sizes.keySet()) {
            if (!key.equals(CARO_KANN_OTHER) && opening(key).orElse(null) == Opening.CARO_KANN) {
                keys.add(key);
            }
        }
        keys.sort(Comparator.comparingInt((String key) -> -total(sizes.get(key))).thenComparing(key -> key));
        keys.add(CARO_KANN_OTHER);
        return keys;
    }

    private static int total(Map<Phase, Integer> sizes) {
        return sizes == null ? 0 : sizes.values().stream().mapToInt(Integer::intValue).sum();
    }

    private static Optional<Opening> opening(String key) {
        if (!OpeningsPuzzles.validKey(key)) {
            return Optional.empty();
        }
        if (LONDON_TAGS.contains(key)) {
            return Optional.of(Opening.LONDON);
        }
        return key.startsWith(CARO_KANN_FAMILY + "_")
                ? Optional.of(Opening.CARO_KANN)
                : Optional.empty();
    }

    /** Whether the key is one of the cards the catalogue shows now. */
    private boolean catalogued(String key) {
        Optional<Opening> opening = opening(key);
        return opening.isPresent() && keys(opening.get(), store.sizes()).contains(key);
    }

    private PackageEntry entry(String key, Phase phase, String accountId) {
        return variation(key, store.sizes(), store.done(accountId)).packages().get(phase.ordinal());
    }

    private Variation variation(
            String key, Map<String, Map<Phase, Integer>> sizes, Map<String, Map<Phase, JdbcOpeningsPuzzleStore.Done>> done) {
        Map<Phase, Integer> size = sizes.getOrDefault(key, Map.of());
        Map<Phase, JdbcOpeningsPuzzleStore.Done> progress = done.getOrDefault(key, Map.of());
        List<PackageEntry> packages = new ArrayList<>();
        for (Phase phase : Phase.values()) {
            JdbcOpeningsPuzzleStore.Done counted = progress.get(phase);
            packages.add(new PackageEntry(phase, size.getOrDefault(phase, 0),
                    counted == null ? 0 : counted.done(), counted == null ? 0 : counted.solvedClean()));
        }
        return new Variation(key, name(key), packages);
    }

    private String name(String key) {
        int london = LONDON_TAGS.indexOf(key);
        if (london >= 0) {
            return LONDON_NAMES.get(london);
        }
        if (key.equals(CARO_KANN_OTHER)) {
            return OTHER_NAME;
        }
        OpeningTable.Line exact = exactLines.get(key);
        if (exact != null) {
            return exact.opening().name();
        }
        OpeningTable.Line prefix = prefixLines.get(key);
        if (prefix != null) {
            String name = prefix.opening().name();
            int comma = name.indexOf(',');
            return comma < 0 ? name : name.substring(0, comma);
        }
        return store.libraryName(key).orElse(key.replace('_', ' '));
    }

    /**
     * The line that names the variation: the shortest whose whole name gives its tag, else the
     * shortest whose name before a comma does, else the family's first position.
     */
    private Optional<OpeningTable.Line> line(String key) {
        String tag = key.equals(CARO_KANN_OTHER) ? CARO_KANN_FAMILY : key;
        OpeningTable.Line line = exactLines.getOrDefault(tag, prefixLines.get(tag));
        if (line == null && opening(key).orElse(null) == Opening.CARO_KANN) {
            line = exactLines.get(CARO_KANN_FAMILY);
        }
        return Optional.ofNullable(line);
    }

    private static void shortest(Map<String, OpeningTable.Line> lines, String tag, OpeningTable.Line line) {
        OpeningTable.Line known = lines.get(tag);
        if (known == null || line.moves().size() < known.moves().size()) {
            lines.put(tag, line);
        }
    }

    private static void requireAccount(String accountId) {
        if (accountId == null || accountId.isBlank()) {
            throw new IllegalArgumentException("An account is required");
        }
    }
}
