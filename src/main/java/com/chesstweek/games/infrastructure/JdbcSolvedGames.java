package com.chesstweek.games.infrastructure;

import java.time.Clock;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import com.chesstweek.games.api.GameRef;
import com.chesstweek.games.api.SolvedGames;

@Repository
public class JdbcSolvedGames implements SolvedGames {

    private final JdbcTemplate jdbc;
    private final Clock clock;

    @Autowired
    JdbcSolvedGames(JdbcTemplate jdbc) {
        this(jdbc, Clock.systemUTC());
    }

    JdbcSolvedGames(JdbcTemplate jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Override
    public void markSolved(String accountId, GameRef game) {
        jdbc.update("""
                INSERT INTO game_review_solved_game (account_id, source, game_id, solved_at_ms)
                SELECT account_id, source, game_id, ? FROM game_review_game
                WHERE account_id = ? AND source = ? AND game_id = ?
                ON CONFLICT (account_id, source, game_id) DO NOTHING
                """, clock.millis(), accountId, game.source().value(), game.id());
    }

    @Override
    public boolean isSolved(String accountId, GameRef game) {
        return jdbc.queryForObject("""
                SELECT COUNT(*) FROM game_review_solved_game
                WHERE account_id = ? AND source = ? AND game_id = ?
                """, Integer.class, accountId, game.source().value(), game.id()) == 1;
    }
}
