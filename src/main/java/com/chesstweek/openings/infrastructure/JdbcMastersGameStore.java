package com.chesstweek.openings.infrastructure;

import java.time.Instant;
import java.util.Optional;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import com.chesstweek.openings.api.OpeningExplorer;
import com.chesstweek.openings.application.MastersGameStore;

@Repository
public class JdbcMastersGameStore implements MastersGameStore {

    private final JdbcTemplate jdbc;

    public JdbcMastersGameStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<String> find(String gameId) {
        checkId(gameId);
        return jdbc.query(
                        "SELECT game_json FROM training_masters_game WHERE game_id = ?",
                        (row, index) -> row.getString("game_json"),
                        gameId)
                .stream()
                .findFirst();
    }

    @Override
    @Transactional
    public void put(String gameId, String gameJson, Instant fetchedAt, int maxGames) {
        checkId(gameId);
        if (maxGames < 1) {
            throw new IllegalArgumentException("At least one game must be kept");
        }
        jdbc.update("""
                INSERT INTO training_masters_game (game_id, game_json, fetched_at_ms)
                VALUES (?, ?, ?)
                ON CONFLICT (game_id) DO UPDATE SET
                    game_json = excluded.game_json,
                    fetched_at_ms = excluded.fetched_at_ms
                """,
                gameId, gameJson, fetchedAt.toEpochMilli());
        jdbc.update("""
                DELETE FROM training_masters_game
                WHERE game_id IN (
                    SELECT game_id FROM training_masters_game
                    ORDER BY fetched_at_ms DESC, game_id DESC
                    LIMIT -1 OFFSET ?)
                """,
                maxGames);
    }

    private static void checkId(String gameId) {
        if (!OpeningExplorer.validGameId(gameId)) {
            throw new IllegalArgumentException("Invalid Masters game id");
        }
    }
}
