package com.chesstweek.puzzles.application;

import java.util.Optional;

import com.chesstweek.puzzles.api.PuzzleLevel.Rating;

/** The automatic level's setting and the Lichess puzzle rating it follows (migration V56). */
public interface PuzzleLevelStore {

    boolean automatic();

    void setAutomatic(boolean automatic);

    Optional<Rating> rating();

    void saveRating(Rating rating);
}
