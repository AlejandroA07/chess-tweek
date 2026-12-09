package com.chesstweek.training;

import java.nio.file.Path;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.JdbcTemplate;
import org.sqlite.SQLiteConfig;
import org.sqlite.SQLiteDataSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * V35 makes every existing game a game against Stockfish, and returns a game left waiting for Keep
 * or Retry to the owner's move, with the waiting move recorded as tried.
 */
class GuidedGameCommonRepliesMigrationTest {

    @Test
    void existingGamesPlayStockfishAndAMoveUnderReviewBecomesTried(@TempDir Path directory) {
        var dataSource = dataSource(directory);
        migrate(dataSource, "34");
        var jdbc = new JdbcTemplate(dataSource);
        jdbc.update("""
                INSERT INTO training_guided_game (id, account_id, owner_side, rating, saved, phase, started_at_ms)
                VALUES (1, 'owner-id', 'white', 1500, 0, 'review', 0), (2, 'owner-id', 'white', 1500, 0, 'owner_to_move', 0)
                """);
        jdbc.update("""
                INSERT INTO training_guided_game_attempt (
                    game_id, ply, attempt_no, move_uci, help_level, state, label, mate_event, loss_tenths,
                    white_expected_before, white_expected_after, best_line, answer_line, committed_at_ms)
                VALUES (1, 0, 0, 'f2f3', 'cues', 'pending', 'inaccuracy', 'none', 90, 1000, 910, 'e2e4', 'e7e5', 0)
                """);

        migrate(dataSource, null);

        assertThat(jdbc.queryForList("SELECT phase FROM training_guided_game ORDER BY id", String.class))
                .containsExactly("owner_to_move", "owner_to_move");
        assertThat(jdbc.queryForList("SELECT opponent FROM training_guided_game ORDER BY id", String.class))
                .containsExactly("stockfish", "stockfish");
        assertThat(jdbc.queryForObject("SELECT state FROM training_guided_game_attempt", String.class))
                .isEqualTo("retried");

        // Ranks belong only to a game against common replies, from 1 to 12, the first not after the last.
        for (String ranks : new String[] {"'stockfish', 1, 2", "'common_replies', NULL, NULL",
                "'common_replies', 3, 2", "'common_replies', 0, 2", "'common_replies', 1, 13"}) {
            assertThatThrownBy(() -> jdbc.update("""
                    INSERT INTO training_guided_game (
                        account_id, owner_side, rating, saved, phase, started_at_ms, opponent, reply_rank_from, reply_rank_to)
                    VALUES ('owner-id', 'white', 1500, 0, 'owner_to_move', 0, %s)
                    """.formatted(ranks))).hasMessageContaining("constraint failed");
        }
        jdbc.update("""
                INSERT INTO training_guided_game (
                    id, account_id, owner_side, rating, saved, phase, started_at_ms, opponent, reply_rank_from, reply_rank_to)
                VALUES (3, 'owner-id', 'white', 1500, 0, 'owner_to_move', 0, 'common_replies', 2, 2)
                """);
        // A reply choice is complete, belongs to an opponent's move, and ranks within what was listed.
        jdbc.update("""
                INSERT INTO training_guided_game_move (game_id, ply, move_uci, by_owner, reply_rank, reply_listed, reply_games)
                VALUES (3, 0, 'e2e4', 0, 2, 5, 1200)
                """);
        for (String move : new String[] {
                "1, 'e7e5', 1, 1, 5, 10",    // an owner move
                "1, 'e7e5', 0, 6, 5, 10",    // a rank past those listed
                "1, 'e7e5', 0, 2, 5, NULL",  // an incomplete choice
                "1, 'e7e5', 0, 1, 5, 0",     // no games
                "1, 'e7e5', 0, 13, 13, 5"}) { // past rank 12
            assertThatThrownBy(() -> jdbc.update("""
                    INSERT INTO training_guided_game_move (game_id, ply, move_uci, by_owner, reply_rank, reply_listed, reply_games)
                    VALUES (3, %s)
                    """.formatted(move))).hasMessageContaining("constraint failed");
        }

        // V36: a manual reply is an opponent's move with no rank; every earlier move is not manual.
        assertThat(jdbc.queryForObject("SELECT reply_manual FROM training_guided_game_move", Integer.class)).isZero();
        jdbc.update("""
                INSERT INTO training_guided_game_move (game_id, ply, move_uci, by_owner, reply_manual)
                VALUES (3, 1, 'e7e5', 0, 1)
                """);
        for (String move : new String[] {"2, 'g1f3', 1, NULL, NULL, NULL, 1", "2, 'g1f3', 0, 1, 2, 10, 1"}) {
            assertThatThrownBy(() -> jdbc.update("""
                    INSERT INTO training_guided_game_move (
                        game_id, ply, move_uci, by_owner, reply_rank, reply_listed, reply_games, reply_manual)
                    VALUES (3, %s)
                    """.formatted(move))).hasMessageContaining("constraint failed");
        }
    }

    private static SQLiteDataSource dataSource(Path directory) {
        var config = new SQLiteConfig();
        config.enforceForeignKeys(true);
        var dataSource = new SQLiteDataSource(config);
        dataSource.setUrl("jdbc:sqlite:" + directory.resolve("migration.db"));
        return dataSource;
    }

    private static void migrate(SQLiteDataSource dataSource, String target) {
        var configuration = Flyway.configure()
                .dataSource(dataSource)
                .locations("classpath:db/migration");
        if (target != null) {
            configuration.target(target);
        }
        configuration.load().migrate();
    }
}
