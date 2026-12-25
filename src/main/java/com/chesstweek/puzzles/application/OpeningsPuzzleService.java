package com.chesstweek.puzzles.application;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import com.chesstweek.puzzles.api.OpeningsPuzzles;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;
import com.chesstweek.puzzles.api.PuzzleTraining;
import com.chesstweek.puzzles.api.VariationPuzzles.Phase;
import com.chesstweek.puzzles.api.VariationPuzzles;
import com.chesstweek.puzzles.application.OpeningsPuzzleStore;
import com.chesstweek.shared.chess.OpeningTable;

/**
 * Openings Puzzles over the shared Puzzle training. The catalogue is the five London System cards
 * and every Caro-Kann variation the index holds; each variation is named, and its starting line
 * found, in the bundled opening table. A Puzzle is started as an ordinary category attempt of
 * {@link PuzzleTrainingService} and linked to its package; it is done once a linked attempt is
 * completed.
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

    private final OpeningsPuzzleStore store;
    private final PuzzleTrainingService training;
    private final OpeningsPuzzleIndexRefresh refresh;
    /** The shortest line whose whole name gives a tag, and the shortest whose name before a comma does. */
    private final Map<String, OpeningTable.Line> exactLines = new HashMap<>();
    private final Map<String, OpeningTable.Line> prefixLines = new HashMap<>();

    @Autowired
    OpeningsPuzzleService(
            OpeningsPuzzleStore store, PuzzleTrainingService training, OpeningsPuzzleIndexRefresh refresh) {
        this(store, training, refresh, OpeningTable.bundled());
    }

    OpeningsPuzzleService(OpeningsPuzzleStore store, PuzzleTrainingService training,
            OpeningsPuzzleIndexRefresh refresh, OpeningTable openings) {
        this.store = store;
        this.training = training;
        this.refresh = refresh;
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
        Snapshot snapshot = snapshot(accountId);
        List<OpeningEntry> openings = new ArrayList<>();
        for (Opening opening : Opening.values()) {
            List<Variation> variations = new ArrayList<>();
            for (String key : snapshot.keys(opening)) {
                variations.add(variation(key, snapshot));
            }
            openings.add(new OpeningEntry(opening, variations));
        }
        PuzzleLibraryFilter.Range ratings = store.ratings();
        return new Overview(ratings.low(), ratings.high(), openings);
    }

    @Override
    public boolean preparing() {
        return refresh.preparing();
    }

    @Override
    public Optional<VariationDetail> variation(String accountId, String key) {
        requireAccount(accountId);
        Snapshot snapshot = snapshot(accountId);
        Optional<Opening> opening = snapshot.catalogued(key);
        if (opening.isEmpty()) {
            return Optional.empty();
        }
        return Optional.of(new VariationDetail(opening.get(), store.ratings(), variation(key, snapshot),
                line(key).map(OpeningTable.Line::moves).orElse(List.of())));
    }

    @Override
    public Next next(String accountId, String key, Phase phase) {
        requireAccount(accountId);
        if (phase == null) {
            return new Next(NextOutcome.NOT_FOUND, null, 0, null);
        }
        Snapshot snapshot = snapshot(accountId);
        if (snapshot.catalogued(key).isEmpty()) {
            return new Next(NextOutcome.NOT_FOUND, null, 0, null);
        }
        // Starting a Puzzle does not change what is done, so the snapshot's package stays exact.
        PackageEntry entry = variation(key, snapshot).packages().get(phase.ordinal());
        OpeningsPuzzleStore.Member after = null;
        while (true) {
            Optional<OpeningsPuzzleStore.Member> member = store.firstUndone(accountId, key, phase, after);
            if (member.isEmpty()) {
                return new Next(NextOutcome.COMPLETE, null, 0, entry);
            }
            // A Puzzle removed between the seek and the start is passed over.
            Optional<PuzzleTraining.Attempt> attempt = training.startInCategory(accountId, member.get().puzzleId());
            if (attempt.isPresent()) {
                store.started(accountId, key, phase, member.get().puzzleId(), attempt.get().attemptId());
                return new Next(NextOutcome.STARTED, attempt.get(), store.position(key, phase, member.get()), entry);
            }
            after = member.get();
        }
    }

    @Override
    public boolean restart(String accountId, String key, Phase phase) {
        requireAccount(accountId);
        if (phase == null || new Snapshot(store.sizes(), Map.of()).catalogued(key).isEmpty()) {
            return false;
        }
        store.restart(accountId, key, phase);
        return true;
    }

    private Snapshot snapshot(String accountId) {
        return new Snapshot(store.sizes(), store.done(accountId));
    }

    /** The index sizes and the account's progress, read once per request. */
    private record Snapshot(
            Map<String, Map<Phase, Integer>> sizes, Map<String, Map<Phase, OpeningsPuzzleStore.Done>> done) {

        /**
         * The variation keys of an opening: the five London cards, or every Caro-Kann variation in
         * the index largest first, with Other Caro-Kann lines last.
         */
        List<String> keys(Opening opening) {
            if (opening == Opening.LONDON) {
                return LONDON_TAGS;
            }
            List<String> keys = new ArrayList<>();
            for (String key : sizes.keySet()) {
                if (!key.equals(CARO_KANN_OTHER) && OpeningsPuzzles.openingOf(key).orElse(null) == Opening.CARO_KANN) {
                    keys.add(key);
                }
            }
            keys.sort(Comparator.comparingInt((String key) -> -total(key)).thenComparing(key -> key));
            keys.add(CARO_KANN_OTHER);
            return keys;
        }

        /** The opening of a key that is one of the cards the catalogue shows now. */
        Optional<Opening> catalogued(String key) {
            return OpeningsPuzzles.openingOf(key).filter(opening -> keys(opening).contains(key));
        }

        int total(String key) {
            Map<Phase, Integer> size = sizes.get(key);
            return size == null ? 0 : size.values().stream().mapToInt(Integer::intValue).sum();
        }
    }

    private Variation variation(String key, Snapshot snapshot) {
        Map<Phase, Integer> size = snapshot.sizes().getOrDefault(key, Map.of());
        Map<Phase, OpeningsPuzzleStore.Done> progress = snapshot.done().getOrDefault(key, Map.of());
        List<PackageEntry> packages = new ArrayList<>();
        for (Phase phase : Phase.values()) {
            OpeningsPuzzleStore.Done counted = progress.get(phase);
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
     * shortest whose name before a comma does, else the family's first position. The London
     * System card is the table's own "London System" (1.d4 Nf6 2.Nf3 g6 3.Bf4), the position
     * Lichess gives that family tag; its Other_variations and Poisoned Pawn lines start there or
     * transpose to the same setup.
     */
    private Optional<OpeningTable.Line> line(String key) {
        String tag = key.equals(CARO_KANN_OTHER) ? CARO_KANN_FAMILY : key;
        OpeningTable.Line line = exactLines.getOrDefault(tag, prefixLines.get(tag));
        if (line == null && OpeningsPuzzles.openingOf(key).orElse(null) == Opening.CARO_KANN) {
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
