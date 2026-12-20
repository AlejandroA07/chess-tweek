package com.chesstweek.games.infrastructure;

import com.chesstweek.games.application.AutomaticAnalysisQueue;
import java.util.List;
import java.util.Objects;
import java.util.regex.Pattern;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import com.chesstweek.games.api.GameRef;

@Repository
public class JdbcAutomaticAnalysisQueue implements AutomaticAnalysisQueue {

    private static final Pattern ACCOUNT_ID = Pattern.compile("[A-Za-z0-9_-]{1,32}");
    private static final int MAX_LIMIT = 1_000;
    /** A stored analysis of the owner's moves in a catalog row's game, for its own account. */
    private static final String OWNER_ANALYSIS_OF_GAME = """
            SELECT 1 FROM game_review_analysis_version v
            WHERE v.account_id = g.account_id
              AND v.source = g.source
              AND v.game_id = g.game_id
              AND v.side = 'owner'""";

    private final NamedParameterJdbcTemplate namedJdbc;

    public JdbcAutomaticAnalysisQueue(JdbcTemplate jdbc) {
        this.namedJdbc = new NamedParameterJdbcTemplate(jdbc);
    }

    @Override
    public List<GameRef> waiting(String accountId, GameRef.Source source, int limit) {
        if (limit < 1 || limit > MAX_LIMIT) {
            throw new IllegalArgumentException("Limit out of range");
        }
        return namedJdbc.query("""
                SELECT g.source, g.game_id
                FROM game_review_game g
                WHERE g.account_id = :accountId
                  AND g.source = :source
                  AND g.analysis_eligible = 1
                  AND NOT EXISTS (""" + OWNER_ANALYSIS_OF_GAME + """
                )
                ORDER BY g.played_at_ms DESC, g.game_id
                LIMIT :limit
                """, parameters(accountId, source).addValue("limit", limit),
                (row, number) -> GameRef.parse(row.getString("source"), row.getString("game_id"))
                        .orElse(null))
                .stream()
                .filter(Objects::nonNull)
                .toList();
    }

    @Override
    public Progress progress(String accountId, GameRef.Source source) {
        return namedJdbc.queryForObject("""
                SELECT COUNT(*) AS eligible,
                       COALESCE(SUM(CASE WHEN EXISTS (""" + OWNER_ANALYSIS_OF_GAME + """
                ) THEN 1 ELSE 0 END), 0) AS analyzed
                FROM game_review_game g
                WHERE g.account_id = :accountId
                  AND g.source = :source
                  AND g.analysis_eligible = 1
                """, parameters(accountId, source),
                (row, number) -> new Progress(row.getInt("eligible"), row.getInt("analyzed")));
    }

    private static MapSqlParameterSource parameters(String accountId, GameRef.Source source) {
        if (accountId == null || !ACCOUNT_ID.matcher(accountId).matches()) {
            throw new IllegalArgumentException("Invalid account id");
        }
        return new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("source", Objects.requireNonNull(source).value());
    }
}
