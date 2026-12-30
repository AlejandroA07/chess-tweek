package com.chesstweek.practice.infrastructure;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import com.chesstweek.practice.api.BotGames;
import com.chesstweek.practice.application.BotGameStore;

/**
 * Bot game storage. Every read and write is scoped by its account, and every change names the ply
 * it expects in an unfinished game, so a stale or repeated request changes nothing.
 */
@Repository
class JdbcBotGameStore implements BotGameStore {

    private static final String GAME = """
            SELECT id, owner_side, rating, minutes, timed, opening_position, moves_uci, clocks, owner_ms, bot_ms,
                   owner_since_ms, started_at_ms, casual, ending, result, stored_game_id
            FROM training_bot_game
            """;
    private static final String UNCHANGED = """
            WHERE id = :gameId AND account_id = :accountId AND ending IS NULL AND ply = :ply
            """;

    private final NamedParameterJdbcTemplate jdbc;

    JdbcBotGameStore(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public long start(String accountId, BotGames.Side ownerSide, int rating, int minutes, boolean timed,
            List<BotGames.Opening> openings, Integer openingPosition, boolean casual, long now) {
        var parameters = new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("side", lower(ownerSide))
                .addValue("rating", rating)
                .addValue("minutes", minutes)
                .addValue("timed", timed ? 1 : 0)
                .addValue("openingPosition", openingPosition)
                .addValue("time", minutes * 60_000L)
                .addValue("casual", casual ? 1 : 0)
                .addValue("now", now);
        jdbc.update("DELETE FROM training_bot_game WHERE account_id = :accountId AND ending IS NOT NULL", parameters);
        jdbc.update("""
                INSERT INTO training_bot_game (
                    account_id, owner_side, rating, minutes, timed, opening_position, owner_ms, bot_ms,
                    casual, started_at_ms)
                VALUES (:accountId, :side, :rating, :minutes, :timed, :openingPosition, :time, :time, :casual, :now)
                """, parameters);
        Long id = jdbc.getJdbcTemplate().queryForObject("SELECT last_insert_rowid()", Long.class);
        if (id == null) {
            throw new IllegalStateException("Game was not stored");
        }
        for (int position = 0; position < openings.size(); position++) {
            jdbc.update("""
                    INSERT INTO training_bot_game_opening (game_id, position, repertoire_id, opening_name)
                    VALUES (:gameId, :position, :repertoireId, :name)
                    """, new MapSqlParameterSource()
                    .addValue("gameId", id)
                    .addValue("position", position)
                    .addValue("repertoireId", openings.get(position).repertoireId())
                    .addValue("name", openings.get(position).name()));
        }
        return id;
    }

    @Override
    public Optional<GameRow> latest(String accountId) {
        return jdbc.queryForList("SELECT id FROM training_bot_game WHERE account_id = :accountId ORDER BY id DESC LIMIT 1",
                new MapSqlParameterSource("accountId", accountId), Long.class).stream().findFirst()
                .flatMap(id -> game(accountId, id));
    }

    @Override
    public Optional<GameRow> game(String accountId, long gameId) {
        // Read before the game's own row, never while mapping it: that would hold one connection and
        // wait for a second, and two such reads at once would block each other.
        List<BotGames.Opening> openings = openings(gameId);
        return jdbc.query(GAME + "WHERE id = :gameId AND account_id = :accountId",
                new MapSqlParameterSource("accountId", accountId).addValue("gameId", gameId),
                (result, number) -> row(result, openings))
                .stream().findFirst();
    }

    @Override
    public boolean addMove(String accountId, GameRow row, String uci, long ownerMs, Long ownerSince, long startedAt) {
        long left = row.ownerToMove() ? ownerMs : row.botMs();
        return jdbc.update("""
                UPDATE training_bot_game
                SET ply = ply + 1, moves_uci = trim(moves_uci || ' ' || :move), clocks = trim(clocks || ' ' || :clock),
                    owner_ms = :ownerMs, owner_since_ms = :ownerSince, started_at_ms = :startedAt
                """ + UNCHANGED, unchanged(accountId, row)
                .addValue("move", uci)
                .addValue("clock", left / 10)
                .addValue("ownerMs", ownerMs)
                .addValue("ownerSince", ownerSince)
                .addValue("startedAt", startedAt)) == 1;
    }

    @Override
    public boolean finish(String accountId, GameRow row, long ownerMs, BotGames.Ending ending,
            BotGames.Result result, String storedGameId, long now) {
        return jdbc.update("""
                UPDATE training_bot_game
                SET ending = :ending, result = :result, stored_game_id = :storedGameId, owner_ms = :ownerMs,
                    owner_since_ms = NULL, finished_at_ms = max(:now, started_at_ms)
                """ + UNCHANGED, unchanged(accountId, row)
                .addValue("ending", lower(ending))
                .addValue("result", lower(result))
                .addValue("storedGameId", storedGameId)
                .addValue("ownerMs", ownerMs)
                .addValue("now", now)) == 1;
    }

    @Override
    public boolean takeBack(String accountId, GameRow row, int plies) {
        int left = row.ply() - plies;
        return jdbc.update("UPDATE training_bot_game SET ply = :left, moves_uci = :moves, clocks = :clocks " + UNCHANGED,
                unchanged(accountId, row)
                        .addValue("left", left)
                        .addValue("moves", String.join(" ", row.moves().subList(0, left)))
                        .addValue("clocks", row.clocks().subList(0, left).stream()
                                .map(String::valueOf).collect(Collectors.joining(" ")))) == 1;
    }

    @Override
    public void endStreak(String accountId, int rating) {
        jdbc.update("UPDATE training_bot_rating SET streak = 0 WHERE account_id = :accountId AND rating = :rating",
                new MapSqlParameterSource("accountId", accountId).addValue("rating", rating));
    }

    @Override
    public boolean cancel(String accountId, GameRow row) {
        return jdbc.update("DELETE FROM training_bot_game " + UNCHANGED, unchanged(accountId, row)) == 1;
    }

    @Override
    public void count(String accountId, int rating, BotGames.Result result, long now) {
        jdbc.update("""
                INSERT INTO training_bot_rating (account_id, rating, wins, draws, losses, streak, best_streak)
                VALUES (:accountId, :rating, :win, :draw, :loss, :win, :win)
                ON CONFLICT (account_id, rating) DO UPDATE SET
                    wins = wins + :win, draws = draws + :draw, losses = losses + :loss,
                    streak = CASE WHEN :win = 1 THEN streak + 1 ELSE 0 END,
                    best_streak = max(best_streak, CASE WHEN :win = 1 THEN streak + 1 ELSE 0 END),
                    beaten_at_ms = CASE WHEN beaten_at_ms IS NULL AND :win = 1 AND streak + 1 >= :winsToBeat
                        THEN :now ELSE beaten_at_ms END
                """, new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("rating", rating)
                .addValue("win", result == BotGames.Result.WIN ? 1 : 0)
                .addValue("draw", result == BotGames.Result.DRAW ? 1 : 0)
                .addValue("loss", result == BotGames.Result.LOSS ? 1 : 0)
                .addValue("winsToBeat", BotGames.WINS_TO_BEAT)
                .addValue("now", now));
    }

    @Override
    public List<BotGames.RatingRecord> records(String accountId) {
        return jdbc.query("""
                SELECT rating, wins, draws, losses, streak, best_streak, beaten_at_ms IS NOT NULL AS beaten
                FROM training_bot_rating WHERE account_id = :accountId ORDER BY rating
                """, new MapSqlParameterSource("accountId", accountId), (result, number) -> new BotGames.RatingRecord(
                result.getInt("rating"), result.getInt("wins"), result.getInt("draws"), result.getInt("losses"),
                result.getInt("streak"), result.getInt("best_streak"), result.getInt("beaten") == 1));
    }

    private static MapSqlParameterSource unchanged(String accountId, GameRow row) {
        return new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("gameId", row.id())
                .addValue("ply", row.ply());
    }

    private static GameRow row(ResultSet result, List<BotGames.Opening> openings) throws SQLException {
        String ending = result.getString("ending");
        String outcome = result.getString("result");
        return new GameRow(
                result.getLong("id"),
                BotGames.Side.valueOf(upper(result.getString("owner_side"))),
                result.getInt("rating"),
                result.getInt("minutes"),
                result.getInt("timed") == 1,
                openings,
                nullable(result.getInt("opening_position"), result.wasNull()),
                words(result.getString("moves_uci")).toList(),
                words(result.getString("clocks")).map(Integer::valueOf).toList(),
                result.getLong("owner_ms"),
                result.getLong("bot_ms"),
                nullable(result.getLong("owner_since_ms"), result.wasNull()),
                result.getLong("started_at_ms"),
                result.getInt("casual") == 1,
                ending == null ? null : BotGames.Ending.valueOf(upper(ending)),
                outcome == null ? null : BotGames.Result.valueOf(upper(outcome)),
                result.getString("stored_game_id"));
    }

    private List<BotGames.Opening> openings(long gameId) {
        return jdbc.query("""
                SELECT repertoire_id, opening_name FROM training_bot_game_opening
                WHERE game_id = :gameId ORDER BY position
                """, new MapSqlParameterSource("gameId", gameId), (result, number) -> new BotGames.Opening(
                nullable(result.getLong("repertoire_id"), result.wasNull()), result.getString("opening_name")));
    }

    private static <T> T nullable(T value, boolean wasNull) {
        return wasNull ? null : value;
    }

    private static Stream<String> words(String text) {
        return text.isEmpty() ? Stream.empty() : Stream.of(text.split(" "));
    }

    private static String lower(Enum<?> value) {
        return value.name().toLowerCase(Locale.ROOT);
    }

    private static String upper(String value) {
        return value.toUpperCase(Locale.ROOT);
    }
}
