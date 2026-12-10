package com.chesstweek.gamereview.internal.persistence;

import java.util.List;

import com.chesstweek.gamereview.GameRef;

/** The account's games still waiting for an analysis of the owner's moves. */
public interface AutomaticAnalysisQueue {

    /**
     * Up to {@code limit} of the account's analysis-eligible games from {@code source} without a
     * stored analysis of the owner's moves, most recently played first.
     */
    List<GameRef> waiting(String accountId, GameRef.Source source, int limit);

    /** How many of the account's eligible games from {@code source} have the owner's moves analyzed. */
    Progress progress(String accountId, GameRef.Source source);

    record Progress(int eligible, int analyzed) {}
}
