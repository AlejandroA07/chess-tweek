package com.chesstweek.shared.database;

import java.nio.file.Path;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;

import com.chesstweek.MigratedDatabase;

/**
 * A migrated database holding a little of everything a backup sorts: an owner profile, a corpus
 * import with three Puzzles (one the owner attempted, one built in, one only in the corpus), their
 * current observations and memberships, and a rebuilt pattern index.
 */
final class BackupFixture {

    static final long ATTEMPTED = 1;
    static final long BUILT_IN = 2;
    static final long CORPUS_ONLY = 3;

    private BackupFixture() {}

    static Path database(Path directory) throws SQLException {
        Path database = MigratedDatabase.at(directory.resolve("chess-tweek.db"));
        try (Connection connection = BackupWriter.open(database, false);
                Statement statement = connection.createStatement()) {
            statement.execute("PRAGMA foreign_keys = ON");
            statement.execute("""
                    INSERT INTO accounts_profile (singleton, id, display_name, created_at_ms)
                    VALUES (1, 'profile1', 'Owner', 0)
                    """);
            statement.execute("""
                    INSERT INTO training_puzzle_corpus_import (
                        id, provider, source_url, source_etag, source_last_modified_ms, snapshot_date,
                        source_bytes, importer_version, state, record_count, started_at_ms,
                        updated_at_ms, completed_at_ms
                    ) VALUES (
                        1, 'lichess-puzzle-database', 'https://database.lichess.org/x', 'etag', 0,
                        '2026-12-01', 100, 'v1', 'verified', 3, 0, 0, 0)
                    """);
            for (long id = 1; id <= 3; id++) {
                statement.execute("""
                        INSERT INTO training_puzzle (
                            id, provider, external_id, source_fen, source_moves_uci, setup_move_uci,
                            position_fen, solution_uci, game_url, license, created_at_ms
                        ) VALUES (%d, 'lichess-puzzle-database', 'p%d',
                            'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'e2e4 e7e5',
                            'e2e4', 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
                            'e7e5', 'https://lichess.org/abcdefgh', 'CC0-1.0', 0)
                        """.formatted(id, id));
                statement.execute("""
                        INSERT INTO training_puzzle_current (
                            puzzle_id, corpus_import_id, rating, rating_deviation, popularity,
                            play_count, source_themes, source_opening_tags
                        ) VALUES (%d, %s, 1500, 80, 90, 100, 'fork', '')
                        """.formatted(id, id == BUILT_IN ? "NULL" : "1"));
                statement.execute("""
                        INSERT INTO training_puzzle_category_member (category_id, puzzle_id)
                        SELECT id, %d FROM training_puzzle_category
                        WHERE kind = 'theme' AND classification_key = 'fork'
                        """.formatted(id));
                statement.execute("""
                        INSERT INTO training_puzzle_ladder_member (category_id, rating, puzzle_id)
                        SELECT id, 1500, %d FROM training_puzzle_category
                        WHERE kind = 'theme' AND classification_key = 'fork'
                        """.formatted(id));
            }
            statement.execute("""
                    INSERT INTO training_puzzle_attempt (
                        account_id, puzzle_id, entry, status, next_ply, wrong_moves, hint_used,
                        revealed, fast_limit_ms, started_at_ms
                    ) VALUES ('profile1', %d, 'random', 'active', 0, 0, 0, 0, 30000, 0)
                    """.formatted(ATTEMPTED));
        }
        return database;
    }

    static long count(Path database, String query) throws SQLException {
        try (Connection connection = BackupWriter.open(database, true);
                Statement statement = connection.createStatement();
                ResultSet result = statement.executeQuery(query)) {
            result.next();
            return result.getLong(1);
        }
    }

    static void execute(Path database, String sql) throws SQLException {
        try (Connection connection = BackupWriter.open(database, false);
                Statement statement = connection.createStatement()) {
            statement.execute(sql);
        }
    }
}
