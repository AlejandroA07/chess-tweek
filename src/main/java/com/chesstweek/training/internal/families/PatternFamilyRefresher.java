package com.chesstweek.training.internal.families;

import java.util.ArrayList;
import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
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
 *   <li>at startup only when fingerprints are missing: once after migration V43 (about 10 seconds
 *       on the full library) and after a rules change. Otherwise startup writes nothing. A failure
 *       there is logged and never stops the application; the next start tries again.
 * </ul>
 */
@Component
public class PatternFamilyRefresher implements ApplicationRunner {

    private static final Logger LOGGER = LoggerFactory.getLogger(PatternFamilyRefresher.class);
    private static final String MOTIF = "fork";
    private static final int BATCH = 500;

    private final JdbcPatternFamilyStore store;
    private volatile boolean preparing;

    PatternFamilyRefresher(JdbcPatternFamilyStore store) {
        this.store = store;
    }

    /** Whether the startup fill is still running, so the families may not be complete yet. */
    public boolean preparing() {
        return preparing;
    }

    @Override
    public void run(ApplicationArguments arguments) {
        try {
            List<Long> pending = store.pendingFingerprints(MOTIF, ForkFingerprints.RULES_VERSION);
            if (pending.isEmpty()) {
                return;
            }
            preparing = true;
            fill(pending);
            store.rebuildPackages(MOTIF, ForkFingerprints.RULES_VERSION);
            LOGGER.info("Fingerprinted {} fork Puzzles for rules version {}",
                    pending.size(), ForkFingerprints.RULES_VERSION);
        } catch (RuntimeException exception) {
            // Missing families only hide packages; they must never stop the application starting.
            LOGGER.warn("Could not refresh the fork families: {}", exception.getClass().getSimpleName());
        } finally {
            preparing = false;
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
                    puzzle.puzzleId(), null, 2, Math.max(1, puzzle.solution().size()));
        }
    }
}
