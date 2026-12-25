package com.chesstweek.practice.infrastructure;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import com.chesstweek.practice.api.Imports;
import com.chesstweek.practice.application.ImportStore;

@Repository
class JdbcImportStore implements ImportStore {

    private static final String GAME_COLUMNS =
            "g.game_id, g.white, g.black, g.white_rating, g.black_rating, g.event, g.played_on, g.result, g.moves";
    /** A position's import, when it is this account's. */
    private static final String OWNED =
            " AND EXISTS (SELECT 1 FROM training_import i WHERE i.id = import_id AND i.account_id = ?)";

    private final JdbcTemplate jdbc;

    JdbcImportStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public int count(String accountId) {
        return jdbc.queryForObject(
                "SELECT COUNT(*) FROM training_import WHERE account_id = ?", Integer.class, accountId);
    }

    @Override
    public long create(
            String accountId, String title, List<Imports.Game> games, List<NewPosition> positions, long now) {
        jdbc.update("INSERT INTO training_import (account_id, title, created_at_ms) VALUES (?, ?, ?)",
                accountId, title, now);
        long id = jdbc.queryForObject("SELECT last_insert_rowid()", Long.class);
        List<Object[]> gameRows = new ArrayList<>();
        for (Imports.Game game : games) {
            gameRows.add(new Object[] {id, gameRows.size() + 1, game.gameId(), game.white(), game.black(),
                game.whiteRating(), game.blackRating(), game.event(), game.playedOn(), game.result(), game.moves()});
        }
        jdbc.batchUpdate("""
                INSERT INTO training_import_game (
                    import_id, number, game_id, white, black, white_rating, black_rating, event, played_on,
                    result, moves)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, gameRows);
        List<Object[]> positionRows = new ArrayList<>();
        for (NewPosition position : positions) {
            positionRows.add(new Object[] {id, positionRows.size() + 1, position.fen(),
                position.solution().isEmpty() ? null : String.join(" ", position.solution()),
                position.name(), position.comment()});
        }
        jdbc.batchUpdate("""
                INSERT INTO training_import_position (import_id, number, fen, solution_uci, name, comment)
                VALUES (?, ?, ?, ?, ?, ?)
                """, positionRows);
        return id;
    }

    @Override
    public List<Imports.Summary> list(String accountId) {
        return jdbc.query("""
                SELECT i.id, i.title, i.created_at_ms,
                       (SELECT COUNT(*) FROM training_import_game g WHERE g.import_id = i.id),
                       (SELECT COUNT(*) FROM training_import_position p WHERE p.import_id = i.id),
                       (SELECT COUNT(p.progress) FROM training_import_position p WHERE p.import_id = i.id)
                FROM training_import i
                WHERE i.account_id = ?
                ORDER BY i.id DESC
                """, (row, number) -> new Imports.Summary(row.getLong(1), row.getString(2),
                        Instant.ofEpochMilli(row.getLong(3)), row.getInt(4), row.getInt(5), row.getInt(6)),
                accountId);
    }

    @Override
    public Optional<Imports.Detail> detail(String accountId, long importId) {
        return jdbc.query("SELECT title, created_at_ms FROM training_import WHERE account_id = ? AND id = ?",
                (row, number) -> new Imports.Detail(importId, row.getString(1), Instant.ofEpochMilli(row.getLong(2)),
                        List.of(), List.of()),
                accountId, importId).stream().findFirst()
                .map(found -> new Imports.Detail(
                        importId, found.title(), found.createdAt(), games(importId), positions(importId)));
    }

    private List<Imports.Game> games(long importId) {
        return jdbc.query("SELECT " + GAME_COLUMNS + " FROM training_import_game g WHERE g.import_id = ?"
                + " ORDER BY g.number", (row, number) -> game(row), importId);
    }

    private List<Imports.Position> positions(long importId) {
        return jdbc.query("""
                SELECT number, fen, solution_uci, name, comment, progress
                FROM training_import_position WHERE import_id = ? ORDER BY number
                """, (row, number) -> {
                    String progress = row.getString(6);
                    return new Imports.Position(row.getInt(1), row.getString(2), row.getString(4), row.getString(5),
                            (solution(row.getString(3)).size() + 1) / 2,
                            progress == null ? null : Imports.Progress.valueOf(progress.toUpperCase(Locale.ROOT)));
                }, importId);
    }

    @Override
    public Optional<Imports.GameDetail> game(String accountId, String gameId) {
        return jdbc.query("SELECT i.id AS import_id, i.title AS import_title, " + GAME_COLUMNS + """
                 FROM training_import_game g JOIN training_import i ON i.id = g.import_id
                WHERE i.account_id = ? AND g.game_id = ?
                """, (row, number) -> new Imports.GameDetail(
                        row.getLong("import_id"), row.getString("import_title"), game(row)),
                accountId, gameId).stream().findFirst();
    }

    @Override
    public Optional<PositionRow> position(String accountId, long importId, int number) {
        return jdbc.query("SELECT fen, solution_uci FROM training_import_position WHERE import_id = ? AND number = ?"
                        + OWNED,
                (row, index) -> new PositionRow(row.getString(1), solution(row.getString(2))),
                importId, number, accountId).stream().findFirst();
    }

    @Override
    public void progress(String accountId, long importId, int number, Imports.Progress progress) {
        jdbc.update("UPDATE training_import_position SET progress = ?"
                        + " WHERE import_id = ? AND number = ? AND progress IS NOT 'solved'" + OWNED,
                progress.name().toLowerCase(Locale.ROOT), importId, number, accountId);
    }

    @Override
    public boolean restart(String accountId, long importId) {
        if (jdbc.queryForObject("SELECT COUNT(*) FROM training_import WHERE account_id = ? AND id = ?",
                Integer.class, accountId, importId) == 0) {
            return false;
        }
        jdbc.update("UPDATE training_import_position SET progress = NULL WHERE import_id = ?" + OWNED,
                importId, accountId);
        return true;
    }

    @Override
    public void delete(String accountId, long importId) {
        jdbc.update("DELETE FROM training_import WHERE account_id = ? AND id = ?", accountId, importId);
    }

    @Override
    public void removeGame(String accountId, String gameId) {
        Long importId = game(accountId, gameId).map(Imports.GameDetail::importId).orElse(null);
        if (importId == null) {
            return;
        }
        jdbc.update("DELETE FROM training_import_game WHERE game_id = ?", gameId);
        jdbc.update("""
                DELETE FROM training_import WHERE id = ?
                  AND NOT EXISTS (SELECT 1 FROM training_import_game g WHERE g.import_id = training_import.id)
                  AND NOT EXISTS (SELECT 1 FROM training_import_position p WHERE p.import_id = training_import.id)
                """, importId);
    }

    private static List<String> solution(String stored) {
        return stored == null ? List.of() : List.of(stored.split(" "));
    }

    private static Imports.Game game(ResultSet row) throws SQLException {
        return new Imports.Game(row.getString("game_id"), row.getString("white"), row.getString("black"),
                rating(row, "white_rating"), rating(row, "black_rating"), row.getString("event"),
                row.getString("played_on"), row.getString("result"), row.getInt("moves"));
    }

    private static Integer rating(ResultSet row, String column) throws SQLException {
        int value = row.getInt(column);
        return row.wasNull() ? null : value;
    }
}
