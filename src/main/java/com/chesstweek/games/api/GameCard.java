package com.chesstweek.games.api;

import org.jspecify.annotations.Nullable;

/**
 * One game as the game lists show it: the catalog, Game Review, and Guided Game's start page send
 * this card, so the interface reads every game with one parser.
 */
public record GameCard(
        String id,
        String source,
        String playedAt,
        String result,
        String ownerColor,
        @Nullable Integer ownerRating,
        @Nullable Integer ownerRatingChange,
        Opponent opponent,
        String speed,
        boolean rated,
        String variant,
        TimeControl timeControl,
        @Nullable Opening opening,
        int moves,
        Analysis analysis) {

    public static GameCard of(
            CatalogGame game, GameAnalysisSummaries.Summary summary) {
        return new GameCard(
                game.ref().id(),
                game.ref().source().value(),
                game.playedAt().toString(),
                game.ownerResult().value(),
                game.ownerColor().value(),
                game.ownerRating(),
                game.ownerRatingChange(),
                opponent(game.opponent()),
                game.speed().value(),
                game.rated(),
                game.variant().value(),
                timeControl(game.timeControl()),
                opening(game.opening()),
                moveCount(game.movesSan()),
                analysis(game, summary));
    }

    /** Full moves played: a game of 2n - 1 or 2n half-moves has n moves. */
    public static int moveCount(String movesSan) {
        String trimmed = movesSan.strip();
        int plies = trimmed.isEmpty() ? 0 : trimmed.split("\\s+").length;
        return (plies + 1) / 2;
    }

    private static Analysis analysis(
            CatalogGame game, GameAnalysisSummaries.Summary summary) {
        if (!game.analysisEligible()) {
            return new Analysis(false, "unsupported_variant", null, null, false);
        }
        if (summary == null) {
            return new Analysis(true, "not_analyzed", null, null, false);
        }
        return new Analysis(
                true, "analyzed", version(summary.myMoves()), version(summary.opponentMoves()),
                summary.puzzlesSolved());
    }

    private static Version version(GameAnalysisSummaries.Version version) {
        return version == null ? null : new Version(
                version.id(),
                version.completedAt().toString(),
                version.currentProfile(),
                version.moves(),
                version.inaccuracies(),
                version.mistakes(),
                version.blunders());
    }

    private static Opponent opponent(CatalogGame.Opponent opponent) {
        String type = switch (opponent.kind()) {
            case AI -> "lichess_ai";
            case ANONYMOUS -> "anonymous";
            case USER -> "BOT".equals(opponent.title()) ? "bot" : "human";
        };
        return new Opponent(
                type,
                opponent.name(),
                opponent.rating(),
                opponent.title(),
                opponent.aiLevel());
    }

    private static TimeControl timeControl(CatalogGame.TimeControl timeControl) {
        if (timeControl == null) {
            return new TimeControl(null, null, null, "No clock");
        }
        String label = timeControl.daysPerTurn() == null
                ? clockLabel(timeControl.initialSeconds(), timeControl.incrementSeconds())
                : timeControl.daysPerTurn() + " day"
                        + (timeControl.daysPerTurn() == 1 ? "" : "s") + "/turn";
        return new TimeControl(
                timeControl.initialSeconds(),
                timeControl.incrementSeconds(),
                timeControl.daysPerTurn(),
                label);
    }

    private static String clockLabel(Integer initialSeconds, Integer incrementSeconds) {
        if (initialSeconds == null || incrementSeconds == null) {
            return "No clock";
        }
        String initial = initialSeconds % 60 == 0
                ? Integer.toString(initialSeconds / 60)
                : (initialSeconds / 60) + ":" + String.format("%02d", initialSeconds % 60);
        return initial + "+" + incrementSeconds;
    }

    private static Opening opening(CatalogGame.Opening opening) {
        return opening == null ? null : new Opening(opening.eco(), opening.name());
    }

    public record Opponent(
            String type,
            String name,
            @Nullable Integer rating,
            @Nullable String title,
            @Nullable Integer aiLevel) {}

    public record TimeControl(
            @Nullable Integer initialSeconds,
            @Nullable Integer incrementSeconds,
            @Nullable Integer daysPerTurn,
            String label) {}

    public record Opening(String eco, @Nullable String name) {}

    /** {@code puzzlesSolved} is the tag of a game whose puzzles were all solved in one Test mode run. */
    public record Analysis(
            boolean eligible,
            String status,
            @Nullable Version myMoves,
            @Nullable Version opponentMoves,
            boolean puzzlesSolved) {}

    public record Version(
            long id,
            String completedAt,
            boolean currentProfile,
            int moves,
            int inaccuracies,
            int mistakes,
            int blunders) {}
}
