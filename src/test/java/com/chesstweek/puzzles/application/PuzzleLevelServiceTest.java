package com.chesstweek.puzzles.application;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.OptionalInt;

import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.Test;

import com.chesstweek.puzzles.api.PuzzleCorpus;
import com.chesstweek.puzzles.api.PuzzleFeature;
import com.chesstweek.puzzles.api.PuzzleLevel;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** The automatic level: the best rating, its range, and when the library is stored again. */
class PuzzleLevelServiceTest {

    private static final Instant NOW = Instant.parse("2026-12-26T10:00:00Z");
    private static final PuzzleLibraryFilter AT_1650 = new PuzzleLibraryFilter(1400, 1700, 90, 80, 200);
    private static final PuzzleLibraryFilter AT_1700 = new PuzzleLibraryFilter(1450, 1750, 90, 80, 200);
    /** After 1650: the ratings only that level used are kept. */
    private static final PuzzleLibraryFilter AT_1700_AND_BELOW =
            AT_1700.withExtra(List.of(new PuzzleLibraryFilter.Range(1400, 1450)));
    private static final PuzzleLibraryFilter AT_1500 = new PuzzleLibraryFilter(1250, 1550, 90, 80, 200);
    private static final PuzzleLibraryFilter OWN = new PuzzleLibraryFilter(1800, 2000, 80, 90, 1000);

    private final FakeStore store = new FakeStore();
    private final FakeCorpus corpus = new FakeCorpus();
    private final PuzzleLevelService level =
            new PuzzleLevelService(store, corpus, Clock.fixed(NOW, ZoneOffset.UTC));

    @Test
    void aLevelIsTheRatingRoundedDownTo50AndKeeps250BelowTo50Above() {
        assertThat(PuzzleLevel.range(1500)).isEqualTo(new PuzzleLibraryFilter.Range(1250, 1550));
        assertThat(PuzzleLevel.range(1690)).isEqualTo(new PuzzleLibraryFilter.Range(1400, 1700));
        assertThat(PuzzleLevel.range(1699)).isEqualTo(new PuzzleLibraryFilter.Range(1400, 1700));
        assertThat(PuzzleLevel.range(1700)).isEqualTo(new PuzzleLibraryFilter.Range(1450, 1750));
        // Woodpecker's sets come from the 50 points that end 200 below the level.
        assertThat(PuzzleLevel.range(PuzzleFeature.WOODPECKER, 1690)).isEqualTo(new PuzzleLibraryFilter.Range(1400, 1450));
        assertThat(PuzzleLevel.range(PuzzleFeature.WOODPECKER, 1500)).isEqualTo(new PuzzleLibraryFilter.Range(1250, 1300));
        assertThat(PuzzleLevel.range(PuzzleFeature.PUZZLES, 1690)).isEqualTo(PuzzleLevel.range(1690));
        // Ratings Lichess never gives still make a range the filter accepts.
        for (int rating : new int[] {0, 5_000}) {
            assertThat(PuzzleLibraryFilter.standard(PuzzleLevel.range(rating))).isNotNull();
        }
    }

    @Test
    void theOwnersRatingComesBeforeLichessAndLichessBeforeTheDefault() {
        corpus.filter = AT_1500;
        assertThat(level.state()).isEqualTo(
                new PuzzleLevel.State(true, 1500, PuzzleLevel.Source.DEFAULT, null, false));

        PuzzleLevel.Rating lichess = new PuzzleLevel.Rating(1690, 1690, NOW);
        assertThat(level.ratingRead(1690)).isEqualTo(
                new PuzzleLevel.State(true, 1690, PuzzleLevel.Source.LICHESS, lichess, true));

        assertThat(level.chooseRating(1523)).isEqualTo(
                new PuzzleLevel.State(true, 1523, PuzzleLevel.Source.OWNER, lichess, false));
        // Lichess is still read, but no longer decides.
        assertThat(level.ratingRead(1900).rating()).isEqualTo(1523);
    }

    @Test
    void anOwnRatingMustBeOneOfTheChoices() {
        for (int rating : new int[] {399, 3201}) {
            assertThatThrownBy(() -> level.chooseRating(rating)).isInstanceOf(IllegalArgumentException.class);
        }
        assertThat(level.state().source()).isEqualTo(PuzzleLevel.Source.DEFAULT);
    }

    @Test
    void aResetGoesBackToTheCurrentLichessRatingOrToTheDefault() {
        corpus.filter = AT_1650;
        assertThatThrownBy(() -> level.reset(PuzzleLevel.Source.LICHESS)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> level.reset(PuzzleLevel.Source.OWNER)).isInstanceOf(IllegalArgumentException.class);
        level.ratingRead(1690);
        level.ratingRead(1460);
        level.chooseRating(2000);

        assertThat(level.reset(PuzzleLevel.Source.LICHESS)).isEqualTo(new PuzzleLevel.State(
                true, 1460, PuzzleLevel.Source.LICHESS, new PuzzleLevel.Rating(1460, 1460, NOW), true));
        // With a Lichess rating known, the default has to win over it.
        PuzzleLevel.State back = level.reset(PuzzleLevel.Source.DEFAULT);
        assertThat(back.rating()).isEqualTo(1500);
        assertThat(back.source()).isEqualTo(PuzzleLevel.Source.OWNER);
    }

    @Test
    void withoutLichessAResetLeavesRoomForALaterLichessRating() {
        level.chooseRating(2000);
        assertThat(level.reset(PuzzleLevel.Source.DEFAULT).source()).isEqualTo(PuzzleLevel.Source.DEFAULT);
        assertThat(level.ratingRead(1690).rating()).isEqualTo(1690);
    }

    @Test
    void onlyAHigherRatingMovesTheLibraryAndALowerOneIsRemembered() {
        corpus.filter = AT_1650;
        level.ratingRead(1690);
        assertThat(corpus.started).isEmpty();

        PuzzleLevel.State lower = level.ratingRead(1450);
        assertThat(lower.lichess()).isEqualTo(new PuzzleLevel.Rating(1690, 1450, NOW));
        assertThat(lower.waiting()).isFalse();
        level.ratingRead(1699);
        assertThat(corpus.started).isEmpty();

        // The quality limits stay as the owner chose them.
        level.ratingRead(1700);
        assertThat(corpus.started).containsExactly(AT_1700_AND_BELOW);
    }

    @Test
    void anOwnRangeTurnsTheLevelOffUntilARatingIsChosenAgain() {
        corpus.filter = AT_1650;
        level.ratingRead(1690);
        assertThat(level.choose(false, OWN)).isEqualTo(PuzzleCorpus.StartResult.STARTED);
        corpus.filter = OWN;
        assertThat(level.ratingRead(1750).automatic()).isFalse();
        level.prepare();
        assertThat(corpus.started).containsExactly(OWN);

        // Back to the level: its ratings, whatever the request says, with the chosen quality.
        assertThat(level.choose(true, OWN)).isEqualTo(PuzzleCorpus.StartResult.STARTED);
        assertThat(level.state().automatic()).isTrue();
        assertThat(corpus.started).containsExactly(OWN, new PuzzleLibraryFilter(1500, 1800, 80, 90, 1000));

        level.choose(false, OWN);
        assertThat(level.chooseRating(1600).automatic()).isTrue();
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
    void theFirstLibraryIsDownloadedForTheRatingWithoutAsking() {
        corpus.empty();
        corpus.starterLeft = true;
        level.prepare();
        // The starter pack first; the next check downloads the library.
        assertThat(corpus.version).isEqualTo(PuzzleCorpus.STARTER_VERSION);
        assertThat(corpus.checks).isZero();
        assertThat(corpus.started).isEmpty();
        level.prepare();
        assertThat(corpus.checks).isEqualTo(1);
        assertThat(corpus.started).containsExactly(AT_1500);
    }

    @Test
    void aLichessRatingReadAfterTheStarterPackDecidesTheDownload() {
        corpus.empty();
        corpus.starterLeft = true;
        level.prepare();
        level.ratingRead(1690);
        assertThat(corpus.started).isEmpty();
        level.prepare();
        assertThat(corpus.started).containsExactly(AT_1650);
    }

    @Test
    void withoutTheInternetTheFirstDownloadWaitsForTheNextCheck() {
        corpus.empty();
        corpus.online = false;
        level.prepare();
        assertThat(corpus.started).isEmpty();
        corpus.online = true;
        level.prepare();
        assertThat(corpus.started).containsExactly(AT_1500);
    }

    @Test
    void aFirstDownloadContinuesUnlessTheOwnerStoppedIt() {
        corpus.empty();
        corpus.phase = PuzzleCorpus.Phase.PAUSED;
        corpus.failureCode = "cancelled";
        level.prepare();
        corpus.phase = PuzzleCorpus.Phase.FAILED;
        corpus.failureCode = "source_corrupt";
        level.prepare();
        corpus.phase = PuzzleCorpus.Phase.DOWNLOADING;
        corpus.failureCode = null;
        level.prepare();
        assertThat(corpus.started).isEmpty();

        corpus.phase = PuzzleCorpus.Phase.PAUSED;
        corpus.failureCode = "interrupted";
        level.prepare();
        assertThat(corpus.started).containsExactly(AT_1500);
        assertThat(corpus.checks).isZero();
    }

    @Test
    void anOwnRangeIsNeverReplacedByAFirstDownload() {
        corpus.empty();
        store.automatic = false;
        level.prepare();
        assertThat(corpus.started).isEmpty();
    }

    @Test
    void aNewLevelWaitsForTheKeptFileAndARunningImport() {
        corpus.filter = AT_1650;

        // Without the snapshot it would need another download, which is never started unasked.
        corpus.fileKept = false;
        assertThat(level.ratingRead(1700).waiting()).isTrue();
        corpus.fileKept = true;
        for (PuzzleCorpus.Phase phase : List.of(PuzzleCorpus.Phase.IMPORTING, PuzzleCorpus.Phase.PAUSED)) {
            corpus.phase = phase;
            level.prepare();
        }
        assertThat(corpus.started).isEmpty();

        corpus.phase = PuzzleCorpus.Phase.VERIFIED;
        level.prepare();
        assertThat(corpus.started).containsExactly(AT_1700_AND_BELOW);
        assertThat(corpus.checks).isZero();
    }

    @Test
    void aFeaturesOwnRatingAddsItsRangeToTheLibraryAndOnlyThatFeatureWaits() {
        corpus.filter = AT_1650;
        level.ratingRead(1690);
        level.chooseFeatureRating(PuzzleFeature.TACTIC_PATTERNS, 1350);
        PuzzleLibraryFilter both = AT_1650.withExtra(List.of(new PuzzleLibraryFilter.Range(1100, 1400)));
        assertThat(corpus.started).containsExactly(both);
        assertThat(level.state().waiting()).isFalse();
        // Until the library has it, the feature keeps the range it had.
        assertThat(level.features()).contains(
                new PuzzleLevel.FeatureRating(PuzzleFeature.TACTIC_PATTERNS, 1350, AT_1650.range(), true),
                new PuzzleLevel.FeatureRating(PuzzleFeature.PUZZLES, null, AT_1650.range(), false));

        // Every later library keeps it: a new level, and a range of the owner's own.
        corpus.filter = both;
        level.ratingRead(1700);
        level.choose(false, OWN);
        assertThat(corpus.started).containsExactly(both,
                AT_1700.withExtra(List.of(new PuzzleLibraryFilter.Range(1100, 1450))),
                OWN.withExtra(List.of(new PuzzleLibraryFilter.Range(1100, 1400))));

        // Following the app again stores nothing; the puzzles stay until the owner removes them.
        store.automatic = true;
        store.rating = new PuzzleLevel.Rating(1690, 1690, NOW);
        corpus.filter = both;
        corpus.started.clear();
        assertThat(level.unused()).isEmpty();
        level.chooseFeatureRating(PuzzleFeature.TACTIC_PATTERNS, null);
        assertThat(corpus.started).isEmpty();
        assertThat(level.unused()).containsExactly(new PuzzleLibraryFilter.Range(1100, 1400));
    }

    @Test
    void aFeaturesRangeThatIsStoredAlreadyOnlyRebuildsThePackages() {
        corpus.filter = PuzzleLibraryFilter.WHOLE;
        store.automatic = false;
        level.chooseFeatureRating(PuzzleFeature.VARIATION_PUZZLES, 1350);
        assertThat(corpus.started).isEmpty();
        assertThat(corpus.switched).containsExactly(PuzzleLibraryFilter.WHOLE);
    }

    @Test
    void aRatingWhoseRangeIsStoredOnlySwitchesAndTheEarlierRangeStays() {
        corpus.filter = AT_1500.withExtra(List.of(new PuzzleLibraryFilter.Range(1550, 1750)));
        // The snapshot is not needed for it.
        corpus.fileKept = false;
        level.chooseRating(1700);
        PuzzleLibraryFilter switched = AT_1700.withExtra(List.of(new PuzzleLibraryFilter.Range(1250, 1450)));
        assertThat(corpus.switched).containsExactly(switched);
        assertThat(corpus.started).isEmpty();

        corpus.filter = switched;
        assertThat(level.unused()).containsExactly(new PuzzleLibraryFilter.Range(1250, 1450));
        level.prepare();
        assertThat(corpus.switched).hasSize(1);
        assertThat(corpus.started).isEmpty();
    }

    @Test
    void removingTheUnusedPuzzlesKeepsWhatTheLevelAndTheFeaturesUse() {
        store.rating = new PuzzleLevel.Rating(1700, 1700, NOW);
        store.features.put(PuzzleFeature.PUZZLES, 1350);
        corpus.filter = AT_1700.withExtra(List.of(new PuzzleLibraryFilter.Range(1000, 1450)));
        PuzzleLibraryFilter used = AT_1700.withExtra(List.of(new PuzzleLibraryFilter.Range(1100, 1400)));
        assertThat(level.unused()).containsExactly(
                new PuzzleLibraryFilter.Range(1000, 1100), new PuzzleLibraryFilter.Range(1400, 1450));
        assertThat(level.countUnused()).isEqualTo(
                new PuzzleLevel.UnusedPuzzles(1000, 1000 * PuzzleCorpus.BYTES_PER_PUZZLE));
        assertThat(corpus.previewed).isEqualTo(used);

        assertThat(level.removeUnused()).isEqualTo(PuzzleCorpus.StartResult.STARTED);
        assertThat(corpus.removals).containsExactly(used);
        assertThat(corpus.checks).isZero();

        corpus.fileKept = false;
        level.removeUnused();
        assertThat(corpus.checks).isEqualTo(1);

        corpus.filter = used;
        corpus.previewed = null;
        assertThat(level.countUnused()).isEqualTo(new PuzzleLevel.UnusedPuzzles(0, 0));
        assertThat(corpus.previewed).isNull();
        assertThat(level.removeUnused()).isEqualTo(PuzzleCorpus.StartResult.NO_UPDATE_AVAILABLE);
        assertThat(corpus.removals).hasSize(2);
    }

    @Test
    void aRestoredBackupHasNoUnusedPuzzles() {
        corpus.filter = AT_1500.withExtra(List.of(new PuzzleLibraryFilter.Range(1550, 1750)));
        assertThat(level.unused()).hasSize(1);
        corpus.stored = false;
        assertThat(level.unused()).isEmpty();
    }

    @Test
    void aFirstDownloadThatCannotStartDoesNotAskLichessAtEveryCheck() {
        corpus.empty();
        corpus.result = PuzzleCorpus.StartResult.INSUFFICIENT_DISK;
        level.prepare();
        assertThat(corpus.checks).isEqualTo(1);
        corpus.checkedAt = NOW.minusSeconds(60);
        level.prepare();
        assertThat(corpus.checks).isEqualTo(1);
        // Once there is space it starts with that check.
        corpus.result = PuzzleCorpus.StartResult.STARTED;
        level.prepare();
        assertThat(corpus.started).hasSize(1);
        assertThat(corpus.checks).isEqualTo(1);
        corpus.checkedAt = NOW.minusSeconds(16 * 60);
        level.prepare();
        assertThat(corpus.checks).isEqualTo(2);
    }

    @Test
    void storingTheLibraryAgainContinuesAfterTheAppWasClosedButNotAfterACancel() {
        corpus.filter = AT_1650;
        corpus.phase = PuzzleCorpus.Phase.PAUSED;
        corpus.failureCode = "cancelled";
        level.prepare();
        assertThat(corpus.started).isEmpty();
        corpus.failureCode = "interrupted";
        level.prepare();
        assertThat(corpus.started).hasSize(1).containsOnlyNulls();
    }

    @Test
    void aFeaturesRatingMustBeOneOfTheChoicesAndIsPartOfTheFirstDownload() {
        for (int rating : new int[] {399, 3201}) {
            assertThatThrownBy(() -> level.chooseFeatureRating(PuzzleFeature.PUZZLES, rating))
                    .isInstanceOf(IllegalArgumentException.class);
        }
        corpus.empty();
        corpus.starterLeft = true;
        level.prepare();
        level.chooseFeatureRating(PuzzleFeature.PUZZLES, 1800);
        assertThat(corpus.started).isEmpty();
        level.prepare();
        assertThat(corpus.started)
                .containsExactly(AT_1500.withExtra(List.of(new PuzzleLibraryFilter.Range(1550, 1850))));
    }

    @Test
    void aGameAgainstStockfishStartsAtTheLevel() {
        assertThat(level.level()).isEqualTo(1500);
        level.ratingRead(1690);
        assertThat(level.level()).isEqualTo(1650);
    }

    private static final class FakeStore implements PuzzleLevelStore {
        private final Map<PuzzleFeature, Integer> features = new EnumMap<>(PuzzleFeature.class);
        private boolean automatic = true;
        private PuzzleLevel.@Nullable Rating rating;
        private @Nullable Integer chosen;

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

        @Override
        public OptionalInt chosen() {
            return chosen == null ? OptionalInt.empty() : OptionalInt.of(chosen);
        }

        @Override
        public void saveChosen(@Nullable Integer rating) {
            this.chosen = rating;
        }

        @Override
        public List<Feature> features() {
            return Arrays.stream(PuzzleFeature.values())
                    .map(feature -> new Feature(feature, features.get(feature), null)).toList();
        }

        @Override
        public void saveFeature(PuzzleFeature feature, @Nullable Integer rating) {
            features.put(feature, rating);
        }
    }

    private static final class FakeCorpus implements PuzzleCorpus {
        private final List<PuzzleLibraryFilter> started = new ArrayList<>();
        private @Nullable PuzzleLibraryFilter filter;
        private boolean fileKept = true;
        private boolean stored = true;
        private boolean online = true;
        private boolean starterLeft;
        private String version = "v1";
        private int checks;
        private @Nullable Instant checkedAt;
        private final List<PuzzleLibraryFilter> switched = new ArrayList<>();
        private final List<PuzzleLibraryFilter> removals = new ArrayList<>();
        private @Nullable PuzzleLibraryFilter previewed;
        private @Nullable Phase phase = Phase.VERIFIED;
        private @Nullable String failureCode;
        private StartResult result = StartResult.STARTED;

        /** A new copy of the app: nothing stored, chosen or downloaded. */
        private void empty() {
            stored = false;
            filter = null;
            phase = null;
        }

        @Override
        public Status status() {
            ImportProgress latest = phase == null ? null : new ImportProgress(1, phase, failureCode, LocalDate.of(2026, 12, 1),
                    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, false, NOW, NOW, null);
            return new Status(new Storage(0, 0, 0, 0, 0),
                    stored ? new StoredSnapshot(1, LocalDate.of(2026, 12, 1), "url", "checksum", version, 1, NOW) : null,
                    checkedAt == null ? null : new UpdateCheck(checkedAt, LocalDate.of(2026, 12, 1), 1, true), latest, List.of(), null, filter, fileKept);
        }

        @Override
        public StartResult startImport(@Nullable PuzzleLibraryFilter filter) {
            if (result == StartResult.STARTED) {
                started.add(filter);
            }
            return result;
        }

        @Override
        public void switchTo(PuzzleLibraryFilter filter) {
            switched.add(filter);
        }

        @Override
        public StartResult startRemoval(PuzzleLibraryFilter filter) {
            removals.add(filter);
            return StartResult.STARTED;
        }

        @Override
        public boolean installStarter() {
            if (!starterLeft) {
                return false;
            }
            starterLeft = false;
            stored = true;
            fileKept = false;
            version = STARTER_VERSION;
            filter = AT_1500;
            return true;
        }

        @Override
        public UpdateCheckResult checkForUpdate() {
            checks++;
            return new UpdateCheckResult(online ? UpdateCheckOutcome.CHECKED : UpdateCheckOutcome.UNAVAILABLE, null);
        }

        @Override
        public Preview preview(PuzzleLibraryFilter filter) {
            previewed = filter;
            return new Preview(null, null, 1000, 0, 0);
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
