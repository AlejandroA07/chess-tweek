package com.chesstweek.openings.application;

import java.util.List;
import java.util.Map;

/** The two upstream sources of Part 4b; one request each, with no caching or pacing. */
public interface SourceClients {

    /** The User-Agent every request sends (owner decision, 2026-11-30). */
    String USER_AGENT = "chess-tweek (personal local app)";

    /** The most characters of a page's text that are kept; a longer page is cut. */
    int MAX_PAGE_TEXT = 20_000;

    /** A public study's PGN export, main lines and comments only. */
    String studyPgn(String studyId);

    /**
     * Which of the given Wikibooks page titles exist, mapped to their latest revision id. Titles
     * that do not exist are absent.
     */
    Map<String, Long> existingPages(List<String> titles);

    /** The plain text of one Wikibooks page. */
    String pageText(String title);
}
