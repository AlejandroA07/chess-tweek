package com.chesstweek.practice.infrastructure;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import com.chesstweek.practice.api.GuidedGames;
import com.chesstweek.practice.application.GuidedGameStore;

/**
 * Guided Game storage. Every read and write of a game is scoped by its account; every change of
 * phase names the phase and ply it expects, so a stale or repeated request changes nothing.
 */
@Repository
public class JdbcGuidedGameStore implements GuidedGameStore {

    private static final String GAME_COLUMNS = """
            SELECT id, owner_side, rating, saved, title, phase, result, ending, started_at_ms, saved_at_ms,
                   start_fen, opening_plies, opponent, reply_rank_from, reply_rank_to
            FROM training_guided_game
            """;
    /** Changes the phase only when the game is in {@code :from} with exactly {@code :ply} moves. */
    private static final String MOVE_PHASE = """
            UPDATE training_guided_game SET phase = :to
            WHERE id = :gameId AND account_id = :accountId AND phase = :from
              AND (SELECT COUNT(*) FROM training_guided_game_move m WHERE m.game_id = :gameId) = :ply
            """;
    private static final String SUMMARIES = """
            SELECT g.id, g.title, g.owner_side, g.rating, g.phase, g.result, g.saved_at_ms,
                   g.opponent, g.reply_rank_from, g.reply_rank_to,
                   (SELECT COUNT(*) FROM training_guided_game_move m WHERE m.game_id = g.id) AS plies,
                   (SELECT COUNT(*) FROM training_guided_game_attempt a
                    WHERE a.game_id = g.id AND a.state = 'kept'
                      AND (SELECT m.by_owner FROM training_guided_game_move m
                           WHERE m.game_id = a.game_id AND m.ply = a.ply) = 1) AS judged,
                   (SELECT COUNT(*) FROM training_guided_game_attempt a
                    WHERE a.game_id = g.id AND a.state = 'kept' AND a.label = 'inaccuracy'
                      AND (SELECT m.by_owner FROM training_guided_game_move m
                           WHERE m.game_id = a.game_id AND m.ply = a.ply) = 1) AS inaccuracies,
                   (SELECT COUNT(*) FROM training_guided_game_attempt a
                    WHERE a.game_id = g.id AND a.state = 'kept' AND a.label = 'mistake'
                      AND (SELECT m.by_owner FROM training_guided_game_move m
                           WHERE m.game_id = a.game_id AND m.ply = a.ply) = 1) AS mistakes,
                   (SELECT COUNT(*) FROM training_guided_game_attempt a
                    WHERE a.game_id = g.id AND a.state = 'kept' AND a.label = 'blunder'
                      AND (SELECT m.by_owner FROM training_guided_game_move m
                           WHERE m.game_id = a.game_id AND m.ply = a.ply) = 1) AS blunders,
                   (SELECT COUNT(*) FROM training_guided_game_attempt a
                    WHERE a.game_id = g.id AND a.state = 'retried') AS retries
            FROM training_guided_game g
            WHERE g.account_id = :accountId AND g.saved = 1
            ORDER BY g.saved_at_ms DESC, g.id DESC
            """;

    private final NamedParameterJdbcTemplate jdbc;

    public JdbcGuidedGameStore(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Deletes the account's unsaved games, then stores a new one from {@code startFen} with its
     * opening moves as the first moves; returns its ID.
     */
    @Override
    public long start(String accountId, GuidedGames.Side side, int rating, GuidedGames.Opponent opponent,
            GuidedGames.Phase phase, String startFen, List<String> openingMoves, long timestamp) {
        boolean common = opponent.kind() == GuidedGames.Opponent.Kind.COMMON_REPLIES;
        MapSqlParameterSource parameters = new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("side", lower(side))
                .addValue("rating", rating)
                .addValue("opponent", common ? "common_replies" : "stockfish")
                .addValue("rankFrom", common ? opponent.rankFrom() : null)
                .addValue("rankTo", common ? opponent.rankTo() : null)
                .addValue("phase", lower(phase))
                .addValue("startFen", startFen)
                .addValue("openingPlies", openingMoves.size())
                .addValue("timestamp", timestamp);
        jdbc.update("DELETE FROM training_guided_game WHERE account_id = :accountId AND saved = 0", parameters);
        jdbc.update("""
                INSERT INTO training_guided_game (
                    account_id, owner_side, rating, saved, phase, started_at_ms, start_fen, opening_plies,
                    opponent, reply_rank_from, reply_rank_to)
                VALUES (:accountId, :side, :rating, 0, :phase, :timestamp, :startFen, :openingPlies,
                    :opponent, :rankFrom, :rankTo)
                """, parameters);
        Long id = jdbc.getJdbcTemplate().queryForObject("SELECT last_insert_rowid()", Long.class);
        if (id == null) {
            throw new IllegalStateException("Game was not stored");
        }
        for (int ply = 0; ply < openingMoves.size(); ply++) {
            insertMove(id, ply, openingMoves.get(ply), false);
        }
        return id;
    }

    @Override
    public Optional<GameRow> game(String accountId, long gameId) {
        return jdbc.query(GAME_COLUMNS + "WHERE id = :gameId AND account_id = :accountId",
                new MapSqlParameterSource().addValue("accountId", accountId).addValue("gameId", gameId),
                (result, row) -> new GameRow(
                        result.getLong("id"),
                        GuidedGames.Side.valueOf(upper(result.getString("owner_side"))),
                        result.getInt("rating"),
                        result.getInt("saved") == 1,
                        result.getString("title"),
                        GuidedGames.Phase.valueOf(upper(result.getString("phase"))),
                        gameResult(result.getString("result")),
                        result.getString("ending") == null ? null
                                : GuidedGames.Ending.valueOf(upper(result.getString("ending"))),
                        Instant.ofEpochMilli(result.getLong("started_at_ms")),
                        result.getString("start_fen"),
                        result.getInt("opening_plies"),
                        opponent(result)))
                .stream().findFirst();
    }

    @Override
    public List<MoveRow> moves(long gameId) {
        return jdbc.query("""
                SELECT ply, move_uci, by_owner, reply_rank, reply_listed, reply_games, reply_manual FROM training_guided_game_move
                WHERE game_id = :gameId ORDER BY ply
                """, new MapSqlParameterSource("gameId", gameId), (result, row) -> {
                    int rank = result.getInt("reply_rank");
                    GuidedGames.ReplyChoice reply = result.wasNull() ? null : new GuidedGames.ReplyChoice(
                            rank, result.getInt("reply_listed"), result.getLong("reply_games"));
                    return new MoveRow(result.getInt("ply"), result.getString("move_uci"),
                            result.getInt("by_owner") == 1, reply, result.getInt("reply_manual") == 1);
                });
    }

    @Override
    public List<AttemptRow> attempts(long gameId) {
        Map<AttemptKey, Map<GuidedGames.Step, GuidedGames.Answer>> answers = new HashMap<>();
        jdbc.query("""
                SELECT ply, attempt_no, step, answer_text, not_sure FROM training_guided_game_answer
                WHERE game_id = :gameId
                """, new MapSqlParameterSource("gameId", gameId), result -> {
                    answers.computeIfAbsent(new AttemptKey(result.getInt("ply"), result.getInt("attempt_no")),
                                    ignored -> new EnumMap<>(GuidedGames.Step.class))
                            .put(GuidedGames.Step.valueOf(upper(result.getString("step"))),
                                    new GuidedGames.Answer(
                                            result.getString("answer_text"), result.getInt("not_sure") == 1));
                });
        return jdbc.query("""
                SELECT ply, attempt_no, move_uci, help_level, state, label, mate_event, loss_tenths,
                       white_expected_before, white_expected_after, best_line, answer_line, second_line,
                       score_after_cp, score_after_mate
                FROM training_guided_game_attempt
                WHERE game_id = :gameId ORDER BY ply, attempt_no
                """, new MapSqlParameterSource("gameId", gameId), (result, row) -> new AttemptRow(
                        result.getInt("ply"),
                        result.getInt("attempt_no"),
                        result.getString("move_uci"),
                        GuidedGames.HelpLevel.valueOf(upper(result.getString("help_level"))),
                        GuidedGames.AttemptState.valueOf(upper(result.getString("state"))),
                        new GuidedGames.Review(
                                result.getString("label"),
                                result.getString("mate_event"),
                                result.getInt("loss_tenths") / 10.0,
                                result.getInt("white_expected_before"),
                                result.getInt("white_expected_after"),
                                split(result.getString("best_line")),
                                split(result.getString("answer_line")),
                                split(result.getString("second_line")),
                                nullableInt(result, "score_after_cp"),
                                nullableInt(result, "score_after_mate")),
                        Map.copyOf(answers.getOrDefault(
                                new AttemptKey(result.getInt("ply"), result.getInt("attempt_no")), Map.of()))));
    }

    /**
     * Moves the game from {@code from} to {@code to} when it has exactly {@code ply} moves;
     * false, changing nothing, otherwise.
     */
    @Override
    public boolean movePhase(
            String accountId, long gameId, int ply, GuidedGames.Phase from, GuidedGames.Phase to) {
        return jdbc.update(MOVE_PHASE, new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("gameId", gameId)
                .addValue("ply", ply)
                .addValue("from", lower(from))
                .addValue("to", lower(to))) == 1;
    }

    @Override
    public void insertAttempt(long gameId, int ply, int attemptNumber, String move,
            GuidedGames.AttemptState state, GuidedGames.HelpLevel helpLevel, GuidedGames.Review review,
            Map<GuidedGames.Step, GuidedGames.Answer> answers, long timestamp) {
        jdbc.update("""
                INSERT INTO training_guided_game_attempt (
                    game_id, ply, attempt_no, move_uci, help_level, state, label, mate_event, loss_tenths,
                    white_expected_before, white_expected_after, best_line, answer_line, second_line,
                    score_after_cp, score_after_mate, committed_at_ms
                ) VALUES (
                    :gameId, :ply, :attempt, :move, :helpLevel, :state, :label, :mateEvent, :loss,
                    :before, :after, :bestLine, :answerLine, :secondLine, :cpAfter, :mateAfter, :timestamp
                )
                """, new MapSqlParameterSource()
                .addValue("gameId", gameId)
                .addValue("ply", ply)
                .addValue("attempt", attemptNumber)
                .addValue("move", move)
                .addValue("state", lower(state))
                .addValue("helpLevel", lower(helpLevel))
                .addValue("label", review.label())
                .addValue("mateEvent", review.mateEvent())
                .addValue("loss", (int) Math.round(review.lossPercentagePoints() * 10))
                .addValue("before", review.whiteExpectedBefore())
                .addValue("after", review.whiteExpectedAfter())
                .addValue("bestLine", String.join(" ", review.bestLine()))
                .addValue("answerLine", String.join(" ", review.answerLine()))
                .addValue("secondLine", String.join(" ", review.secondLine()))
                .addValue("cpAfter", review.whiteCpAfter())
                .addValue("mateAfter", review.whiteMateAfter())
                .addValue("timestamp", timestamp));
        answers.forEach((step, answer) -> jdbc.update("""
                INSERT INTO training_guided_game_answer (game_id, ply, attempt_no, step, answer_text, not_sure)
                VALUES (:gameId, :ply, :attempt, :step, :text, :notSure)
                """, new MapSqlParameterSource()
                .addValue("gameId", gameId)
                .addValue("ply", ply)
                .addValue("attempt", attemptNumber)
                .addValue("step", lower(step))
                .addValue("text", answer.text() == null ? "" : answer.text())
                .addValue("notSure", answer.notSure() ? 1 : 0)));
    }

    /**
     * Takes the game back to the position before the move at {@code ply}, when the game is in
     * {@code phase} with exactly {@code plies} moves: an owner's judged move there becomes retried,
     * an opponent's review and later moves and attempts are deleted, and the unfinished game waits
     * in {@code next}. False, changing nothing, when the game has moved on.
     */
    @Override
    public boolean takeBack(
            String accountId, long gameId, int ply, GuidedGames.Phase phase, int plies, GuidedGames.Phase next) {
        MapSqlParameterSource parameters = new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("gameId", gameId)
                .addValue("ply", ply)
                .addValue("plies", plies)
                .addValue("phase", lower(phase))
                .addValue("next", lower(next));
        int changed = jdbc.update("""
                UPDATE training_guided_game SET phase = :next, result = NULL, ending = NULL
                WHERE id = :gameId AND account_id = :accountId AND phase = :phase
                  AND (SELECT COUNT(*) FROM training_guided_game_move m WHERE m.game_id = :gameId) = :plies
                """, parameters);
        if (changed != 1) {
            return false;
        }
        // Its answers go with it: they reference the attempt with ON DELETE CASCADE.
        jdbc.update("""
                DELETE FROM training_guided_game_attempt
                WHERE game_id = :gameId AND ply = :ply AND state = 'kept'
                  AND (SELECT m.by_owner FROM training_guided_game_move m
                       WHERE m.game_id = :gameId AND m.ply = :ply) = 0
                """, parameters);
        jdbc.update("""
                UPDATE training_guided_game_attempt SET state = 'retried'
                WHERE game_id = :gameId AND ply = :ply AND state = 'kept'
                """, parameters);
        jdbc.update("DELETE FROM training_guided_game_answer WHERE game_id = :gameId AND ply > :ply", parameters);
        jdbc.update("DELETE FROM training_guided_game_attempt WHERE game_id = :gameId AND ply > :ply", parameters);
        jdbc.update("DELETE FROM training_guided_game_move WHERE game_id = :gameId AND ply >= :ply", parameters);
        return true;
    }

    @Override
    public void insertMove(long gameId, int ply, String move, boolean byOwner) {
        insertMove(gameId, ply, move, byOwner, null, false);
    }

    /**
     * Stores a move; {@code reply} says how a common reply was chosen, null for any other move, and
     * {@code manual} marks an opponent move the owner chose.
     */
    @Override
    public void insertMove(
            long gameId, int ply, String move, boolean byOwner, GuidedGames.ReplyChoice reply, boolean manual) {
        jdbc.update("""
                INSERT INTO training_guided_game_move (
                    game_id, ply, move_uci, by_owner, reply_rank, reply_listed, reply_games, reply_manual)
                VALUES (:gameId, :ply, :move, :byOwner, :rank, :listed, :games, :manual)
                """, new MapSqlParameterSource()
                .addValue("gameId", gameId)
                .addValue("ply", ply)
                .addValue("move", move)
                .addValue("byOwner", byOwner ? 1 : 0)
                .addValue("rank", reply == null ? null : reply.rank())
                .addValue("listed", reply == null ? null : reply.listed())
                .addValue("games", reply == null ? null : reply.games())
                .addValue("manual", manual ? 1 : 0));
    }

    /**
     * Gives the owner {@code side} in an unfinished game with exactly {@code plies} moves, waiting in
     * {@code phase}; false, changing nothing, when the game has moved on or is finished.
     */
    @Override
    public boolean switchSide(String accountId, long gameId, int plies, GuidedGames.Side side, GuidedGames.Phase phase) {
        return jdbc.update("""
                UPDATE training_guided_game SET owner_side = :side, phase = :phase
                WHERE id = :gameId AND account_id = :accountId AND phase <> 'finished'
                  AND (SELECT COUNT(*) FROM training_guided_game_move m WHERE m.game_id = :gameId) = :plies
                """, new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("gameId", gameId)
                .addValue("plies", plies)
                .addValue("side", lower(side))
                .addValue("phase", lower(phase))) == 1;
    }

    /** Sets the opponent and Stockfish's rating; false when the game is not the account's. */
    @Override
    public boolean setOpponent(String accountId, long gameId, GuidedGames.Opponent opponent, int rating) {
        boolean common = opponent.kind() == GuidedGames.Opponent.Kind.COMMON_REPLIES;
        return jdbc.update("""
                UPDATE training_guided_game
                SET opponent = :opponent, reply_rank_from = :rankFrom, reply_rank_to = :rankTo, rating = :rating
                WHERE id = :gameId AND account_id = :accountId
                """, new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("gameId", gameId)
                .addValue("opponent", common ? "common_replies" : "stockfish")
                .addValue("rankFrom", common ? opponent.rankFrom() : null)
                .addValue("rankTo", common ? opponent.rankTo() : null)
                .addValue("rating", rating)) == 1;
    }

    /** Finishes the game; the phase must already be {@code finished}. */
    @Override
    public void finish(long gameId, GuidedGames.Result result, GuidedGames.Ending ending) {
        jdbc.update("""
                UPDATE training_guided_game SET result = :result, ending = :ending, phase = 'finished'
                WHERE id = :gameId
                """, new MapSqlParameterSource()
                .addValue("gameId", gameId)
                .addValue("result", lower(result))
                .addValue("ending", lower(ending)));
    }

    /** Ends an unfinished game as stopped; false when it is finished or not the account's. */
    @Override
    public boolean stop(String accountId, long gameId) {
        return jdbc.update("""
                UPDATE training_guided_game SET phase = 'finished', result = 'stopped', ending = 'stopped'
                WHERE id = :gameId AND account_id = :accountId AND phase <> 'finished'
                """, new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("gameId", gameId)) == 1;
    }

    @Override
    public int savedCount(String accountId) {
        Integer count = jdbc.queryForObject(
                "SELECT COUNT(*) FROM training_guided_game WHERE account_id = :accountId AND saved = 1",
                new MapSqlParameterSource("accountId", accountId), Integer.class);
        return count == null ? 0 : count;
    }

    /** Saves the game with its title; false when it is not the account's. */
    @Override
    public boolean save(String accountId, long gameId, String title, long timestamp) {
        return jdbc.update("""
                UPDATE training_guided_game
                SET saved = 1, title = :title, saved_at_ms = COALESCE(saved_at_ms, :timestamp)
                WHERE id = :gameId AND account_id = :accountId
                """, new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("gameId", gameId)
                .addValue("title", title)
                .addValue("timestamp", timestamp)) == 1;
    }

    @Override
    public int deleteAllUnsaved() {
        return jdbc.getJdbcTemplate().update("DELETE FROM training_guided_game WHERE saved = 0");
    }

    @Override
    public boolean delete(String accountId, long gameId) {
        return jdbc.update("DELETE FROM training_guided_game WHERE id = :gameId AND account_id = :accountId",
                new MapSqlParameterSource()
                        .addValue("accountId", accountId)
                        .addValue("gameId", gameId)) == 1;
    }

    @Override
    public List<GuidedGames.Summary> saved(String accountId) {
        return jdbc.query(SUMMARIES, new MapSqlParameterSource("accountId", accountId),
                (result, row) -> new GuidedGames.Summary(
                        result.getLong("id"),
                        result.getString("title"),
                        GuidedGames.Side.valueOf(upper(result.getString("owner_side"))),
                        result.getInt("rating"),
                        opponent(result),
                        result.getInt("plies"),
                        GuidedGames.Phase.valueOf(upper(result.getString("phase"))),
                        gameResult(result.getString("result")),
                        result.getInt("judged"),
                        result.getInt("inaccuracies"),
                        result.getInt("mistakes"),
                        result.getInt("blunders"),
                        result.getInt("retries"),
                        Instant.ofEpochMilli(result.getLong("saved_at_ms"))));
    }

    private static GuidedGames.Opponent opponent(ResultSet result) throws SQLException {
        return "common_replies".equals(result.getString("opponent"))
                ? GuidedGames.Opponent.commonReplies(result.getInt("reply_rank_from"), result.getInt("reply_rank_to"))
                : GuidedGames.Opponent.stockfish();
    }

    private static GuidedGames.Result gameResult(String stored) {
        return stored == null ? null : GuidedGames.Result.valueOf(upper(stored));
    }

    private static Integer nullableInt(java.sql.ResultSet result, String column) throws java.sql.SQLException {
        int value = result.getInt(column);
        return result.wasNull() ? null : value;
    }

    private static List<String> split(String line) {
        return line.isEmpty() ? List.of() : List.of(line.split(" "));
    }

    private static String lower(Enum<?> value) {
        return value.name().toLowerCase(Locale.ROOT);
    }

    private static String upper(String value) {
        return value.toUpperCase(Locale.ROOT);
    }

    private record AttemptKey(int ply, int attemptNumber) {}
}
