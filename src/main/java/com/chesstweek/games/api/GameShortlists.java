package com.chesstweek.games.api;

import java.util.List;

/**
 * Short lists of the owner's stored games: the favorites they star, and the games they analyzed
 * most recently. Imported games are in neither (docs/specs/imported-page.md, decision 3). Every
 * read and write is scoped to an authorized account ID.
 */
public interface GameShortlists {

    /** The most favorite games one account keeps. */
    int MAX_FAVORITES = 200;
    /** How many recently analyzed games are listed. */
    int RECENTLY_ANALYZED = 10;

    /** Stars the account's stored game; starring a favorite again changes nothing. */
    StarOutcome star(String accountId, GameRef game);

    /** Removes the star; false when the game was not a favorite. */
    boolean unstar(String accountId, GameRef game);

    /** The account's favorite games, the most recently starred first. */
    List<CatalogGame> favorites(String accountId);

    /**
     * The account's {@value #RECENTLY_ANALYZED} games whose own moves were analyzed most recently,
     * the latest analysis first.
     */
    List<CatalogGame> recentlyAnalyzed(String accountId);

    enum StarOutcome {
        STARRED,
        /** Not a stored game of this account. */
        NOT_FOUND,
        /** The account already keeps {@value #MAX_FAVORITES} favorites. */
        FULL
    }
}
