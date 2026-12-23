package com.chesstweek.puzzles.application;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.stereotype.Component;

import com.chesstweek.shared.database.MaintenanceLock;
import com.chesstweek.shared.database.RestoreAtStart;

/**
 * Rebuilds the Puzzle indexes at the first start after a restore, before the server opens: a
 * backup holds no corpus indexes and only the Puzzles the owner's history uses, so the library is
 * small and the rebuild takes moments (docs/specs/backup-restore.md). A failure is logged; the
 * next corpus download rebuilds them as well.
 */
@Component
class RestoredLibraryRefresh implements SmartInitializingSingleton {

    private static final Logger LOGGER = LoggerFactory.getLogger(RestoredLibraryRefresh.class);

    private final RestoreAtStart restore;
    private final PuzzleLibraryStore store;
    private final MaintenanceLock maintenance;

    RestoredLibraryRefresh(RestoreAtStart restore, PuzzleLibraryStore store, MaintenanceLock maintenance) {
        this.restore = restore;
        this.store = store;
        this.maintenance = maintenance;
    }

    @Override
    public void afterSingletonsInstantiated() {
        if (!restore.restored()) {
            return;
        }
        try {
            maintenance.run(store::refreshIndexes);
            LOGGER.info("Rebuilt the Puzzle indexes after the restore");
        } catch (RuntimeException exception) {
            LOGGER.warn("Could not rebuild the Puzzle indexes after the restore: {}",
                    exception.getClass().getSimpleName());
        }
    }
}
