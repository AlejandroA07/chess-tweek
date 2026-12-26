package com.chesstweek.puzzles.application;

import java.time.Clock;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import com.chesstweek.puzzles.api.PuzzleCorpus;
import com.chesstweek.puzzles.api.PuzzleLevel;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;

/**
 * Follows the owner's best Lichess puzzle rating. A new level stores the library again from the
 * snapshot kept on this Mac; it never downloads. While an import or a compaction runs, or without
 * that snapshot, the level waits and is tried again at the next rating read.
 */
@Service
public class PuzzleLevelService implements PuzzleLevel {

    private static final Logger LOGGER = LoggerFactory.getLogger(PuzzleLevelService.class);

    private final PuzzleLevelStore store;
    private final PuzzleCorpus corpus;
    private final Clock clock;

    @Autowired
    public PuzzleLevelService(PuzzleLevelStore store, PuzzleCorpus corpus) {
        this(store, corpus, Clock.systemUTC());
    }

    PuzzleLevelService(PuzzleLevelStore store, PuzzleCorpus corpus, Clock clock) {
        this.store = store;
        this.corpus = corpus;
        this.clock = clock;
    }

    @Override
    public State state() {
        boolean automatic = store.automatic();
        Rating rating = store.rating().orElse(null);
        PuzzleLibraryFilter filter = corpus.status().filter();
        return new State(automatic, rating,
                automatic && rating != null && filter != null && !filter.range().equals(rating.range()));
    }

    @Override
    public synchronized State ratingRead(int rating) {
        int best = Math.max(rating, store.rating().map(Rating::best).orElse(rating));
        store.saveRating(new Rating(best, rating, clock.instant()));
        follow();
        return state();
    }

    @Override
    public synchronized PuzzleCorpus.StartResult choose(boolean automatic, PuzzleLibraryFilter filter) {
        PuzzleLibraryFilter chosen = filter;
        if (automatic) {
            Rating rating = store.rating()
                    .orElseThrow(() -> new IllegalArgumentException("No Lichess puzzle rating was read yet"));
            chosen = withRatings(filter, rating.range());
        }
        // The library is already stored this way: only who decides its ratings changes.
        PuzzleCorpus.Status status = corpus.status();
        boolean stored = status.stored() != null && chosen.equals(status.filter()) && automatic != store.automatic() && settled();
        PuzzleCorpus.StartResult result = stored ? PuzzleCorpus.StartResult.STARTED : corpus.startImport(chosen);
        if (result == PuzzleCorpus.StartResult.STARTED || result == PuzzleCorpus.StartResult.RESUMED) {
            store.setAutomatic(automatic);
        }
        return result;
    }

    @Override
    public synchronized State useCurrentRating() {
        store.rating().ifPresent(rating ->
                store.saveRating(new Rating(rating.current(), rating.current(), rating.checkedAt())));
        follow();
        return state();
    }

    /** Stores the library for the level when it has another range and nothing else is under way. */
    private void follow() {
        if (!state().waiting()) {
            return;
        }
        PuzzleCorpus.Status status = corpus.status();
        if (!settled() || !status.fileKept()) {
            return;
        }
        PuzzleLibraryFilter.Range range = store.rating().orElseThrow().range();
        PuzzleCorpus.StartResult result = corpus.startImport(withRatings(status.filter(), range));
        LOGGER.info("Puzzle library for ratings {} to below {}: {}", range.low(), range.high(), result);
    }

    /** Whether no import is running or waiting to be resumed. */
    private boolean settled() {
        PuzzleCorpus.ImportProgress latest = corpus.status().latestImport();
        return latest == null || latest.phase() == PuzzleCorpus.Phase.VERIFIED
                || latest.phase() == PuzzleCorpus.Phase.FAILED;
    }

    private static PuzzleLibraryFilter withRatings(PuzzleLibraryFilter filter, PuzzleLibraryFilter.Range range) {
        return new PuzzleLibraryFilter(range.low(), range.high(),
                filter.maxDeviation(), filter.minPopularity(), filter.minPlays());
    }
}
