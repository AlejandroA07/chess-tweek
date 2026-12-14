package com.chesstweek.training.internal.families;

import java.util.ArrayList;
import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import com.chesstweek.training.internal.persistence.JdbcPatternFamilyStore;
import com.chesstweek.training.internal.persistence.PuzzleLibraryChanged;

/**
 * Keeps the fork families up to date. Fingerprints are computed for the fork ladder Puzzles that
 * have none of the current {@link ForkFingerprints#RULES_VERSION}, then the packages are rebuilt:
 *
 * <ul>
 *   <li>after every import, inside the import, like the ladder index, so no second writer ever
 *       races a request; only the import's new Puzzles need fingerprints;
 *   <li>at startup only when needed: fingerprints are filled when missing (once after migration
 *       V43, about 10 seconds on the full library, and after a rules change), and the packages are
 *       rebuilt after a fill or when they are stale (built under an older grouping, or never built
 *       after a fill). It runs after the migrations and before the web server accepts requests, so
 *       no request can race it. Otherwise startup writes nothing. A failure there is logged and
 *       never stops the application; the next start tries again.
 * </ul>
 */
@Component
public class PatternFamilyRefresher implements SmartInitializingSingleton {

    private static final Logger LOGGER = LoggerFactory.getLogger(PatternFamilyRefresher.class);
    private static final String MOTIF = "fork";
    private static final int BATCH = 500;
    /** The fewest pieces a stored fingerprint may record, for a position that cannot be read. */
    private static final int UNREADABLE_PIECES = 2;

    private final JdbcPatternFamilyStore store;

    PatternFamilyRefresher(JdbcPatternFamilyStore store) {
        this.store = store;
    }

    @Override
    public void afterSingletonsInstantiated() {
        try {
            List<Long> pending = store.pendingFingerprints(MOTIF, ForkFingerprints.RULES_VERSION);
            if (pending.isEmpty() && !store.packagesStale(MOTIF)) {
                return;
            }
            fill(pending);
            store.rebuildPackages(MOTIF, ForkFingerprints.RULES_VERSION);
            LOGGER.info("Fingerprinted {} fork Puzzles for rules version {} and rebuilt the fork families",
                    pending.size(), ForkFingerprints.RULES_VERSION);
        } catch (RuntimeException exception) {
            // Missing families only hide packages; they must never stop the application starting.
            LOGGER.warn("Could not refresh the fork families: {}", exception.getClass().getSimpleName());
        }
    }

    /** Runs inside the import that changed the library; a storage failure fails the import. */
    @EventListener
    void libraryChanged(PuzzleLibraryChanged event) {
        fill(store.pendingFingerprints(MOTIF, ForkFingerprints.RULES_VERSION));
        store.rebuildPackages(MOTIF, ForkFingerprints.RULES_VERSION);
    }

    /** Fingerprints the given Puzzles in batches. */
    private void fill(List<Long> pending) {
        for (int start = 0; start < pending.size(); start += BATCH) {
            List<Long> batch = pending.subList(start, Math.min(pending.size(), start + BATCH));
            List<JdbcPatternFamilyStore.Fingerprint> fingerprints = new ArrayList<>();
            for (JdbcPatternFamilyStore.PuzzleMoves puzzle : store.puzzles(batch)) {
                fingerprints.add(fingerprint(puzzle));
            }
            store.saveFingerprints(MOTIF, ForkFingerprints.RULES_VERSION, fingerprints);
        }
    }

    private static JdbcPatternFamilyStore.Fingerprint fingerprint(JdbcPatternFamilyStore.PuzzleMoves puzzle) {
        try {
            ForkFingerprints.Result result = ForkFingerprints.of(puzzle.positionFen(), puzzle.solution());
            return new JdbcPatternFamilyStore.Fingerprint(
                    puzzle.puzzleId(), result.familyKey().orElse(null), result.pieces(), result.plies());
        } catch (RuntimeException exception) {
            // An unreadable stored position belongs to no family; it is not retried under these rules.
            return new JdbcPatternFamilyStore.Fingerprint(
                    puzzle.puzzleId(), null, UNREADABLE_PIECES, Math.max(1, puzzle.solution().size()));
        }
    }
}
