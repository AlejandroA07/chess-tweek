package com.chesstweek.puzzles.application;

import java.util.OptionalInt;
import java.util.Optional;

import org.jspecify.annotations.Nullable;

import com.chesstweek.puzzles.api.PuzzleLevel.Rating;

/** The automatic level's setting and the ratings it follows (migrations V56 and V60). */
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
}
