package com.chesstweek.puzzles.application;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.Test;

import com.chesstweek.puzzles.api.PuzzleCorpus;
import com.chesstweek.puzzles.api.PuzzleLevel;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** The automatic level: the best rating, its range, and when the library is stored again. */
class PuzzleLevelServiceTest {

    private static final Instant NOW = Instant.parse("2026-12-26T10:00:00Z");
    private static final PuzzleLibraryFilter AT_1650 = new PuzzleLibraryFilter(1450, 1650, 90, 80, 200);
    private static final PuzzleLibraryFilter AT_1700 = new PuzzleLibraryFilter(1500, 1700, 90, 80, 200);
    private static final PuzzleLibraryFilter OWN = new PuzzleLibraryFilter(1800, 2000, 80, 90, 1000);

    private final FakeStore store = new FakeStore();
    private final FakeCorpus corpus = new FakeCorpus();
    private final PuzzleLevelService level =
            new PuzzleLevelService(store, corpus, Clock.fixed(NOW, ZoneOffset.UTC));

    @Test
    void aLevelIsTheRatingRoundedDownTo50AndKeepsThe200Below() {
        assertThat(PuzzleLevel.range(1690)).isEqualTo(new PuzzleLibraryFilter.Range(1450, 1650));
        assertThat(PuzzleLevel.range(1699)).isEqualTo(new PuzzleLibraryFilter.Range(1450, 1650));
        assertThat(PuzzleLevel.range(1700)).isEqualTo(new PuzzleLibraryFilter.Range(1500, 1700));
        // Ratings Lichess never gives still make a range the filter accepts.
        for (int rating : new int[] {0, 5_000}) {
            PuzzleLibraryFilter.Range range = PuzzleLevel.range(rating);
            assertThat(new PuzzleLibraryFilter(range.low(), range.high(), 90, 80, 200)).isNotNull();
        }
    }

    @Test
    void onlyAHigherRatingMovesTheLibraryAndALowerOneIsRemembered() {
        corpus.filter = AT_1650;
        level.ratingRead(1690);
        assertThat(corpus.started).isEmpty();

        PuzzleLevel.State lower = level.ratingRead(1450);
        assertThat(lower.rating()).isEqualTo(new PuzzleLevel.Rating(1690, 1450, NOW));
        assertThat(lower.waiting()).isFalse();
        level.ratingRead(1699);
        assertThat(corpus.started).isEmpty();

        // The quality limits stay as the owner chose them.
        level.ratingRead(1700);
        assertThat(corpus.started).containsExactly(AT_1700);
    }

    @Test
    void theOwnerCanGoBackToTheCurrentRating() {
        corpus.filter = AT_1650;
        level.ratingRead(1690);
        level.ratingRead(1460);

        assertThat(level.useCurrentRating().rating()).isEqualTo(new PuzzleLevel.Rating(1460, 1460, NOW));
        assertThat(corpus.started).containsExactly(new PuzzleLibraryFilter(1250, 1450, 90, 80, 200));
    }

    @Test
    void anOwnRangeTurnsTheLevelOffUntilItIsChosenAgain() {
        corpus.filter = AT_1650;
        level.ratingRead(1690);
        assertThat(level.choose(false, OWN)).isEqualTo(PuzzleCorpus.StartResult.STARTED);
        corpus.filter = OWN;
        assertThat(level.ratingRead(1750).automatic()).isFalse();
        assertThat(corpus.started).containsExactly(OWN);

        // Back to the level: its ratings, whatever the request says, with the chosen quality.
        assertThat(level.choose(true, OWN)).isEqualTo(PuzzleCorpus.StartResult.STARTED);
        assertThat(level.state().automatic()).isTrue();
        assertThat(corpus.started).containsExactly(OWN, new PuzzleLibraryFilter(1550, 1750, 80, 90, 1000));
    }

    @Test
    void choosingTheStoredRangeOnlyChangesWhoDecides() {
        corpus.filter = AT_1650;
        level.ratingRead(1690);

        assertThat(level.choose(false, AT_1650)).isEqualTo(PuzzleCorpus.StartResult.STARTED);
        assertThat(level.state().automatic()).isFalse();
        assertThat(level.choose(true, AT_1650)).isEqualTo(PuzzleCorpus.StartResult.STARTED);
        assertThat(level.state().automatic()).isTrue();
        assertThat(corpus.started).isEmpty();
    }

    @Test
    void aRefusedChoiceChangesNothing() {
        corpus.filter = AT_1650;
        level.ratingRead(1690);
        corpus.result = PuzzleCorpus.StartResult.INSUFFICIENT_DISK;

        assertThat(level.choose(false, OWN)).isEqualTo(PuzzleCorpus.StartResult.INSUFFICIENT_DISK);
        assertThat(level.state().automatic()).isTrue();
    }

    @Test
    void theLevelNeedsARating() {
        assertThatThrownBy(() -> level.choose(true, OWN)).isInstanceOf(IllegalArgumentException.class);
        assertThat(level.useCurrentRating().rating()).isNull();
        assertThat(corpus.started).isEmpty();
    }

    @Test
    void aNewLevelWaitsForTheFirstChoiceTheKeptFileAndARunningImport() {
        // No library yet: the owner still sees the preview first.
        assertThat(level.ratingRead(1690).waiting()).isFalse();
        corpus.filter = AT_1650;

        // Without the snapshot it would need a download, which is never started unasked.
        corpus.fileKept = false;
        assertThat(level.ratingRead(1700).waiting()).isTrue();
        corpus.fileKept = true;
        for (PuzzleCorpus.Phase phase : List.of(PuzzleCorpus.Phase.IMPORTING, PuzzleCorpus.Phase.PAUSED)) {
            corpus.phase = phase;
            level.ratingRead(1700);
        }
        assertThat(corpus.started).isEmpty();

        corpus.phase = PuzzleCorpus.Phase.VERIFIED;
        level.ratingRead(1700);
        assertThat(corpus.started).containsExactly(AT_1700);
    }

    private static final class FakeStore implements PuzzleLevelStore {
        private boolean automatic = true;
        private PuzzleLevel.@Nullable Rating rating;

        @Override
        public boolean automatic() {
            return automatic;
        }

        @Override
        public void setAutomatic(boolean automatic) {
            this.automatic = automatic;
        }

        @Override
        public Optional<PuzzleLevel.Rating> rating() {
            return Optional.ofNullable(rating);
        }

        @Override
        public void saveRating(PuzzleLevel.Rating rating) {
            this.rating = rating;
        }
    }

    private static final class FakeCorpus implements PuzzleCorpus {
        private final List<PuzzleLibraryFilter> started = new ArrayList<>();
        private @Nullable PuzzleLibraryFilter filter;
        private boolean fileKept = true;
        private Phase phase = Phase.VERIFIED;
        private StartResult result = StartResult.STARTED;

        @Override
        public Status status() {
            ImportProgress latest = new ImportProgress(1, phase, null, LocalDate.of(2026, 12, 1),
                    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, false, NOW, NOW, null);
            return new Status(new Storage(0, 0, 0, 0, 0),
                    new StoredSnapshot(1, LocalDate.of(2026, 12, 1), "url", "checksum", "v1", 1, NOW), null, latest, List.of(), null, filter, fileKept);
        }

        @Override
        public StartResult startImport(@Nullable PuzzleLibraryFilter filter) {
            if (result == StartResult.STARTED) {
                started.add(filter);
            }
            return result;
        }

        @Override
        public UpdateCheckResult checkForUpdate() {
            throw new AssertionError("The level never asks for a snapshot");
        }

        @Override
        public Preview preview(PuzzleLibraryFilter filter) {
            throw new AssertionError("The level never previews");
        }

        @Override
        public boolean cancelImport() {
            throw new AssertionError("The level never cancels");
        }

        @Override
        public CompactResult compactDatabase() {
            throw new AssertionError("The level never compacts");
        }
    }
}
