package com.chesstweek.training;

import java.nio.file.Path;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.sqlite.SQLiteConfig;
import org.sqlite.SQLiteDataSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * V43 adds the pattern-family tables to an existing library. They start empty: fingerprints need
 * the chess rules, so the application fills them in the background after starting.
 */
class PatternFamilyMigrationTest {

    private static final String FEN = "2N3k1/p5pp/1p3p2/4pb2/8/8/PP4PP/6K1 w - - 0 30";

    /** The tactics as V64 knew them; V78 took some off the page. */
    private static final java.util.List<String> ADVANCED_THEMES = java.util.List.of(
            "attraction", "clearance", "collinearMove", "defensiveMove", "deflection", "discoveredCheck",
            "interference", "intermezzo", "quietMove", "xRayAttack", "zugzwang");
    private static final java.util.List<String> ONE_FAMILY = java.util.List.of(
            "advancedPawn", "attackingF2F7", "capturingDefender", "doubleCheck", "exposedKing", "hangingPiece",
            "kingsideAttack", "queensideAttack", "sacrifice", "trappedPiece", "attraction", "clearance",
            "collinearMove", "defensiveMove", "deflection", "discoveredCheck", "interference", "intermezzo",
            "quietMove", "xRayAttack", "zugzwang", "anastasiaMate", "arabianMate", "backRankMate",
            "balestraMate", "blindSwineMate", "bodenMate", "cornerMate", "doubleBishopMate", "dovetailMate",
            "epauletteMate", "hookMate", "killBoxMate", "morphysMate", "operaMate", "pillsburysMate",
            "smotheredMate", "swallowstailMate", "triangleMate", "vukovicMate");

    @Test
    void addsEmptyFamilyTablesThatRefuseRowsOutsideTheRules(@TempDir Path directory) {
        var dataSource = dataSource(directory);
        migrate(dataSource, "42");
        var jdbc = new JdbcTemplate(dataSource);
        jdbc.update("""
                INSERT INTO training_puzzle (
                    provider, external_id, source_fen, source_moves_uci, setup_move_uci,
                    position_fen, solution_uci, game_url, license, created_at_ms
                ) VALUES ('lichess-puzzle-database', '4p7AO', ?, 'b1f5 c8e7 g8f7 e7f5', 'b1f5',
                          ?, 'c8e7 g8f7 e7f5', 'https://lichess.org/game4p7AO', 'CC0-1.0', 0)
                """, FEN, FEN);

        migrate(dataSource, "43");

        for (String table : new String[] {
                "training_puzzle_family_fingerprint", "training_puzzle_family_member",
                "training_puzzle_family_package", "training_puzzle_family_progress"}) {
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM " + table, Integer.class)).isZero();
        }
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM training_puzzle", Integer.class)).isEqualTo(1);

        jdbc.update("""
                INSERT INTO training_puzzle_family_fingerprint (motif, puzzle_id, rules_version, family_key, pieces, plies)
                VALUES ('fork', 1, 1, 'n-kb', 14, 3), ('fork', 2, 1, NULL, 20, 5)
                """);
        jdbc.update("""
                INSERT INTO training_puzzle_family_package (motif, family_key, band, puzzle_count)
                VALUES ('fork', 'n-kb', 1500, 10)
                """);
        // Only Fork has families, only the four bands exist, and no package holds fewer than 10.
        assertThatThrownBy(() -> jdbc.update("""
                INSERT INTO training_puzzle_family_fingerprint (motif, puzzle_id, rules_version, family_key, pieces, plies)
                VALUES ('pin', 3, 1, 'b-qr', 14, 3)
                """)).isInstanceOf(DataAccessException.class).hasMessageContaining("CHECK constraint failed");
        assertThatThrownBy(() -> jdbc.update("""
                INSERT INTO training_puzzle_family_package (motif, family_key, band, puzzle_count)
                VALUES ('fork', 'n-kb', 1600, 12)
                """)).isInstanceOf(DataAccessException.class).hasMessageContaining("CHECK constraint failed");
        assertThatThrownBy(() -> jdbc.update("""
                INSERT INTO training_puzzle_family_package (motif, family_key, band, puzzle_count)
                VALUES ('fork', 'n-kq', 1700, 9)
                """)).isInstanceOf(DataAccessException.class).hasMessageContaining("CHECK constraint failed");

        // V52 lets a band start wherever the library's rating range does, and nowhere else.
        migrate(dataSource, "77");
        jdbc.update("""
                INSERT INTO training_puzzle_family_package (motif, family_key, band, puzzle_count)
                VALUES ('fork', 'n-kb', 1600, 12)
                """);
        for (String row : new String[] {"'n-kq', 0, 12", "'n-kq', 4000, 12", "'n-kq', 1700, 9"}) {
            assertThatThrownBy(() -> jdbc.update("""
                    INSERT INTO training_puzzle_family_package (motif, family_key, band, puzzle_count)
                    VALUES ('fork', %s)
                    """.formatted(row)))
                    .isInstanceOf(DataAccessException.class).hasMessageContaining("CHECK constraint failed");
        }
    }

    @Test
    void pinJoinsForkAndEveryStoredRowIsKept(@TempDir Path directory) {
        var dataSource = dataSource(directory);
        migrate(dataSource, "53");
        var jdbc = new JdbcTemplate(dataSource);
        jdbc.update("INSERT INTO training_puzzle_family_fingerprint VALUES ('fork', 1, 1, 'n-kb', 14, 3)");
        jdbc.update("INSERT INTO training_puzzle_family_member VALUES ('fork', 'knight', 1500, 14, 3, 1650, 1)");
        jdbc.update("INSERT INTO training_puzzle_family_package VALUES ('fork', 'knight', 1500, 10)");
        jdbc.update("INSERT INTO training_puzzle_family_progress "
                + "VALUES ('owner', 'fork', 'knight', 1500, 14, 3, 1650, 1, 7, 99)");
        String[] tables = {"fingerprint", "member", "package", "progress"};
        var before = new java.util.ArrayList<Object>();
        for (String table : tables) {
            before.add(jdbc.queryForList("SELECT * FROM training_puzzle_family_" + table));
        }

        migrate(dataSource, "55");

        for (int index = 0; index < tables.length; index++) {
            assertThat(jdbc.queryForList("SELECT * FROM training_puzzle_family_" + tables[index]))
                    .isEqualTo(before.get(index)).hasSize(1);
        }
        jdbc.update("INSERT INTO training_puzzle_family_fingerprint VALUES ('pin', 1, 1, 'r_r-b-w', 14, 3)");
        jdbc.update("INSERT INTO training_puzzle_family_member VALUES ('pin', 'rook-wins', 1500, 14, 3, 1650, 1)");
        jdbc.update("INSERT INTO training_puzzle_family_package VALUES ('pin', 'rook-wins', 1500, 10)");
        jdbc.update("INSERT INTO training_puzzle_family_progress "
                + "VALUES ('owner', 'pin', 'rook-wins', 1500, 14, 3, 1650, 1, 7, 99)");
        assertThatThrownBy(() -> jdbc.update(
                "INSERT INTO training_puzzle_family_package VALUES ('skewer', 'rook', 1500, 10)"))
                .isInstanceOf(DataAccessException.class).hasMessageContaining("CHECK constraint failed");
    }

    @Test
    void skewerThenDiscoveredAttackJoinAndEveryStoredRowIsKept(@TempDir Path directory) {
        var dataSource = dataSource(directory);
        migrate(dataSource, "56");
        var jdbc = new JdbcTemplate(dataSource);
        String[] tables = {"fingerprint", "member", "package", "progress"};
        for (String motif : new String[] {"fork", "pin"}) {
            insertRows(jdbc, motif);
        }
        var before = new java.util.ArrayList<Object>();
        for (String table : tables) {
            before.add(jdbc.queryForList("SELECT * FROM training_puzzle_family_" + table));
        }

        migrate(dataSource, "58");

        for (int index = 0; index < tables.length; index++) {
            assertThat(jdbc.queryForList("SELECT * FROM training_puzzle_family_" + tables[index]))
                    .isEqualTo(before.get(index)).hasSize(2);
        }
        insertRows(jdbc, "skewer");
        assertThatThrownBy(() -> insertRows(jdbc, "discoveredAttack"))
                .isInstanceOf(DataAccessException.class).hasMessageContaining("CHECK constraint failed");

        // V59 adds the fourth motif and keeps the other three.
        migrate(dataSource, "59");
        for (String table : tables) {
            assertThat(jdbc.queryForList("SELECT motif FROM training_puzzle_family_" + table + " ORDER BY motif", String.class))
                    .containsExactly("fork", "pin", "skewer");
        }
        insertRows(jdbc, "discoveredAttack");
        assertThatThrownBy(() -> insertRows(jdbc, "hangingPiece"))
                .isInstanceOf(DataAccessException.class).hasMessageContaining("CHECK constraint failed");
    }

    @Test
    void everyLichessTacticJoinsAndEveryStoredRowIsKept(@TempDir Path directory) {
        var dataSource = dataSource(directory);
        migrate(dataSource, "62");
        var jdbc = new JdbcTemplate(dataSource);
        String[] tables = {"fingerprint", "member", "package", "progress"};
        for (String motif : new String[] {"fork", "pin", "skewer", "discoveredAttack"}) {
            insertRows(jdbc, motif);
        }
        var before = new java.util.ArrayList<Object>();
        for (String table : tables) {
            before.add(jdbc.queryForList("SELECT * FROM training_puzzle_family_" + table));
        }

        migrate(dataSource, "63");

        for (int index = 0; index < tables.length; index++) {
            assertThat(jdbc.queryForList("SELECT * FROM training_puzzle_family_" + tables[index]))
                    .isEqualTo(before.get(index)).hasSize(4);
        }
        // Every motif the application fills.
        for (String motif : ONE_FAMILY) {
            insertRows(jdbc, motif);
        }
        for (String other : new String[] {"mateIn2", "endgame", "smotheredmate"}) {
            assertThatThrownBy(() -> insertRows(jdbc, other))
                    .isInstanceOf(DataAccessException.class).hasMessageContaining("CHECK constraint failed");
        }
    }

    @Test
    void theLargeTablesNoLongerCompareEveryRowWithTheTactics(@TempDir Path directory) {
        var dataSource = dataSource(directory);
        migrate(dataSource, "63");
        var jdbc = new JdbcTemplate(dataSource);
        String[] tables = {"fingerprint", "member", "package", "progress"};
        for (String motif : new String[] {"fork", "attackingF2F7", "zugzwang"}) {
            insertRows(jdbc, motif);
        }
        var before = new java.util.ArrayList<Object>();
        for (String table : tables) {
            before.add(jdbc.queryForList("SELECT * FROM training_puzzle_family_" + table));
        }

        migrate(dataSource, "64");

        for (int index = 0; index < tables.length; index++) {
            assertThat(jdbc.queryForList("SELECT * FROM training_puzzle_family_" + tables[index]))
                    .isEqualTo(before.get(index)).hasSize(3);
        }
        for (String motif : ADVANCED_THEMES) {
            if (!motif.equals("zugzwang")) {
                insertRows(jdbc, motif);
            }
        }
        // The other limits stay, and the small tables still know every tactic.
        for (String row : new String[] {
                "fingerprint VALUES ('', 2, 1, 'r-k', 14, 3)", "fingerprint VALUES ('fork', 2, 1, 'r-k', 1, 3)",
                "member VALUES ('fork', 'r-k', 1500, 14, 3, 5000, 1)", "member VALUES ('fork', 'r', 1500, 14, 3, 1650, 1)",
                "package VALUES ('mateIn2', 'r-k', 1500, 10)"}) {
            assertThatThrownBy(() -> jdbc.update("INSERT INTO training_puzzle_family_" + row))
                    .isInstanceOf(DataAccessException.class).hasMessageContaining("CHECK constraint failed");
        }
    }

    @Test
    void setsReplaceTheFamiliesAndTheFingerprintsOfTheRemainingTacticsStay(@TempDir Path directory) {
        var dataSource = dataSource(directory);
        migrate(dataSource, "77");
        var jdbc = new JdbcTemplate(dataSource);
        for (String motif : new String[] {"fork", "xRayAttack", "zugzwang", "smotheredMate", "kingsideAttack"}) {
            insertRows(jdbc, motif);
        }

        migrate(dataSource, "78");

        assertThat(jdbc.queryForList("SELECT motif FROM training_puzzle_family_fingerprint ORDER BY motif", String.class))
                .containsExactly("fork", "xRayAttack");
        assertThat(jdbc.queryForList(
                "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'training_puzzle_family%'", String.class))
                .containsExactly("training_puzzle_family_fingerprint");
        jdbc.update("INSERT INTO training_tactic_set VALUES (1, 'owner', 'fork', 'queen', '', 1500, 1, 0)");
        jdbc.update("INSERT INTO training_tactic_set_item VALUES (1, 1, 7, NULL)");
        for (String row : new String[] {"set VALUES (2, 'owner', 'fork', 'queen', '', 1500, 2, 0)",
                "set VALUES (2, 'owner', 'fork', '', '', 50, 1, 0)", "set_item VALUES (1, 21, 7, NULL)",
                "set_item VALUES (9, 1, 7, NULL)", "size VALUES ('fork', 1500, 'queen', '', 0)"}) {
            assertThatThrownBy(() -> jdbc.update("INSERT INTO training_tactic_" + row))
                    .as(row).isInstanceOf(DataAccessException.class).hasMessageContaining("constraint failed");
        }
        // A set takes its Puzzles with it.
        jdbc.update("DELETE FROM training_tactic_set");
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM training_tactic_set_item", Integer.class)).isZero();
    }

    @Test
    void setsOfWiderRatingsStartAgainAndEachOrderHasItsOwn(@TempDir Path directory) {
        var dataSource = dataSource(directory);
        migrate(dataSource, "78");
        var jdbc = new JdbcTemplate(dataSource);
        jdbc.update("INSERT INTO training_puzzle_family_fingerprint VALUES ('fork', 1, 1, 'r-k-q', 14, 3)");
        jdbc.update("INSERT INTO training_tactic_set VALUES (1, 'owner', 'fork', 'queen', '', 1500, 1, 0)");
        jdbc.update("INSERT INTO training_tactic_set_item VALUES (1, 1, 7, NULL)");
        jdbc.update("INSERT INTO training_tactic_size VALUES ('fork', 1500, 'queen', '', 20)");

        migrate(dataSource, "79");

        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM training_puzzle_family_fingerprint", Integer.class)).isOne();
        for (String table : new String[] {"set", "set_item", "size", "member"}) {
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM training_tactic_" + table, Integer.class))
                    .as(table).isZero();
        }
        jdbc.update("INSERT INTO training_tactic_set VALUES (1, 'owner', 'fork', '', '', 0, 'rating', 1, 0)");
        jdbc.update("INSERT INTO training_tactic_set VALUES (2, 'owner', 'fork', '', '', 0, 'random', 1, 0)");
        for (String values : new String[] {"'', 0, 'rating'", "'', 50, 'rating'", "'', 1500, 'plies'"}) {
            assertThatThrownBy(() -> jdbc.update(
                    "INSERT INTO training_tactic_set VALUES (3, 'owner', 'fork', '', " + values + ", 1, 0)"))
                    .as(values).isInstanceOf(DataAccessException.class).hasMessageContaining("constraint failed");
        }
    }

    private static void insertRows(JdbcTemplate jdbc, String motif) {
        jdbc.update("INSERT INTO training_puzzle_family_fingerprint VALUES (?, 1, 1, 'r_r-k-q', 14, 3)", motif);
        jdbc.update("INSERT INTO training_puzzle_family_member VALUES (?, 'rook', 1500, 14, 3, 1650, 1)", motif);
        jdbc.update("INSERT INTO training_puzzle_family_package VALUES (?, 'rook', 1500, 10)", motif);
        jdbc.update("INSERT INTO training_puzzle_family_progress "
                + "VALUES ('owner', ?, 'rook', 1500, 14, 3, 1650, 1, 7, 99)", motif);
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
