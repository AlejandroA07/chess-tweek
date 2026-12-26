package com.chesstweek.puzzles.application;

import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.OptionalInt;
import java.util.Set;
import java.util.stream.Stream;

import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import com.chesstweek.puzzles.api.PuzzleCorpus;
import com.chesstweek.puzzles.api.PuzzleFeature;
import com.chesstweek.puzzles.api.PuzzleLevel;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;

/**
 * Keeps the library at the app's rating. A new level stores the library again from the snapshot
 * kept on this Mac; only the very first library is downloaded unasked. While an import or a
 * compaction runs, or without that snapshot, the level waits and is tried again at the next check.
 */
@Service
public class PuzzleLevelService implements PuzzleLevel {

    private static final Logger LOGGER = LoggerFactory.getLogger(PuzzleLevelService.class);

    /** Why a first download can have stopped without the owner. */
    private static final Set<String> RESUMED =
            Set.of("interrupted", "filter_needed", "download_failed", "download_incomplete");

    private static final Duration CHECK_AGAIN = Duration.ofMinutes(15);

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
        return state(corpus.status());
    }

    private State state(PuzzleCorpus.Status status) {
        boolean automatic = store.automatic();
        OptionalInt chosen = store.chosen();
        Rating lichess = store.rating().orElse(null);
        Source source = chosen.isPresent() ? Source.OWNER : lichess != null ? Source.LICHESS : Source.DEFAULT;
        int rating = switch (source) {
            case OWNER -> chosen.getAsInt();
            case LICHESS -> lichess.best();
            case DEFAULT -> DEFAULT_RATING;
        };
        PuzzleLibraryFilter filter = status.filter();
        return new State(automatic, rating, source, lichess,
                automatic && filter != null && !filter.range().equals(PuzzleLevel.range(rating)));
    }

    @Override
    public synchronized State prepare() {
        PuzzleCorpus.Status status = corpus.status();
        boolean nothing = status.stored() == null && status.filter() == null;
        if (store.automatic() && (nothing || onlyStarter(status))) {
            firstDownload(status);
        } else if (closedWhileStoring(status)) {
            corpus.startImport(null);
        } else {
            follow();
        }
        return state();
    }

    @Override
    public synchronized State ratingRead(int rating) {
        int best = Math.max(rating, store.rating().map(Rating::best).orElse(rating));
        store.saveRating(new Rating(best, rating, clock.instant()));
        follow();
        return state();
    }

    @Override
    public synchronized State chooseRating(int rating) {
        requireChoice(rating);
        store.saveChosen(rating);
        store.setAutomatic(true);
        follow();
        return state();
    }

    @Override
    public synchronized State reset(Source source) {
        Rating lichess = store.rating().orElse(null);
        switch (source) {
            case LICHESS -> {
                if (lichess == null) {
                    throw new IllegalArgumentException("No Lichess puzzle rating was read yet");
                }
                store.saveRating(new Rating(lichess.current(), lichess.current(), lichess.checkedAt()));
                store.saveChosen(null);
            }
            case DEFAULT -> store.saveChosen(lichess == null ? null : Integer.valueOf(DEFAULT_RATING));
            case OWNER -> throw new IllegalArgumentException("A reset leaves the owner's rating");
        }
        store.setAutomatic(true);
        follow();
        return state();
    }

    @Override
    public synchronized PuzzleCorpus.StartResult choose(boolean automatic, PuzzleLibraryFilter filter) {
        PuzzleCorpus.Status status = corpus.status();
        PuzzleLibraryFilter chosen = withFeatures(
                automatic ? withRatings(filter, state(status).range()) : filter);
        // The library is already stored this way: only who decides its ratings changes.
        boolean stored = status.stored() != null && chosen.equals(status.filter())
                && automatic != store.automatic() && settled(status);
        PuzzleCorpus.StartResult result = stored ? PuzzleCorpus.StartResult.STARTED : corpus.startImport(chosen);
        if (result == PuzzleCorpus.StartResult.STARTED || result == PuzzleCorpus.StartResult.RESUMED) {
            store.setAutomatic(automatic);
        }
        return result;
    }

    @Override
    public List<FeatureRating> features() {
        PuzzleLibraryFilter filter = corpus.status().filter();
        State state = state();
        PuzzleLibraryFilter.Range library = filter == null ? state.range() : filter.range();
        PuzzleLibraryFilter.Range woodpecker = PuzzleLevel.range(PuzzleFeature.WOODPECKER, state.rating());
        return store.features().stream()
                .map(feature -> new FeatureRating(feature.feature(), feature.rating(),
                        feature.range() != null ? feature.range()
                                : feature.feature() == PuzzleFeature.WOODPECKER ? woodpecker : library,
                        feature.waiting()))
                .toList();
    }

    @Override
    public synchronized void chooseFeatureRating(PuzzleFeature feature, @Nullable Integer rating) {
        if (rating != null) {
            requireChoice(rating);
        }
        store.saveFeature(feature, rating);
        follow();
    }

    @Override
    public PuzzleLibraryFilter withFeatures(PuzzleLibraryFilter filter) {
        return filter.withExtra(store.features().stream()
                .map(PuzzleLevelStore.Feature::wanted).filter(Objects::nonNull).toList());
    }

    @Override
    public List<PuzzleLibraryFilter.Range> unused() {
        PuzzleCorpus.Status status = corpus.status();
        PuzzleLibraryFilter filter = status.filter();
        // A restored backup keeps the filter, but not the Puzzles.
        if (filter == null || status.stored() == null || onlyStarter(status)) {
            return List.of();
        }
        List<PuzzleLibraryFilter.Range> used = new ArrayList<>(List.of(filter.range()));
        if (store.automatic()) {
            used.add(state(status).range());
        }
        for (PuzzleLevelStore.Feature feature : store.features()) {
            Stream.of(feature.range(), feature.wanted()).filter(Objects::nonNull).forEach(used::add);
        }
        return filter.outside(used);
    }

    @Override
    public UnusedPuzzles countUnused() {
        long puzzles = unused().isEmpty() ? 0 : corpus.preview(withoutUnused(corpus.status())).removedPuzzles();
        return new UnusedPuzzles(puzzles, puzzles * PuzzleCorpus.BYTES_PER_PUZZLE);
    }

    @Override
    public synchronized PuzzleCorpus.StartResult removeUnused() {
        PuzzleCorpus.Status status = corpus.status();
        if (unused().isEmpty()) {
            return PuzzleCorpus.StartResult.NO_UPDATE_AVAILABLE;
        }
        if (!status.fileKept() && settled(status)) {
            corpus.checkForUpdate();
        }
        return corpus.startRemoval(withoutUnused(status));
    }

    /** The library with only the ratings in use. */
    private PuzzleLibraryFilter withoutUnused(PuzzleCorpus.Status status) {
        return withFeatures(atLevel(status));
    }

    /** The library's filter with the level's range, when it follows the level. */
    private PuzzleLibraryFilter atLevel(PuzzleCorpus.Status status) {
        State state = state(status);
        return state.waiting() ? withRatings(status.filter(), state.range()) : status.filter();
    }

    /** The app was closed while it stored the library again from the complete snapshot. */
    private static boolean closedWhileStoring(PuzzleCorpus.Status status) {
        PuzzleCorpus.ImportProgress latest = status.latestImport();
        return latest != null && latest.phase() == PuzzleCorpus.Phase.PAUSED
                && "interrupted".equals(latest.failureCode()) && latest.downloadedBytes() == latest.sourceBytes();
    }

    private static void requireChoice(int rating) {
        if (rating < LOWEST_CHOICE || rating > HIGHEST_CHOICE) {
            throw new IllegalArgumentException("The rating is outside the choices");
        }
    }

    /**
     * Brings the library to the level and the features' ratings, when nothing else is under way. When
     * every rating is stored already it only switches; otherwise it stores the library again with the
     * missing ones. Ratings no longer used stay until the owner removes them.
     */
    private void follow() {
        PuzzleCorpus.Status status = corpus.status();
        if (status.filter() == null || !settled(status)) {
            return;
        }
        List<PuzzleLibraryFilter.Range> ranges = new ArrayList<>(status.filter().stored());
        store.features().stream().map(PuzzleLevelStore.Feature::wanted).filter(Objects::nonNull).forEach(ranges::add);
        PuzzleLibraryFilter wanted = atLevel(status).withExtra(ranges);
        if (!wanted.stored().equals(status.filter().stored())) {
            if (status.fileKept()) {
                LOGGER.info("Puzzle library for {}: {}", wanted, corpus.startImport(wanted));
            }
        } else if (!wanted.equals(status.filter())
                || store.features().stream().anyMatch(PuzzleLevelStore.Feature::waiting)) {
            corpus.switchTo(wanted);
        }
    }

    private static boolean onlyStarter(PuzzleCorpus.Status status) {
        return status.stored() != null && PuzzleCorpus.STARTER_VERSION.equals(status.stored().importerVersion());
    }

    /**
     * Stores the starter pack, and at a later check downloads the first library at Standard quality,
     * or continues a first download that stopped by itself. One the owner cancelled, or that failed
     * for good, stays for the owner to decide.
     */
    private void firstDownload(PuzzleCorpus.Status status) {
        PuzzleCorpus.ImportProgress latest = status.latestImport();
        boolean start = latest == null;
        boolean resume = latest != null && latest.phase() == PuzzleCorpus.Phase.PAUSED
                && latest.failureCode() != null && RESUMED.contains(latest.failureCode());
        if (!start && !resume) {
            return;
        }
        if (start && corpus.installStarter()) {
            return;
        }
        if (start && !checkedLately(status)
                && corpus.checkForUpdate().outcome() != PuzzleCorpus.UpdateCheckOutcome.CHECKED) {
            return;
        }
        PuzzleLibraryFilter.Range range = state(status).range();
        PuzzleCorpus.StartResult result = corpus.startImport(withFeatures(PuzzleLibraryFilter.standard(range)));
        LOGGER.info("First Puzzle library for ratings {} to below {}: {}", range.low(), range.high(), result);
    }

    /** A download that cannot start, as when the disk is full, asks Lichess again only after a while. */
    private boolean checkedLately(PuzzleCorpus.Status status) {
        return status.lastCheck() != null
                && status.lastCheck().checkedAt().isAfter(clock.instant().minus(CHECK_AGAIN));
    }

    /** Whether no import is running or waiting to be resumed. */
    private static boolean settled(PuzzleCorpus.Status status) {
        PuzzleCorpus.ImportProgress latest = status.latestImport();
        return latest == null || latest.phase() == PuzzleCorpus.Phase.VERIFIED
                || latest.phase() == PuzzleCorpus.Phase.FAILED;
    }

    private static PuzzleLibraryFilter withRatings(PuzzleLibraryFilter filter, PuzzleLibraryFilter.Range range) {
        return new PuzzleLibraryFilter(range.low(), range.high(),
                filter.maxDeviation(), filter.minPopularity(), filter.minPlays());
    }
}
