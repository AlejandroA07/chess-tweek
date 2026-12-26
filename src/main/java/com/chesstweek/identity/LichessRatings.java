package com.chesstweek.identity;

/** {@code puzzle} is null until the player has solved a Puzzle on Lichess: before that it is only a default. */
record LichessRatings(
        Integer bullet,
        Integer blitz,
        Integer rapid,
        Integer classical,
        Integer correspondence,
        Integer puzzle) {}
