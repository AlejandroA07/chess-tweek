package com.chesstweek.puzzles.api;

import java.util.List;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PuzzleLibraryFilterTest {

    private static final PuzzleLibraryFilter RANGE = new PuzzleLibraryFilter(1400, 1800, 90, 80, 200);

    @Test
    void acceptsTheLowerRatingAndTheQualityLimitsButNotTheUpperRating() {
        assertThat(RANGE.accepts(1400, 90, 80, 200)).isTrue();
        assertThat(RANGE.accepts(1799, 0, 100, 5_000)).isTrue();
        assertThat(RANGE.accepts(1399, 90, 80, 200)).isFalse();
        assertThat(RANGE.accepts(1800, 90, 80, 200)).isFalse();
        assertThat(RANGE.accepts(1500, 91, 80, 200)).isFalse();
        assertThat(RANGE.accepts(1500, 90, 79, 200)).isFalse();
        assertThat(RANGE.accepts(1500, 90, 80, 199)).isFalse();
        assertThat(PuzzleLibraryFilter.WHOLE.accepts(4000, 500, -100, 0)).isTrue();
    }

    @Test
    void coversOnlyFiltersItHoldsCompletely() {
        assertThat(PuzzleLibraryFilter.WHOLE.covers(RANGE)).isTrue();
        assertThat(RANGE.covers(PuzzleLibraryFilter.WHOLE)).isFalse();
        assertThat(RANGE.covers(new PuzzleLibraryFilter(1500, 1800, 80, 90, 1000))).isTrue();
        assertThat(RANGE.covers(new PuzzleLibraryFilter(1500, 1900, 90, 80, 200))).isFalse();
        assertThat(RANGE.covers(new PuzzleLibraryFilter(1400, 1800, 100, 80, 200))).isFalse();
    }

    @Test
    void splitsTheRangeIntoBandsFromItsLowerEnd() {
        assertThat(RANGE.bands()).isEqualTo(List.of(band(1400, 1600), band(1600, 1800)));
        assertThat(new PuzzleLibraryFilter(1300, 1600, 90, 80, 200).bands())
                .isEqualTo(List.of(band(1300, 1500), band(1500, 1600)));
        // A range can start and end at any multiple of 50.
        assertThat(new PuzzleLibraryFilter(1450, 1650, 90, 80, 200).bands()).isEqualTo(List.of(band(1450, 1650)));
        // A whole library is split over every rating; no range is fixed (owner decision 9).
        assertThat(PuzzleLibraryFilter.WHOLE.bands()).hasSize(20)
                .startsWith(band(100, 300)).contains(band(1500, 1700)).endsWith(band(3900, 4000));
    }

    @Test
    void refusesHalfARangeAndValuesOutOfBounds() {
        assertThatThrownBy(() -> new PuzzleLibraryFilter(1400, null, 90, 80, 200))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new PuzzleLibraryFilter(1400, 1400, 90, 80, 200))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new PuzzleLibraryFilter(1400, 1825, 90, 80, 200))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new PuzzleLibraryFilter(0, 1800, 90, 80, 200))
                .isInstanceOf(IllegalArgumentException.class);
    }

    private static PatternFamilies.Band band(int low, int high) {
        return new PatternFamilies.Band(low, high);
    }
}
