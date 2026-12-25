package com.chesstweek.games.infrastructure;

import com.chesstweek.games.application.GameCatalogStore;
import com.chesstweek.games.application.GameLookup;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;

import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import com.chesstweek.games.api.CatalogGame;
import com.chesstweek.games.api.GameCatalog;
import com.chesstweek.games.api.GameCatalogPage;
import com.chesstweek.games.api.GameCatalogQuery;
import com.chesstweek.games.api.GameCatalogWriteResult;
import com.chesstweek.games.api.GameRef;
import com.chesstweek.games.api.GameShortlists;

@Repository
public class JdbcGameCatalog implements GameCatalog, GameCatalogStore, GameLookup, GameShortlists {

    private static final Pattern ACCOUNT_ID = Pattern.compile("[A-Za-z0-9_-]{1,32}");
    private static final TypeReference<List<Integer>> INTEGER_LIST = new TypeReference<>() {};
    private static final String UPSERT = """
            INSERT INTO game_review_game (
                account_id, source, game_id, played_at_ms, last_move_at_ms, status,
                owner_result, owner_color, owner_rating, owner_rating_change,
                opponent_kind, opponent_user_id,
                opponent_name, opponent_rating, opponent_title, opponent_ai_level, speed,
                rated, variant, clock_initial_seconds, clock_increment_seconds, days_per_turn,
                opening_eco, opening_name, opening_ply, middlegame_ply, endgame_ply,
                moves_san, pgn, clocks_json, analysis_eligible, retrieved_at_ms
            ) VALUES (
                :accountId, :source, :gameId, :playedAt, :lastMoveAt, :status,
                :ownerResult, :ownerColor, :ownerRating, :ownerRatingChange,
                :opponentKind, :opponentUserId,
                :opponentName, :opponentRating, :opponentTitle, :opponentAiLevel, :speed,
                :rated, :variant, :clockInitial, :clockIncrement, :daysPerTurn,
                :openingEco, :openingName, :openingPly, :middlegamePly, :endgamePly,
                :movesSan, :pgn, :clocksJson, :analysisEligible, :retrievedAt
            )
            ON CONFLICT (account_id, source, game_id) DO UPDATE SET
                played_at_ms = excluded.played_at_ms,
                last_move_at_ms = excluded.last_move_at_ms,
                status = excluded.status,
                owner_result = excluded.owner_result,
                owner_color = excluded.owner_color,
                owner_rating = excluded.owner_rating,
                owner_rating_change = excluded.owner_rating_change,
                opponent_kind = excluded.opponent_kind,
                opponent_user_id = excluded.opponent_user_id,
                opponent_name = excluded.opponent_name,
                opponent_rating = excluded.opponent_rating,
                opponent_title = excluded.opponent_title,
                opponent_ai_level = excluded.opponent_ai_level,
                speed = excluded.speed,
                rated = excluded.rated,
                variant = excluded.variant,
                clock_initial_seconds = excluded.clock_initial_seconds,
                clock_increment_seconds = excluded.clock_increment_seconds,
                days_per_turn = excluded.days_per_turn,
                opening_eco = excluded.opening_eco,
                opening_name = excluded.opening_name,
                opening_ply = excluded.opening_ply,
                middlegame_ply = excluded.middlegame_ply,
                endgame_ply = excluded.endgame_ply,
                moves_san = excluded.moves_san,
                pgn = excluded.pgn,
                clocks_json = excluded.clocks_json,
                analysis_eligible = excluded.analysis_eligible,
                retrieved_at_ms = excluded.retrieved_at_ms
            """;
    private static final String FIND_BY_ACCOUNT = """
            SELECT *
            FROM game_review_game
            WHERE account_id = :accountId
            """;
    /** Any stored analysis of a catalog row's game, for its own account. */
    private static final String ANALYSIS_OF_GAME = """
            SELECT 1 FROM game_review_analysis_version v
            WHERE v.account_id = game_review_game.account_id
              AND v.source = game_review_game.source
              AND v.game_id = game_review_game.game_id""";
    /** A catalog row's game among its own account's favorites. */
    private static final String FAVORITE_OF_GAME = """
            SELECT 1 FROM game_review_favorite f
            WHERE f.account_id = game_review_game.account_id
              AND f.source = game_review_game.source
              AND f.game_id = game_review_game.game_id""";
    private static final String COUNT_BY_ACCOUNT = """
            SELECT COUNT(*)
            FROM game_review_game
            WHERE account_id = :accountId
            """;
    private static final String FIND_EXISTING_BY_IDS = """
            SELECT *
            FROM game_review_game
            WHERE account_id = :accountId
              AND source = :source
              AND game_id IN (:gameIds)
            """;
    private static final String FIND_ONE = """
            SELECT *
            FROM game_review_game
            WHERE account_id = :accountId AND source = :source AND game_id = :gameId
            """;
    private static final String NEWEST_FIRST =
            " ORDER BY played_at_ms DESC, source, game_id LIMIT :limit OFFSET :offset";
    private static final String OLDEST_FIRST =
            " ORDER BY played_at_ms ASC, source, game_id LIMIT :limit OFFSET :offset";

    private final NamedParameterJdbcTemplate namedJdbc;
    private final ObjectMapper objectMapper;

    public JdbcGameCatalog(JdbcTemplate jdbc) {
        this.namedJdbc = new NamedParameterJdbcTemplate(jdbc);
        this.objectMapper = JsonMapper.builder().build();
    }

    @Override
    public Optional<Instant> latestEndedAt(String accountId, GameRef.Source source) {
        requireAccountId(accountId);
        Long latest = namedJdbc.queryForObject("""
                SELECT MAX(last_move_at_ms)
                FROM (SELECT account_id, source, last_move_at_ms FROM game_review_game
                      UNION ALL
                      SELECT account_id, source, last_move_at_ms FROM game_review_deleted_game)
                WHERE account_id = :accountId AND source = :source
                """, new MapSqlParameterSource("accountId", accountId)
                        .addValue("source", source.value()), Long.class);
        return Optional.ofNullable(latest).map(Instant::ofEpochMilli);
    }

    @Override
    @Transactional
    public GameCatalogWriteResult save(
            String accountId, List<CatalogGame> retrieved, Instant retrievedAt) {
        requireAccountId(accountId);
        Set<GameRef> deleted = deleted(accountId);
        List<CatalogGame> games = retrieved.stream().filter(game -> !deleted.contains(game.ref())).toList();
        if (games.isEmpty()) {
            return new GameCatalogWriteResult(0, 0, 0);
        }
        Map<GameRef, CatalogGame> existing = new HashMap<>();
        Map<GameRef.Source, List<String>> idsBySource = new EnumMap<>(GameRef.Source.class);
        for (CatalogGame game : games) {
            idsBySource.computeIfAbsent(game.ref().source(), ignored -> new ArrayList<>())
                    .add(game.ref().id());
        }
        for (var entry : idsBySource.entrySet()) {
            var existingParameters = new MapSqlParameterSource()
                    .addValue("accountId", accountId)
                    .addValue("source", entry.getKey().value())
                    .addValue("gameIds", entry.getValue());
            for (CatalogGame stored : namedJdbc.query(
                    FIND_EXISTING_BY_IDS, existingParameters, this::mapGame)) {
                existing.put(stored.ref(), stored);
            }
        }
        int created = 0;
        int updated = 0;
        int unchanged = 0;
        for (CatalogGame game : games) {
            CatalogGame stored = existing.get(game.ref());
            if (stored == null) {
                created += 1;
            } else if (stored.equals(game)) {
                unchanged += 1;
            } else {
                updated += 1;
            }
            namedJdbc.update(UPSERT, parameters(accountId, game, retrievedAt));
            existing.put(game.ref(), game);
        }
        return new GameCatalogWriteResult(created, updated, unchanged);
    }

    /** The games the owner deleted, which a retrieval must not bring back. */
    private Set<GameRef> deleted(String accountId) {
        return Set.copyOf(namedJdbc.query("""
                SELECT source, game_id FROM game_review_deleted_game WHERE account_id = :accountId
                """, new MapSqlParameterSource("accountId", accountId), (row, number) -> new GameRef(
                        GameRef.Source.fromValue(row.getString("source")).orElseThrow(), row.getString("game_id"))));
    }

    @Override
    public Optional<CatalogGame> find(String accountId, GameRef game) {
        requireAccountId(accountId);
        if (game == null) {
            return Optional.empty();
        }
        return namedJdbc.query(FIND_ONE, new MapSqlParameterSource()
                        .addValue("accountId", accountId)
                        .addValue("source", game.source().value())
                        .addValue("gameId", game.id()), this::mapGame)
                .stream()
                .findFirst();
    }

    @Override
    public GameCatalogPage games(String accountId, GameCatalogQuery query) {
        requireAccountId(accountId);
        var parameters = new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("limit", query.limit())
                .addValue("offset", query.offset());
        var filters = new StringBuilder();
        if (query.result() != null) {
            filters.append(" AND owner_result = :result");
            parameters.addValue("result", query.result().value());
        }
        if (query.color() != null) {
            filters.append(" AND owner_color = :color");
            parameters.addValue("color", query.color().value());
        }
        if (query.opening() != null) {
            filters.append(" AND (opening_eco = :opening COLLATE NOCASE"
                    + " OR opening_name LIKE :openingPattern ESCAPE '\\' COLLATE NOCASE)");
            parameters.addValue("opening", query.opening());
            parameters.addValue("openingPattern", "%" + likePattern(query.opening()) + "%");
        }
        if (query.opponentType() != null) {
            switch (query.opponentType()) {
                case HUMAN -> {
                    filters.append(" AND opponent_kind = :opponentKind"
                            + " AND (opponent_title IS NULL OR opponent_title <> :botTitle)");
                    parameters.addValue("opponentKind", CatalogGame.OpponentKind.USER.value());
                    parameters.addValue("botTitle", "BOT");
                }
                case BOT -> {
                    filters.append(" AND opponent_kind = :opponentKind"
                            + " AND opponent_title = :botTitle");
                    parameters.addValue("opponentKind", CatalogGame.OpponentKind.USER.value());
                    parameters.addValue("botTitle", "BOT");
                }
                case LICHESS_AI -> {
                    filters.append(" AND opponent_kind = :opponentKind");
                    parameters.addValue("opponentKind", CatalogGame.OpponentKind.AI.value());
                }
                case ANONYMOUS -> {
                    filters.append(" AND opponent_kind = :opponentKind");
                    parameters.addValue(
                            "opponentKind", CatalogGame.OpponentKind.ANONYMOUS.value());
                }
            }
        }
        if (query.speed() != null) {
            filters.append(" AND speed = :speed");
            parameters.addValue("speed", query.speed().value());
        }
        if (query.playedFrom() != null) {
            filters.append(" AND played_at_ms >= :playedFrom");
            parameters.addValue(
                    "playedFrom",
                    query.playedFrom().atStartOfDay().toInstant(ZoneOffset.UTC).toEpochMilli());
        }
        if (query.playedTo() != null) {
            filters.append(" AND played_at_ms < :playedBefore");
            parameters.addValue(
                    "playedBefore",
                    query.playedTo().plusDays(1)
                            .atStartOfDay().toInstant(ZoneOffset.UTC).toEpochMilli());
        }
        if (query.variant() != null) {
            filters.append(" AND variant = :variant");
            parameters.addValue("variant", query.variant().value());
        }
        if (query.source() == null) {
            filters.append(" AND source <> 'import'");
        } else {
            filters.append(" AND source = :source");
            parameters.addValue("source", query.source().value());
        }
        if (query.analysisState() != null) {
            filters.append(" AND analysis_eligible = :analysisEligible");
            parameters.addValue(
                    "analysisEligible",
                    query.analysisState() == GameCatalogQuery.AnalysisState.CATALOG_ONLY ? 0 : 1);
            switch (query.analysisState()) {
                case ANALYZED -> filters.append(" AND EXISTS (" + ANALYSIS_OF_GAME + ")");
                case NOT_ANALYZED -> filters.append(" AND NOT EXISTS (" + ANALYSIS_OF_GAME + ")");
                case ELIGIBLE, CATALOG_ONLY -> { }
            }
        }
        if (query.favoritesOnly()) {
            filters.append(" AND EXISTS (" + FAVORITE_OF_GAME + ")");
        }
        String order = query.sort() == GameCatalogQuery.Sort.OLDEST
                ? OLDEST_FIRST
                : NEWEST_FIRST;
        List<CatalogGame> games = namedJdbc.query(
                FIND_BY_ACCOUNT + filters + order,
                parameters,
                this::mapGame);
        int total = namedJdbc.queryForObject(
                COUNT_BY_ACCOUNT + filters,
                parameters,
                Integer.class);
        return new GameCatalogPage(games, total);
    }

    private static String likePattern(String value) {
        return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }

    private MapSqlParameterSource parameters(
            String accountId, CatalogGame game, Instant retrievedAt) {
        CatalogGame.Opponent opponent = game.opponent();
        CatalogGame.TimeControl time = game.timeControl();
        CatalogGame.Opening opening = game.opening();
        CatalogGame.PhaseDivision phase = game.phaseDivision();
        return new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("source", game.ref().source().value())
                .addValue("gameId", game.ref().id())
                .addValue("playedAt", game.playedAt().toEpochMilli())
                .addValue("lastMoveAt", game.lastMoveAt().toEpochMilli())
                .addValue("status", game.status().value())
                .addValue("ownerResult", game.ownerResult().value())
                .addValue("ownerColor", game.ownerColor().value())
                .addValue("ownerRating", game.ownerRating())
                .addValue("ownerRatingChange", game.ownerRatingChange())
                .addValue("opponentKind", opponent.kind().value())
                .addValue("opponentUserId", opponent.userId())
                .addValue("opponentName", opponent.name())
                .addValue("opponentRating", opponent.rating())
                .addValue("opponentTitle", opponent.title())
                .addValue("opponentAiLevel", opponent.aiLevel())
                .addValue("speed", game.speed().value())
                .addValue("rated", game.rated() ? 1 : 0)
                .addValue("variant", game.variant().value())
                .addValue("clockInitial", time == null ? null : time.initialSeconds())
                .addValue("clockIncrement", time == null ? null : time.incrementSeconds())
                .addValue("daysPerTurn", time == null ? null : time.daysPerTurn())
                .addValue("openingEco", opening == null ? null : opening.eco())
                .addValue("openingName", opening == null ? null : opening.name())
                .addValue("openingPly", opening == null ? null : opening.ply())
                .addValue("middlegamePly", phase == null ? null : phase.middlePly())
                .addValue("endgamePly", phase == null ? null : phase.endPly())
                .addValue("movesSan", game.movesSan())
                .addValue("pgn", game.pgn())
                .addValue("clocksJson", objectMapper.writeValueAsString(game.clocks()))
                .addValue("analysisEligible", game.analysisEligible() ? 1 : 0)
                .addValue("retrievedAt", retrievedAt.toEpochMilli());
    }

    private CatalogGame mapGame(ResultSet result, int rowNumber) throws SQLException {
        CatalogGame.TimeControl time = timeControl(result);
        CatalogGame.Opening opening = opening(result);
        CatalogGame.PhaseDivision phase = phaseDivision(result);
        return new CatalogGame(
                new GameRef(
                        GameRef.Source.fromValue(result.getString("source")).orElseThrow(),
                        result.getString("game_id")),
                Instant.ofEpochMilli(result.getLong("played_at_ms")),
                Instant.ofEpochMilli(result.getLong("last_move_at_ms")),
                CatalogGame.Status.fromValue(result.getString("status")),
                CatalogGame.Result.fromValue(result.getString("owner_result")),
                CatalogGame.Color.fromValue(result.getString("owner_color")),
                nullableInteger(result, "owner_rating"),
                nullableInteger(result, "owner_rating_change"),
                new CatalogGame.Opponent(
                        CatalogGame.OpponentKind.fromValue(result.getString("opponent_kind")),
                        result.getString("opponent_user_id"),
                        result.getString("opponent_name"),
                        nullableInteger(result, "opponent_rating"),
                        result.getString("opponent_title"),
                        nullableInteger(result, "opponent_ai_level")),
                CatalogGame.Speed.fromValue(result.getString("speed")),
                result.getInt("rated") == 1,
                CatalogGame.Variant.fromValue(result.getString("variant")),
                time,
                opening,
                phase,
                result.getString("moves_san"),
                result.getString("pgn"),
                objectMapper.readValue(result.getString("clocks_json"), INTEGER_LIST),
                result.getInt("analysis_eligible") == 1);
    }

    @Override
    @Transactional
    public StarOutcome star(String accountId, GameRef game) {
        requireAccountId(accountId);
        if (game == null || game.source() == GameRef.Source.IMPORT || find(accountId, game).isEmpty()) {
            return StarOutcome.NOT_FOUND;
        }
        MapSqlParameterSource parameters = favoriteParameters(accountId, game)
                .addValue("starredAt", System.currentTimeMillis());
        Integer starred = namedJdbc.queryForObject("""
                SELECT COUNT(*) FROM game_review_favorite
                WHERE account_id = :accountId AND source = :source AND game_id = :gameId
                """, parameters, Integer.class);
        if (starred != null && starred > 0) {
            return StarOutcome.STARRED;
        }
        Integer count = namedJdbc.queryForObject(
                "SELECT COUNT(*) FROM game_review_favorite WHERE account_id = :accountId", parameters, Integer.class);
        if (count != null && count >= MAX_FAVORITES) {
            return StarOutcome.FULL;
        }
        namedJdbc.update("""
                INSERT INTO game_review_favorite (account_id, source, game_id, starred_at_ms)
                VALUES (:accountId, :source, :gameId, :starredAt)
                """, parameters);
        return StarOutcome.STARRED;
    }

    @Override
    @Transactional
    public boolean unstar(String accountId, GameRef game) {
        requireAccountId(accountId);
        return namedJdbc.update("""
                DELETE FROM game_review_favorite
                WHERE account_id = :accountId AND source = :source AND game_id = :gameId
                """, favoriteParameters(accountId, game)) == 1;
    }

    @Override
    public List<CatalogGame> favorites(String accountId) {
        requireAccountId(accountId);
        return namedJdbc.query("""
                SELECT g.*
                FROM game_review_game g
                JOIN game_review_favorite f
                  ON f.account_id = g.account_id AND f.source = g.source AND f.game_id = g.game_id
                WHERE g.account_id = :accountId
                ORDER BY f.starred_at_ms DESC, g.source, g.game_id
                """, new MapSqlParameterSource("accountId", accountId), this::mapGame);
    }

    @Override
    public List<CatalogGame> recentlyAnalyzed(String accountId) {
        requireAccountId(accountId);
        return namedJdbc.query("""
                SELECT g.*
                FROM game_review_game g
                JOIN (SELECT source, game_id, MAX(completed_at_ms) AS analyzed_at_ms
                      FROM game_review_analysis_version
                      WHERE account_id = :accountId AND side = 'owner'
                      GROUP BY source, game_id) v
                  ON v.source = g.source AND v.game_id = g.game_id
                WHERE g.account_id = :accountId AND g.source <> 'import'
                ORDER BY v.analyzed_at_ms DESC, g.played_at_ms DESC, g.source, g.game_id
                LIMIT :limit
                """, new MapSqlParameterSource("accountId", accountId).addValue("limit", RECENTLY_ANALYZED),
                this::mapGame);
    }

    private static MapSqlParameterSource favoriteParameters(String accountId, GameRef game) {
        return new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("source", game.source().value())
                .addValue("gameId", game.id());
    }

    private static CatalogGame.TimeControl timeControl(ResultSet result) throws SQLException {
        Integer initial = nullableInteger(result, "clock_initial_seconds");
        Integer increment = nullableInteger(result, "clock_increment_seconds");
        Integer days = nullableInteger(result, "days_per_turn");
        return initial == null && increment == null && days == null
                ? null
                : new CatalogGame.TimeControl(initial, increment, days);
    }

    private static CatalogGame.Opening opening(ResultSet result) throws SQLException {
        String eco = result.getString("opening_eco");
        return eco == null
                ? null
                : new CatalogGame.Opening(
                        eco,
                        result.getString("opening_name"),
                        nullableInteger(result, "opening_ply"));
    }

    private static CatalogGame.PhaseDivision phaseDivision(ResultSet result) throws SQLException {
        Integer middle = nullableInteger(result, "middlegame_ply");
        Integer end = nullableInteger(result, "endgame_ply");
        return middle == null && end == null ? null : new CatalogGame.PhaseDivision(middle, end);
    }

    private static Integer nullableInteger(ResultSet result, String column) throws SQLException {
        int value = result.getInt(column);
        return result.wasNull() ? null : value;
    }

    private static void requireAccountId(String accountId) {
        if (accountId == null || !ACCOUNT_ID.matcher(accountId).matches()) {
            throw new IllegalArgumentException("Invalid account id");
        }
    }
}
