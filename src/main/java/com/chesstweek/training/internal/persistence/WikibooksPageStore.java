package com.chesstweek.training.internal.persistence;

import java.time.Instant;
import java.util.Optional;

/** The nearest Wikibooks page found for a line, or none ({@code title} null), keyed by the line. */
public interface WikibooksPageStore {

    Optional<Entry> find(String lineKey);

    /** Stores or replaces an entry, then keeps at most {@code maxEntries}, dropping the oldest. */
    void put(String lineKey, Entry entry, int maxEntries);

    record Entry(String title, int plies, String text, Instant fetchedAt) {}
}
