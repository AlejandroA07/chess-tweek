package com.chesstweek.openings.infrastructure;

import com.chesstweek.openings.application.WikibooksPageStore;

import java.time.Instant;
import java.util.Optional;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
public class JdbcWikibooksPageStore implements WikibooksPageStore {

    private final JdbcTemplate jdbc;

    public JdbcWikibooksPageStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<Entry> find(String lineKey) {
        return jdbc.query(
                        "SELECT title, plies, page_text, fetched_at_ms FROM training_wikibooks_page WHERE line_key = ?",
                        (row, index) -> new Entry(
                                row.getString("title"), row.getInt("plies"), row.getString("page_text"),
                                Instant.ofEpochMilli(row.getLong("fetched_at_ms"))),
                        lineKey)
                .stream()
                .findFirst();
    }

    @Override
    @Transactional
    public void put(String lineKey, Entry entry, int maxEntries) {
        if (maxEntries < 1) {
            throw new IllegalArgumentException("At least one entry must be kept");
        }
        jdbc.update("""
                INSERT INTO training_wikibooks_page (line_key, title, plies, page_text, fetched_at_ms)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT (line_key) DO UPDATE SET
                    title = excluded.title, plies = excluded.plies,
                    page_text = excluded.page_text, fetched_at_ms = excluded.fetched_at_ms
                """,
                lineKey, entry.title(), entry.plies(), entry.text(), entry.fetchedAt().toEpochMilli());
        jdbc.update("""
                DELETE FROM training_wikibooks_page WHERE line_key IN (
                    SELECT line_key FROM training_wikibooks_page
                    ORDER BY fetched_at_ms DESC, line_key DESC LIMIT -1 OFFSET ?)
                """, maxEntries);
    }
}
