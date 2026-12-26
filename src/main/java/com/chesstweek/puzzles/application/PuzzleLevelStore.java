package com.chesstweek.puzzles.application;

import java.util.OptionalInt;
import java.util.List;
import java.util.Objects;
import java.util.Optional;

import org.jspecify.annotations.Nullable;

import com.chesstweek.puzzles.api.PuzzleFeature;
import com.chesstweek.puzzles.api.PuzzleLevel;
import com.chesstweek.puzzles.api.PuzzleLevel.Rating;
import com.chesstweek.puzzles.api.PuzzleLibraryFilter;

/** The automatic level's setting and the ratings it follows (migrations V56, V60 and V61). */
public interface PuzzleLevelStore {

    boolean automatic();

    void setAutomatic(boolean automatic);

    /** The Lichess puzzle rating. */
    Optional<Rating> rating();

    void saveRating(Rating rating);

    /** The rating the owner set. */
    OptionalInt chosen();

    /** Null forgets it. */
    void saveChosen(@Nullable Integer rating);

    /** Every feature, in the order of {@link PuzzleFeature}. */
    List<Feature> features();

    /** Null forgets the feature's own rating. */
    void saveFeature(PuzzleFeature feature, @Nullable Integer rating);

    /** {@code range} is the one the feature's packages were built with; null is the library's. */
    record Feature(PuzzleFeature feature, @Nullable Integer rating, PuzzleLibraryFilter.@Nullable Range range) {

        /** The range the feature's packages should have; null is the library's. */
        public PuzzleLibraryFilter.@Nullable Range wanted() {
            return rating == null ? null : PuzzleLevel.range(feature, rating);
        }

        boolean waiting() {
            return !Objects.equals(range, wanted());
        }
    }
}
