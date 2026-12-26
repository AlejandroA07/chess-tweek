package com.chesstweek.puzzles.application;

import java.util.ArrayList;
import java.util.List;
import java.util.function.BiFunction;
import java.util.function.BooleanSupplier;
import java.util.stream.Stream;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import com.chesstweek.puzzles.api.PatternFamilies;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;
import com.chesstweek.puzzles.application.PatternFamilyStore;
import com.chesstweek.puzzles.application.PuzzleLibraryChanged;

/**
 * Keeps the families of every motif up to date. Fingerprints are computed for the motif's Puzzles of the
 * pattern index that have none of its current rules version ({@link ForkFingerprints#RULES_VERSION},
 * {@link PinFingerprints#RULES_VERSION}, {@link SkewerFingerprints#RULES_VERSION},
 * {@link DiscoveredAttackFingerprints#RULES_VERSION}, {@link MateFingerprints#RULES_VERSION},
 * {@link MotifFingerprints#RULES_VERSION}, {@link AdvancedThemeFingerprints#RULES_VERSION}), then the packages are rebuilt:
 *
 * <ul>
 *   <li>for every import and change of ratings: the missing fingerprints just before it, in short
 *       transactions ({@link #prepare}), because the chess rules take longer than a request waits for the
 *       database; then the packages inside it, like the pattern index;
 *   <li>at startup only when needed: fingerprints are filled when missing (once after migration
 *       V43 for forks, V55 for pins, V58 for skewers, V59 for discovered
 *       attacks, V63 for the other tactics, and after a rules change), and the packages are
 *       rebuilt after a fill or when they are stale (built under an older grouping, or never built
 *       after a fill). It runs after the migrations and before the web server accepts requests, so
 *       no request can race it. Otherwise startup writes nothing. A failure there is logged and
 *       never stops the application; the next start tries again.
 * </ul>
 */
@Component
public class PatternFamilyRefresher implements SmartInitializingSingleton {

    private static final Logger LOGGER = LoggerFactory.getLogger(PatternFamilyRefresher.class);
    /** One motif's name, and its fingerprint rules with their version. */
    private record Motif(String name, int rulesVersion, BiFunction<String, List<String>, PatternFingerprint> rules) {}

    /** Every motif of {@link PatternFamilies#MOTIFS}. */
    private static final List<Motif> MOTIFS = Stream.of(Stream.of(
            new Motif("fork", ForkFingerprints.RULES_VERSION, ForkFingerprints::of),
            new Motif("pin", PinFingerprints.RULES_VERSION, PinFingerprints::of),
            new Motif("skewer", SkewerFingerprints.RULES_VERSION, SkewerFingerprints::of),
            new Motif("discoveredAttack", DiscoveredAttackFingerprints.RULES_VERSION, DiscoveredAttackFingerprints::of)),
            PatternFamilies.OTHER_MOTIFS.stream().map(theme -> new Motif(theme, MotifFingerprints.RULES_VERSION,
                    (position, solution) -> MotifFingerprints.of(theme, position, solution))),
            PatternFamilies.ADVANCED_THEMES.stream().map(theme -> new Motif(theme, AdvancedThemeFingerprints.RULES_VERSION,
                    (position, solution) -> AdvancedThemeFingerprints.of(theme, position, solution))),
            PatternFamilies.NAMED_MATES.stream().map(
                    theme -> new Motif(theme, MateFingerprints.RULES_VERSION, MateFingerprints::of)))
            .flatMap(motifs -> motifs).toList();
    private static final int BATCH = 500;
    /** The fewest pieces a stored fingerprint may record, for a position that cannot be read. */
    private static final int UNREADABLE_PIECES = 2;

    private final PatternFamilyStore store;

    PatternFamilyRefresher(PatternFamilyStore store) {
        this.store = store;
    }

    @Override
    public void afterSingletonsInstantiated() {
        for (Motif motif : MOTIFS) {
            try {
                refresh(motif);
            } catch (RuntimeException exception) {
                // Missing families only hide packages; they must never stop the application starting.
                LOGGER.warn("Could not refresh the {} families: {}", motif.name(), exception.getClass().getSimpleName());
            }
        }
    }

    private void refresh(Motif motif) {
        List<Long> pending = store.pendingFingerprints(motif.name(), motif.rulesVersion());
        if (pending.isEmpty() && !store.packagesStale(motif.name())) {
            return;
        }
        fill(motif, pending, () -> false);
        store.rebuildPackages(motif.name(), motif.rulesVersion());
        LOGGER.info("Fingerprinted {} {} Puzzles for rules version {} and rebuilt their families",
                pending.size(), motif.name(), motif.rulesVersion());
    }

    /**
     * Fingerprints the stored Puzzles that {@code filter} will bring into the families, before it becomes
     * the library's. Each batch is its own transaction, so requests can write in between; stopping early
     * loses nothing, since the rest is still missing the next time.
     */
    void prepare(PuzzleLibraryFilter filter, BooleanSupplier stopped) {
        for (Motif motif : MOTIFS) {
            if (stopped.getAsBoolean()) {
                return;
            }
            fill(motif, store.pendingFingerprints(motif.name(), motif.rulesVersion(), filter), stopped);
        }
    }

    /**
     * Runs inside the import that changed the library, after {@link #prepare} did the slow part; a storage
     * failure fails the import.
     */
    @EventListener
    void libraryChanged(PuzzleLibraryChanged event) {
        for (Motif motif : MOTIFS) {
            fill(motif, store.pendingFingerprints(motif.name(), motif.rulesVersion()), () -> false);
            store.rebuildPackages(motif.name(), motif.rulesVersion());
        }
    }

    /** Fingerprints the given Puzzles in batches, until {@code stopped}. */
    private void fill(Motif motif, List<Long> pending, BooleanSupplier stopped) {
        for (int start = 0; start < pending.size() && !stopped.getAsBoolean(); start += BATCH) {
            List<Long> batch = pending.subList(start, Math.min(pending.size(), start + BATCH));
            List<PatternFamilyStore.Fingerprint> fingerprints = new ArrayList<>();
            for (PatternFamilyStore.PuzzleMoves puzzle : store.puzzles(batch)) {
                fingerprints.add(fingerprint(motif, puzzle));
            }
            store.saveFingerprints(motif.name(), motif.rulesVersion(), fingerprints);
        }
    }

    private static PatternFamilyStore.Fingerprint fingerprint(Motif motif, PatternFamilyStore.PuzzleMoves puzzle) {
        try {
            PatternFingerprint result = motif.rules().apply(puzzle.positionFen(), puzzle.solution());
            return new PatternFamilyStore.Fingerprint(
                    puzzle.puzzleId(), result.familyKey().orElse(null), result.pieces(), result.plies());
        } catch (RuntimeException exception) {
            // An unreadable stored position belongs to no family; it is not retried under these rules.
            return new PatternFamilyStore.Fingerprint(
                    puzzle.puzzleId(), null, UNREADABLE_PIECES, Math.max(1, puzzle.solution().size()));
        }
    }
}
