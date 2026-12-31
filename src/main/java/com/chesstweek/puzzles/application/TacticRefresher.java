package com.chesstweek.puzzles.application;

import java.util.ArrayList;
import java.util.List;
import java.util.function.BiFunction;
import java.util.function.BooleanSupplier;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import com.chesstweek.puzzles.api.PuzzleLibraryFilter;
import com.chesstweek.puzzles.api.Tactics;

/**
 * Keeps the members of every tactic up to date. Fingerprints are computed for the motif's Puzzles of the
 * pattern index that have none of its current rules version ({@link ForkFingerprints#RULES_VERSION},
 * {@link PinFingerprints#RULES_VERSION}, {@link SkewerFingerprints#RULES_VERSION},
 * {@link DiscoveredAttackFingerprints#RULES_VERSION}, {@link MotifFingerprints#RULES_VERSION},
 * {@link AdvancedThemeFingerprints#RULES_VERSION}), then the members are rebuilt:
 *
 * <ul>
 *   <li>for every import and change of ratings: the missing fingerprints just before it, in short
 *       transactions ({@link #prepare}), because the chess rules take longer than a request waits for the
 *       database; then the members inside it, like the pattern index;
 *   <li>at startup only when needed: missing fingerprints are filled, as after a rules change, and the
 *       members are rebuilt after a fill or when there are none (once after migration V79, and after a
 *       restore). It runs after the migrations and before the web server accepts requests, so no request
 *       can race it. Otherwise startup writes nothing. A failure there is logged and never stops the
 *       application; the next start tries again.
 * </ul>
 */
@Component
public class TacticRefresher implements SmartInitializingSingleton {

    private static final Logger LOGGER = LoggerFactory.getLogger(TacticRefresher.class);
    /** One motif's name, and its fingerprint rules with their version. */
    private record Motif(String name, int rulesVersion, BiFunction<String, List<String>, PatternFingerprint> rules) {}

    /** Every tactic of {@link Tactics#TACTICS}. */
    private static final List<Motif> MOTIFS = Tactics.TACTICS.stream().map(TacticRefresher::motif).toList();
    private static final int BATCH = 500;
    /** The fewest pieces a stored fingerprint may record, for a position that cannot be read. */
    private static final int UNREADABLE_PIECES = 2;

    private final TacticStore store;

    TacticRefresher(TacticStore store) {
        this.store = store;
    }

    private static Motif motif(String tactic) {
        return switch (tactic) {
            case "fork" -> new Motif(tactic, ForkFingerprints.RULES_VERSION, ForkFingerprints::of);
            case "pin" -> new Motif(tactic, PinFingerprints.RULES_VERSION, PinFingerprints::of);
            case "skewer" -> new Motif(tactic, SkewerFingerprints.RULES_VERSION, SkewerFingerprints::of);
            case "discoveredAttack" ->
                    new Motif(tactic, DiscoveredAttackFingerprints.RULES_VERSION, DiscoveredAttackFingerprints::of);
            default -> MotifFingerprints.knows(tactic)
                    ? new Motif(tactic, MotifFingerprints.RULES_VERSION,
                            (position, solution) -> MotifFingerprints.of(tactic, position, solution))
                    : new Motif(tactic, AdvancedThemeFingerprints.RULES_VERSION,
                            (position, solution) -> AdvancedThemeFingerprints.of(tactic, position, solution));
        };
    }

    @Override
    public void afterSingletonsInstantiated() {
        for (Motif motif : MOTIFS) {
            try {
                refresh(motif);
            } catch (RuntimeException exception) {
                // Missing members only hide puzzles; they must never stop the application starting.
                LOGGER.warn("Could not refresh the {} puzzles: {}", motif.name(), exception.getClass().getSimpleName());
            }
        }
    }

    private void refresh(Motif motif) {
        List<Long> pending = store.pendingFingerprints(motif.name(), motif.rulesVersion());
        if (pending.isEmpty() && !store.membersMissing(motif.name())) {
            return;
        }
        fill(motif, pending, () -> false);
        store.rebuildMembers(motif.name(), motif.rulesVersion());
        LOGGER.info("Fingerprinted {} {} Puzzles for rules version {} and rebuilt their choices",
                pending.size(), motif.name(), motif.rulesVersion());
    }

    /**
     * Fingerprints the stored Puzzles that {@code filter} will bring into the tactics, before it becomes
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
            store.rebuildMembers(motif.name(), motif.rulesVersion());
        }
    }

    /** Fingerprints the given Puzzles in batches, until {@code stopped}. */
    private void fill(Motif motif, List<Long> pending, BooleanSupplier stopped) {
        for (int start = 0; start < pending.size() && !stopped.getAsBoolean(); start += BATCH) {
            List<Long> batch = pending.subList(start, Math.min(pending.size(), start + BATCH));
            List<TacticStore.Fingerprint> fingerprints = new ArrayList<>();
            for (TacticStore.PuzzleMoves puzzle : store.puzzles(batch)) {
                fingerprints.add(fingerprint(motif, puzzle));
            }
            store.saveFingerprints(motif.name(), motif.rulesVersion(), fingerprints);
        }
    }

    private static TacticStore.Fingerprint fingerprint(Motif motif, TacticStore.PuzzleMoves puzzle) {
        try {
            PatternFingerprint result = motif.rules().apply(puzzle.positionFen(), puzzle.solution());
            return new TacticStore.Fingerprint(
                    puzzle.puzzleId(), result.familyKey().orElse(null), result.pieces(), result.plies());
        } catch (RuntimeException exception) {
            // An unreadable stored position belongs to no choice; it is not retried under these rules.
            return new TacticStore.Fingerprint(
                    puzzle.puzzleId(), null, UNREADABLE_PIECES, Math.max(1, puzzle.solution().size()));
        }
    }
}
