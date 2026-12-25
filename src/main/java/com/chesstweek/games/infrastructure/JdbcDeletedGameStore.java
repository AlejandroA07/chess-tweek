package com.chesstweek.games.infrastructure;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import com.chesstweek.games.api.CatalogGame;
import com.chesstweek.games.api.GameDeletion.DeletedGame;
import com.chesstweek.games.api.GameDeletion.DeletedPage;
import com.chesstweek.games.api.GameRef;
import com.chesstweek.games.application.DeletedGameStore;

@Repository
public class JdbcDeletedGameStore implements DeletedGameStore {

    private static final String COLUMNS = """
            account_id, source, game_id, played_at_ms, last_move_at_ms, status,
            owner_result, owner_color, owner_rating, owner_rating_change,
            opponent_kind, opponent_user_id,
            opponent_name, opponent_rating, opponent_title, opponent_ai_level, speed,
            rated, variant, clock_initial_seconds, clock_increment_seconds, days_per_turn,
            opening_eco, opening_name, opening_ply, middlegame_ply, endgame_ply,
            moves_san, pgn, clocks_json, analysis_eligible, retrieved_at_ms""";
    private static final String ONE_GAME = " WHERE account_id = ? AND source = ? AND game_id = ?";

    private final JdbcTemplate jdbc;

    JdbcDeletedGameStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    @Transactional
    public boolean delete(String accountId, GameRef game, Instant deletedAt, Runnable related) {
        Object[] key = key(accountId, game);
        // An imported game goes for good; only games a retrieval could bring back are remembered.
        int kept = game.source() == GameRef.Source.IMPORT ? stored(key) : jdbc.update(
                "INSERT INTO game_review_deleted_game (" + COLUMNS + ", deleted_at_ms) SELECT "
                        + COLUMNS + ", ? FROM game_review_game" + ONE_GAME,
                deletedAt.toEpochMilli(), key[0], key[1], key[2]);
        if (kept == 0) {
            return false;
        }
        related.run();
        // A game with analyses cannot be deleted; its moves, index and star go with the rows here.
        jdbc.update("DELETE FROM game_review_analysis_version" + ONE_GAME, key);
        jdbc.update("DELETE FROM game_review_game" + ONE_GAME, key);
        return true;
    }

    private int stored(Object[] key) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM game_review_game" + ONE_GAME, Integer.class, key);
    }

    @Override
    public DeletedPage page(String accountId, int offset, int limit) {
        int total = jdbc.queryForObject(
                "SELECT COUNT(*) FROM game_review_deleted_game WHERE account_id = ?", Integer.class, accountId);
        return new DeletedPage(total, jdbc.query("""
                SELECT source, game_id, played_at_ms, owner_result, owner_color, opponent_name, deleted_at_ms
                FROM game_review_deleted_game
                WHERE account_id = ?
                ORDER BY deleted_at_ms DESC, source, game_id
                LIMIT ? OFFSET ?
                """, JdbcDeletedGameStore::game, accountId, limit, offset));
    }

    @Override
    public boolean contains(String accountId, GameRef game) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM game_review_deleted_game" + ONE_GAME,
                Integer.class, key(accountId, game)) == 1;
    }

    @Override
    @Transactional
    public boolean restore(String accountId, GameRef game) {
        Object[] key = key(accountId, game);
        int restored = jdbc.update("INSERT INTO game_review_game (" + COLUMNS + ") SELECT " + COLUMNS
                + " FROM game_review_deleted_game" + ONE_GAME, key);
        jdbc.update("DELETE FROM game_review_deleted_game" + ONE_GAME, key);
        return restored == 1;
    }

    private static Object[] key(String accountId, GameRef game) {
        return new Object[] {accountId, game.source().value(), game.id()};
    }

    private static DeletedGame game(ResultSet row, int number) throws SQLException {
        return new DeletedGame(
                new GameRef(GameRef.Source.fromValue(row.getString("source")).orElseThrow(), row.getString("game_id")),
                Instant.ofEpochMilli(row.getLong("played_at_ms")),
                CatalogGame.Result.fromValue(row.getString("owner_result")),
                CatalogGame.Color.fromValue(row.getString("owner_color")),
                row.getString("opponent_name"),
                Instant.ofEpochMilli(row.getLong("deleted_at_ms")));
    }
}
