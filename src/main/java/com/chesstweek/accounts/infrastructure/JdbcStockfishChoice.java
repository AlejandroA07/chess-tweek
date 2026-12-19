package com.chesstweek.accounts.infrastructure;

import java.nio.file.Path;
import java.time.Clock;
import java.util.Optional;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import com.chesstweek.accounts.api.StockfishChoice;

/**
 * Keeps the chosen Stockfish file in its one-row table. Every engine operation asks for it, so the
 * value read once is kept in memory; this process is the only writer.
 */
@Repository
public class JdbcStockfishChoice implements StockfishChoice {

    private final JdbcTemplate jdbc;
    private final Clock clock;
    private final Object lock = new Object();
    private volatile Optional<Path> cached;

    @Autowired
    public JdbcStockfishChoice(JdbcTemplate jdbc) {
        this(jdbc, Clock.systemUTC());
    }

    JdbcStockfishChoice(JdbcTemplate jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Override
    public Optional<Path> chosen() {
        Optional<Path> known = cached;
        if (known != null) {
            return known;
        }
        synchronized (lock) {
            if (cached == null) {
                cached = jdbc.queryForList(
                                "SELECT path FROM accounts_stockfish_choice WHERE singleton = 1",
                                String.class)
                        .stream()
                        .findFirst()
                        .map(Path::of);
            }
            return cached;
        }
    }

    @Override
    public void choose(Path file) {
        if (!StockfishChoice.isValidPath(file)) {
            throw new IllegalArgumentException("Invalid Stockfish path");
        }
        synchronized (lock) {
            jdbc.update("""
                    INSERT INTO accounts_stockfish_choice (singleton, path, chosen_at_ms)
                    VALUES (1, ?, ?)
                    ON CONFLICT (singleton) DO UPDATE SET
                        path = excluded.path,
                        chosen_at_ms = excluded.chosen_at_ms
                    """, file.toString(), clock.millis());
            cached = Optional.of(file);
        }
    }

    @Override
    public void clear() {
        synchronized (lock) {
            jdbc.update("DELETE FROM accounts_stockfish_choice");
            cached = Optional.empty();
        }
    }
}
