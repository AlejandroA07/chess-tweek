package com.chesstweek.training.internal.persistence;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/** The Thinking Guide's kept lines, by account and card key; moves are UCI separated by spaces. */
public interface ThinkingGuideLineStore {

    /** Stores a line, or returns the id of the same line already kept from the same card. */
    long put(String accountId, String card, String side, String moves, int cardStartPly, Instant keptAt);

    Optional<StoredLine> find(String accountId, long id);

    /** The account's lines kept from one card, newest first. */
    List<StoredLine> all(String accountId, String card);

    int count(String accountId, String card);

    /** How many lines the account keeps from each card that has any. */
    Map<String, Integer> counts(String accountId);

    boolean delete(String accountId, long id);

    record StoredLine(long id, String card, String side, String moves, int cardStartPly, Instant keptAt) {}
}
