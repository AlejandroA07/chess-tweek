package com.chesstweek.training;

import java.nio.file.Path;
import java.util.List;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.JdbcTemplate;
import org.sqlite.SQLiteConfig;
import org.sqlite.SQLiteDataSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** V53 adds the bot source and wider ratings to existing tables without touching a stored row. */
class BotGameMigrationTest {

    private static final String GAME = """
            INSERT INTO game_review_game (
                account_id, source, game_id, played_at_ms, last_move_at_ms, status, owner_result, owner_color,
                opponent_kind, opponent_name, speed, rated, variant, moves_san, clocks_json, analysis_eligible,
                retrieved_at_ms)
            VALUES ('owner-id', ?, ?, 1, 2, 'mate', 'win', 'white', 'anonymous', 'Rival', 'rapid', 0, 'standard',
                'e4 e5', '[]', 1, 3)
            """;
    /** Every table that names a game's source, and the column that does. */
    private static final String SOURCE_TABLES = """
            SELECT m.name FROM sqlite_schema m JOIN pragma_table_info(m.name) c
            WHERE m.type = 'table' AND c.name IN ('source', 'game_source')
              AND m.sql LIKE '%''chesscom''%'
            """;

    /** The My games index of the old Explorer, which V71 removes. */
    private static final List<String> REMOVED = List.of("game_review_position_index_game", "game_review_game_position");

    /** V77: a game that showed the most common moves is casual, and one still under way loses its clock. */
    @Test
    void aGameWithTheMostCommonMovesBecomesCasual(@TempDir Path directory) {
        var dataSource = dataSource(directory);
        migrate(dataSource, "76");
        var jdbc = new JdbcTemplate(dataSource);
        for (int marked = 0; marked <= 1; marked++) {
            jdbc.update("""
                    INSERT INTO training_bot_game (
                        account_id, owner_side, rating, minutes, owner_ms, bot_ms, owner_since_ms, started_at_ms, common_moves)
                    VALUES (?, 'white', 1500, 10, 600000, 600000, 5, 0, ?)
                    """, "owner-" + marked, marked);
        }
        migrate(dataSource, "77");
        assertThat(jdbc.queryForList("""
                SELECT account_id || ' ' || casual || ' ' || timed || ' ' || coalesce(owner_since_ms, 'none')
                FROM training_bot_game ORDER BY account_id
                """, String.class)).containsExactly("owner-0 0 1 5", "owner-1 1 0 none");
    }

    @Test
    void storedGamesKeepTheirRowsAndEverySourceTableTakesBotGames(@TempDir Path directory) {
        var dataSource = dataSource(directory);
        migrate(dataSource, "52");
        var jdbc = new JdbcTemplate(dataSource);
        jdbc.update(GAME, "lichess", "game0001");
        jdbc.update("INSERT INTO game_review_favorite VALUES ('owner-id', 'lichess', 'game0001', 5)");
        jdbc.update("""
                INSERT INTO training_guided_game (id, account_id, owner_side, rating, saved, phase, started_at_ms)
                VALUES (1, 'owner-id', 'white', 1523, 0, 'owner_to_move', 0)
                """);
        assertThatThrownBy(() -> jdbc.update(GAME, "bot", "a1b2c3d4e5f6g7h8")).hasMessageContaining("constraint failed");
        List<String> before = jdbc.queryForList(SOURCE_TABLES, String.class);

        migrate(dataSource, null);

        assertThat(before).hasSize(10).containsAll(REMOVED);
        before.removeAll(REMOVED);
        assertThat(jdbc.queryForList(SOURCE_TABLES + " AND m.sql LIKE '%''bot''%'", String.class))
                .containsExactlyInAnyOrderElementsOf(before);
        assertThat(jdbc.queryForObject("PRAGMA integrity_check", String.class)).isEqualTo("ok");
        assertThat(jdbc.queryForList("PRAGMA foreign_key_check")).isEmpty();
        assertThat(jdbc.queryForObject("SELECT moves_san FROM game_review_game", String.class)).isEqualTo("e4 e5");
        assertThat(jdbc.queryForObject("SELECT game_id FROM game_review_favorite", String.class)).isEqualTo("game0001");

        jdbc.update(GAME, "bot", "a1b2c3d4e5f6g7h8");
        jdbc.update("INSERT INTO game_review_favorite VALUES ('owner-id', 'bot', 'a1b2c3d4e5f6g7h8', 6)");
        for (String[] wrong : new String[][] {
                {"bot", "a1b2c3d4"}, {"bot", "A1B2C3D4E5F6G7H8"}, {"elsewhere", "game0001"}, {"lichess", "short"}}) {
            assertThatThrownBy(() -> jdbc.update(GAME, wrong[0], wrong[1])).hasMessageContaining("constraint failed");
        }
    }

    /** V54 widens the same tables again, for imported games. */
    @Test
    void everySourceTableTakesImportedGamesAndKeepsItsRows(@TempDir Path directory) {
        var dataSource = dataSource(directory);
        migrate(dataSource, "53");
        var jdbc = new JdbcTemplate(dataSource);
        jdbc.update(GAME, "bot", "a1b2c3d4e5f6g7h8");
        assertThatThrownBy(() -> jdbc.update(GAME, "import", "a1b2c3d4e5f6g7h8")).hasMessageContaining("constraint failed");

        migrate(dataSource, null);

        assertThat(jdbc.queryForList(SOURCE_TABLES + " AND m.sql LIKE '%''import''%'", String.class)).hasSize(8);
        assertThat(jdbc.queryForObject("PRAGMA integrity_check", String.class)).isEqualTo("ok");
        jdbc.update(GAME, "import", "a1b2c3d4e5f6g7h8");
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM game_review_game", Integer.class)).isEqualTo(2);
        for (String[] wrong : new String[][] {{"import", "short"}, {"import", "A1B2C3D4E5F6G7H8"}, {"other", "game0001"}}) {
            assertThatThrownBy(() -> jdbc.update(GAME, wrong[0], wrong[1])).hasMessageContaining("constraint failed");
        }
    }

    @Test
    void practicePositionsTakesEveryRatingAndKeepsOldOnes(@TempDir Path directory) {
        var dataSource = dataSource(directory);
        migrate(dataSource, "52");
        var jdbc = new JdbcTemplate(dataSource);
        String insert = """
                INSERT INTO training_guided_game (account_id, owner_side, rating, saved, phase, started_at_ms)
                VALUES ('owner-id', 'white', ?, 0, 'owner_to_move', 0)
                """;
        jdbc.update(insert, 1523);

        migrate(dataSource, null);

        jdbc.update(insert, 400);
        jdbc.update(insert, 3200);
        assertThat(jdbc.queryForList("SELECT rating FROM training_guided_game ORDER BY id", Integer.class))
                .containsExactly(1523, 400, 3200);
        assertThatThrownBy(() -> jdbc.update(insert, 399)).hasMessageContaining("constraint failed");
        assertThatThrownBy(() -> jdbc.update(insert, 3201)).hasMessageContaining("constraint failed");
    }

    @Test
    void anAccountPlaysOneBotGameAtATimeAndAFinishedOneIsComplete(@TempDir Path directory) {
        var dataSource = dataSource(directory);
        migrate(dataSource, null);
        var jdbc = new JdbcTemplate(dataSource);
        String insert = """
                INSERT INTO training_bot_game (account_id, owner_side, rating, minutes, owner_ms, bot_ms, started_at_ms)
                VALUES (?, 'white', ?, 10, 600000, 600000, 0)
                """;
        jdbc.update(insert, "owner-id", 1500);
        jdbc.update(insert, "other-id", 1500);
        assertThatThrownBy(() -> jdbc.update(insert, "owner-id", 1500)).hasMessageContaining("constraint failed");
        assertThatThrownBy(() -> jdbc.update(insert, "third-id", 1525)).hasMessageContaining("constraint failed");
        // An ending needs a result, a time, and the stored game.
        assertThatThrownBy(() -> jdbc.update("UPDATE training_bot_game SET ending = 'checkmate'"))
                .hasMessageContaining("constraint failed");
        // An opening is a repertoire or a name, not both and not neither.
        for (String opening : new String[] {"NULL, NULL", "1, 'London System'"}) {
            assertThatThrownBy(() -> jdbc.update("INSERT INTO training_bot_game_opening VALUES (1, 0, " + opening + ")"))
                    .hasMessageContaining("constraint failed");
        }
    }

    private static SQLiteDataSource dataSource(Path directory) {
        var config = new SQLiteConfig();
        config.enforceForeignKeys(true);
        var dataSource = new SQLiteDataSource(config);
        dataSource.setUrl("jdbc:sqlite:" + directory.resolve("bot-games.db"));
        return dataSource;
    }

    private static void migrate(SQLiteDataSource dataSource, String target) {
        var configuration = Flyway.configure()
                .dataSource(dataSource)
                .locations("classpath:db/migration")
                .validateMigrationNaming(true);
        if (target != null) {
            configuration.target(target);
        }
        configuration.load().migrate();
    }
}
