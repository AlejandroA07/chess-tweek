package com.chesstweek.openings.api;

import java.net.URI;
import java.net.URISyntaxException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/**
 * The Wikibooks "Chess Opening Theory" page for a line of moves from the standard start, or the
 * nearest one before it (Stage 10 Part 4b). It is fetched only when the owner asks, saved in the
 * local database, and always shown with its link: Wikibooks text is CC BY-SA 4.0.
 */
public interface OpeningTheoryPages {

    /** The longest line looked up; Wikibooks pages rarely go deeper. */
    int MAX_PLIES = 40;
    String LICENSE = "CC BY-SA 4.0";

    /** {@code sanMoves} are the line's moves from the standard start, in SAN. */
    Answer nearestPage(List<String> sanMoves);

    /** The page title for the first {@code plies} moves, such as "Chess Opening Theory/1. d4/1...d5". */
    static String title(List<String> sanMoves, int plies) {
        var title = new StringBuilder("Chess Opening Theory");
        for (int ply = 0; ply < plies; ply++) {
            int number = ply / 2 + 1;
            title.append('/').append(number).append(ply % 2 == 0 ? ". " : "...").append(sanMoves.get(ply));
        }
        return title.toString();
    }

    /** The page's address on en.wikibooks.org. */
    static String url(String title) {
        try {
            return new URI("https", "en.wikibooks.org", "/wiki/" + title.replace(' ', '_'), null).toASCIIString();
        } catch (URISyntaxException exception) {
            throw new IllegalArgumentException("Invalid page title", exception);
        }
    }

    /** Every prefix title of the line, longest first, up to {@link #MAX_PLIES} moves. */
    static List<String> prefixTitles(List<String> sanMoves) {
        var titles = new ArrayList<String>();
        for (int plies = Math.min(sanMoves.size(), MAX_PLIES); plies >= 1; plies--) {
            titles.add(title(sanMoves, plies));
        }
        return titles;
    }

    /** {@code plies} is how many moves of the line the page covers. */
    record Page(String title, String url, int plies, String text, Instant fetchedAt, boolean stale) {

        public Page {
            Objects.requireNonNull(title);
            Objects.requireNonNull(text);
            Objects.requireNonNull(fetchedAt);
        }
    }

    record Answer(Status status, Page page, Long retryAfterSeconds) {

        public enum Status {
            FOUND,
            /** Wikibooks has no page for any part of the line. */
            NONE,
            RATE_LIMITED,
            INVALID_RESPONSE,
            UNAVAILABLE
        }

        public Answer {
            Objects.requireNonNull(status);
            if ((status == Status.FOUND) != (page != null)) {
                throw new IllegalArgumentException("Only a found answer has a page");
            }
        }

        public static Answer failed(Status status, Long retryAfterSeconds) {
            return new Answer(status, null, retryAfterSeconds);
        }
    }
}
