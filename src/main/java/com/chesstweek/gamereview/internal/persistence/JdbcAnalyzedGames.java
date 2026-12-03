package com.chesstweek.gamereview.internal.persistence;

import java.util.List;
import java.util.Objects;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import com.chesstweek.gamereview.AnalyzedGames;
import com.chesstweek.gamereview.GameRef;

@Repository
public class JdbcAnalyzedGames implements AnalyzedGames {

    private final JdbcTemplate jdbc;

    public JdbcAnalyzedGames(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public List<AnalyzedGame> withMyMoves() {
        return jdbc.query("""
                SELECT account_id, source, game_id, MIN(id) AS first_version
                FROM game_review_analysis_version
                WHERE side = 'owner'
                GROUP BY account_id, source, game_id
                ORDER BY first_version
                """, (row, number) -> {
                    String accountId = row.getString("account_id");
                    return GameRef.parse(row.getString("source"), row.getString("game_id"))
                            .map(game -> new AnalyzedGame(accountId, game))
                            .orElse(null);
                })
                .stream()
                .filter(Objects::nonNull)
                .toList();
    }
}
