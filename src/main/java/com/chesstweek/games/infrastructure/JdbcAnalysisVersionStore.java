package com.chesstweek.games.infrastructure;

import com.chesstweek.games.application.AnalysisVersionReader;
import com.chesstweek.games.application.AnalysisVersionStore;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import com.chesstweek.games.api.GameAnalysisSummaries;
import com.chesstweek.games.api.GameRef;
import com.chesstweek.games.application.Evaluation;
import com.chesstweek.games.application.MoveRules;
import com.chesstweek.games.application.Score;
import com.chesstweek.games.application.TwoPassAnalysis;

@Repository
public class JdbcAnalysisVersionStore
        implements AnalysisVersionStore, AnalysisVersionReader, GameAnalysisSummaries {

    private static final String NEWEST_VERSION = """
            SELECT v.*, p.engine_name,
                   COALESCE(v.quick_nodes, p.quick_nodes) AS used_quick_nodes,
                   COALESCE(v.deep_nodes, p.deep_nodes) AS used_deep_nodes,
                   v.profile_id = (SELECT MAX(q.id) FROM game_review_engine_profile q
                                   WHERE (q.engine_name LIKE '% WASM') = (p.engine_name LIKE '% WASM'))
                       AS current_profile
            FROM game_review_analysis_version v
            JOIN game_review_engine_profile p ON p.id = v.profile_id
            WHERE v.account_id = :accountId
              AND v.source = :source
              AND v.game_id = :gameId
              AND v.side = :side
            ORDER BY v.id DESC
            LIMIT 1
            """;
    private static final String VERSION_MOVES = """
            SELECT *
            FROM game_review_analysis_move
            WHERE version_id = :versionId
            ORDER BY ply
            """;
    private static final int MAX_STORED_LINES = 3;
    private static final int MAX_STORED_PV = 64;
    private static final Pattern UCI_MOVE = Pattern.compile("[a-h][1-8][a-h][1-8][qrbn]?");

    private static final Pattern ACCOUNT_ID = Pattern.compile("[A-Za-z0-9_-]{1,32}");
    private static final String LATEST_BY_SIDE = """
            SELECT v.game_id, v.side, v.id, v.completed_at_ms, v.move_count,
                   v.inaccuracies, v.mistakes, v.blunders,
                   v.profile_id = (SELECT MAX(q.id) FROM game_review_engine_profile q
                                   WHERE (q.engine_name LIKE '% WASM') = (p.engine_name LIKE '% WASM'))
                       AS current_profile
            FROM game_review_analysis_version v
            JOIN game_review_engine_profile p ON p.id = v.profile_id
            WHERE v.account_id = :accountId
              AND v.source = :source
              AND v.game_id IN (:gameIds)
              AND v.id = (
                  SELECT MAX(w.id)
                  FROM game_review_analysis_version w
                  WHERE w.account_id = v.account_id
                    AND w.source = v.source
                    AND w.game_id = v.game_id
                    AND w.side = v.side
              )
            """;

    private static final String INSERT_VERSION = """
            INSERT INTO game_review_analysis_version (
                account_id, source, game_id, side, requested_perspective, analyzed_color, profile_id, rules_version,
                phase_source, middlegame_start, endgame_start, move_count, deep_move_count,
                inaccuracies, mistakes, blunders, total_loss, started_at_ms, completed_at_ms,
                quick_nodes, deep_nodes
            ) VALUES (
                :accountId, :source, :gameId, :side, :perspective, :color, :profileId, :rulesVersion,
                :phaseSource, :middlegameStart, :endgameStart, :moveCount, :deepMoveCount,
                :inaccuracies, :mistakes, :blunders, :totalLoss, :startedAt, :completedAt,
                :quickNodes, :deepNodes
            )
            """;
    private static final String INSERT_MOVE = """
            INSERT INTO game_review_analysis_move (
                version_id, ply, san, uci, fen_before, phase, pass, label, mate_event,
                played_best, best_move, expected_before, expected_after, loss, after_terminal,
                before_lines_json, after_lines_json
            ) VALUES (
                :versionId, :ply, :san, :uci, :fenBefore, :phase, :pass, :label, :mateEvent,
                :playedBest, :bestMove, :expectedBefore, :expectedAfter, :loss, :afterTerminal,
                :beforeLines, :afterLines
            )
            """;

    private final NamedParameterJdbcTemplate namedJdbc;
    private final ObjectMapper objectMapper = JsonMapper.builder().build();

    public JdbcAnalysisVersionStore(JdbcTemplate jdbc) {
        this.namedJdbc = new NamedParameterJdbcTemplate(jdbc);
    }

    @Override
    @Transactional
    public List<Long> saveAll(List<NewVersion> versions) {
        var ids = new ArrayList<Long>(versions.size());
        for (NewVersion version : versions) {
            ids.add(saveVersion(version));
        }
        return List.copyOf(ids);
    }

    private long saveVersion(NewVersion version) {
        List<TwoPassAnalysis.MoveFinding> findings = version.findings();
        var keys = new GeneratedKeyHolder();
        namedJdbc.update(INSERT_VERSION, new MapSqlParameterSource()
                .addValue("accountId", version.accountId())
                .addValue("source", version.game().source().value())
                .addValue("gameId", version.game().id())
                .addValue("side", lower(version.side()))
                .addValue("perspective", lower(version.requestedPerspective()))
                .addValue("color", version.analyzedColor().value())
                .addValue("profileId", version.profileId())
                .addValue("rulesVersion", version.rulesVersion())
                .addValue("phaseSource", lower(version.phases().source()))
                .addValue("middlegameStart", version.phases().middlegameStart())
                .addValue("endgameStart", version.phases().endgameStart())
                .addValue("moveCount", findings.size())
                .addValue("deepMoveCount", count(findings, f -> f.pass() == TwoPassAnalysis.Pass.DEEP))
                .addValue("inaccuracies", labelled(findings, MoveRules.Label.INACCURACY))
                .addValue("mistakes", labelled(findings, MoveRules.Label.MISTAKE))
                .addValue("blunders", labelled(findings, MoveRules.Label.BLUNDER))
                .addValue("totalLoss", findings.stream().mapToInt(f -> f.verdict().loss()).sum())
                .addValue("startedAt", version.startedAt().toEpochMilli())
                .addValue("completedAt", version.completedAt().toEpochMilli())
                .addValue("quickNodes", version.budget().quickNodes())
                .addValue("deepNodes", version.budget().deepNodes()),
                keys,
                new String[] {"id"});
        long versionId = keys.getKey().longValue();
        var moves = new MapSqlParameterSource[findings.size()];
        for (int i = 0; i < findings.size(); i++) {
            moves[i] = move(versionId, findings.get(i));
        }
        namedJdbc.batchUpdate(INSERT_MOVE, moves);
        return versionId;
    }

    @Override
    public Optional<StoredVersion> newest(String accountId, GameRef game, Side side) {
        if (accountId == null || !ACCOUNT_ID.matcher(accountId).matches() || game == null) {
            throw new IllegalArgumentException("Invalid analysis version request");
        }
        return namedJdbc.query(NEWEST_VERSION, new MapSqlParameterSource()
                        .addValue("accountId", accountId)
                        .addValue("source", game.source().value())
                        .addValue("gameId", game.id())
                        .addValue("side", lower(side)),
                (row, rowNumber) -> {
                    int endgame = row.getInt("endgame_start");
                    Integer endgameStart = row.wasNull() ? null : endgame;
                    return new StoredVersion(
                            row.getLong("id"),
                            side,
                            row.getString("analyzed_color"),
                            row.getString("phase_source"),
                            row.getInt("middlegame_start"),
                            endgameStart,
                            Instant.ofEpochMilli(row.getLong("completed_at_ms")),
                            row.getInt("current_profile") == 1,
                            row.getString("engine_name"),
                            row.getLong("used_quick_nodes"),
                            row.getLong("used_deep_nodes"),
                            row.getInt("move_count"),
                            row.getInt("inaccuracies"),
                            row.getInt("mistakes"),
                            row.getInt("blunders"));
                })
                .stream()
                .findFirst();
    }

    @Override
    public List<StoredMove> moves(long versionId) {
        return namedJdbc.query(VERSION_MOVES, new MapSqlParameterSource("versionId", versionId),
                (row, rowNumber) -> new StoredMove(
                        row.getInt("ply"),
                        row.getString("san"),
                        row.getString("uci"),
                        row.getString("fen_before"),
                        row.getString("phase"),
                        row.getString("pass"),
                        row.getString("label"),
                        row.getString("mate_event"),
                        row.getInt("played_best") == 1,
                        row.getString("best_move"),
                        row.getInt("expected_before"),
                        row.getInt("expected_after"),
                        row.getInt("loss"),
                        row.getString("after_terminal"),
                        readLines(row.getString("before_lines_json"), true),
                        readLines(row.getString("after_lines_json"), false)));
    }

    /**
     * Stored JSON is our own output, but it is still re-validated before it leaves the store:
     * 1–3 lines, exactly one bounded centipawn or mate score, WDL that sums to 1000, and a UCI
     * variation of 1–64 moves. Anything else is reported as {@link IllegalStateException}.
     */
    private List<StoredLine> readLines(String json, boolean required) {
        if (json == null) {
            if (required) {
                throw invalidLines();
            }
            return List.of();
        }
        JsonNode root;
        try {
            root = objectMapper.readTree(json);
        } catch (RuntimeException exception) {
            throw invalidLines();
        }
        if (root == null || !root.isArray() || root.isEmpty() || root.size() > MAX_STORED_LINES) {
            throw invalidLines();
        }
        var lines = new ArrayList<StoredLine>();
        for (JsonNode node : root) {
            JsonNode cp = node.get("cp");
            JsonNode mate = node.get("mate");
            JsonNode wdl = node.get("wdl");
            JsonNode pv = node.get("pv");
            boolean hasCp = cp != null && !cp.isNull();
            boolean hasMate = mate != null && !mate.isNull();
            if (!node.isObject() || !isUci(node.get("move")) || hasCp == hasMate
                    || (hasCp && !isInt(cp, -100_000, 100_000))
                    || (hasMate && (!isInt(mate, -1_000, 1_000) || mate.asInt() == 0))
                    || wdl == null || !wdl.isArray() || wdl.size() != 3
                    || !isInt(wdl.get(0), 0, 1_000) || !isInt(wdl.get(1), 0, 1_000)
                    || !isInt(wdl.get(2), 0, 1_000)
                    || wdl.get(0).asInt() + wdl.get(1).asInt() + wdl.get(2).asInt() != 1_000
                    || pv == null || !pv.isArray() || pv.isEmpty() || pv.size() > MAX_STORED_PV) {
                throw invalidLines();
            }
            var moves = new ArrayList<String>();
            for (JsonNode move : pv) {
                if (!isUci(move)) {
                    throw invalidLines();
                }
                moves.add(move.asString());
            }
            if (!moves.getFirst().equals(node.get("move").asString())) {
                throw invalidLines();
            }
            lines.add(new StoredLine(
                    node.get("move").asString(),
                    hasCp ? cp.asInt() : null,
                    hasMate ? mate.asInt() : null,
                    wdl.get(0).asInt(),
                    wdl.get(1).asInt(),
                    wdl.get(2).asInt(),
                    List.copyOf(moves)));
        }
        return List.copyOf(lines);
    }

    private static boolean isUci(JsonNode node) {
        return node != null && node.isString() && UCI_MOVE.matcher(node.asString()).matches();
    }

    private static boolean isInt(JsonNode node, int min, int max) {
        return node != null && node.isInt() && node.asInt() >= min && node.asInt() <= max;
    }

    private static IllegalStateException invalidLines() {
        return new IllegalStateException("Stored engine lines are invalid");
    }

    @Override
    public Map<GameRef, Summary> latest(String accountId, Collection<GameRef> games) {
        if (accountId == null || !ACCOUNT_ID.matcher(accountId).matches()
                || games.size() > MAX_GAMES
                || !games.stream().allMatch(Objects::nonNull)) {
            throw new IllegalArgumentException("Invalid analysis summary request");
        }
        if (games.isEmpty()) {
            return Map.of();
        }
        var owner = new HashMap<GameRef, Version>();
        var opponent = new HashMap<GameRef, Version>();
        Map<GameRef.Source, List<String>> idsBySource = new EnumMap<>(GameRef.Source.class);
        for (GameRef game : games) {
            idsBySource.computeIfAbsent(game.source(), ignored -> new ArrayList<>()).add(game.id());
        }
        for (var entry : idsBySource.entrySet()) {
            GameRef.Source source = entry.getKey();
            namedJdbc.query(LATEST_BY_SIDE, new MapSqlParameterSource()
                        .addValue("accountId", accountId)
                        .addValue("source", source.value())
                        .addValue("gameIds", entry.getValue()),
                row -> {
                    var version = new Version(
                            row.getLong("id"),
                            Instant.ofEpochMilli(row.getLong("completed_at_ms")),
                            row.getInt("current_profile") == 1,
                            row.getInt("move_count"),
                            row.getInt("inaccuracies"),
                            row.getInt("mistakes"),
                            row.getInt("blunders"));
                    GameRef game = new GameRef(source, row.getString("game_id"));
                    if ("owner".equals(row.getString("side"))) {
                        owner.put(game, version);
                    } else {
                        opponent.put(game, version);
                    }
                });
        }
        Set<GameRef> solved = solved(accountId, idsBySource);
        var summaries = new HashMap<GameRef, Summary>();
        for (GameRef game : games) {
            Version mine = owner.get(game);
            Version theirs = opponent.get(game);
            if (mine != null || theirs != null) {
                summaries.put(game, new Summary(mine, theirs, solved.contains(game)));
            }
        }
        return Map.copyOf(summaries);
    }

    /** Which of the games carry the mark of a passed Test mode run. */
    private Set<GameRef> solved(String accountId, Map<GameRef.Source, List<String>> idsBySource) {
        var solved = new HashSet<GameRef>();
        idsBySource.forEach((source, ids) -> namedJdbc.queryForList("""
                SELECT game_id FROM game_review_solved_game
                WHERE account_id = :accountId AND source = :source AND game_id IN (:gameIds)
                """, new MapSqlParameterSource()
                        .addValue("accountId", accountId)
                        .addValue("source", source.value())
                        .addValue("gameIds", ids), String.class)
                .forEach(id -> solved.add(new GameRef(source, id))));
        return solved;
    }

    private MapSqlParameterSource move(long versionId, TwoPassAnalysis.MoveFinding finding) {
        MoveRules.Verdict verdict = finding.verdict();
        String afterLines = null;
        String afterTerminal = "none";
        switch (finding.after()) {
            case MoveRules.After.Searched searched -> afterLines = lines(searched.evaluation());
            case MoveRules.After.Finished finished -> afterTerminal = lower(finished.terminal());
        }
        return new MapSqlParameterSource()
                .addValue("versionId", versionId)
                .addValue("ply", finding.move().ply())
                .addValue("san", finding.move().san())
                .addValue("uci", finding.move().uci())
                .addValue("fenBefore", finding.fenBefore())
                .addValue("phase", lower(finding.phase()))
                .addValue("pass", lower(finding.pass()))
                .addValue("label", lower(verdict.label()))
                .addValue("mateEvent", lower(verdict.mateEvent()))
                .addValue("playedBest", verdict.playedBest() ? 1 : 0)
                .addValue("bestMove", finding.before().best().move())
                .addValue("expectedBefore", verdict.before().halfPermille())
                .addValue("expectedAfter", verdict.after().halfPermille())
                .addValue("loss", verdict.loss())
                .addValue("afterTerminal", afterTerminal)
                .addValue("beforeLines", lines(finding.before()))
                .addValue("afterLines", afterLines);
    }

    private String lines(Evaluation evaluation) {
        var lines = new ArrayList<Map<String, Object>>();
        for (Evaluation.Line line : evaluation.lines()) {
            var json = new LinkedHashMap<String, Object>();
            json.put("move", line.move());
            switch (line.score()) {
                case Score.Centipawns centipawns -> json.put("cp", centipawns.value());
                case Score.Mate mate -> json.put("mate", mate.moves());
            }
            json.put("wdl", List.of(line.wdl().win(), line.wdl().draw(), line.wdl().loss()));
            json.put("pv", line.pv());
            lines.add(json);
        }
        return objectMapper.writeValueAsString(lines);
    }

    private static int labelled(List<TwoPassAnalysis.MoveFinding> findings, MoveRules.Label label) {
        return count(findings, finding -> finding.verdict().label() == label);
    }

    private static int count(
            List<TwoPassAnalysis.MoveFinding> findings,
            java.util.function.Predicate<TwoPassAnalysis.MoveFinding> matches) {
        return (int) findings.stream().filter(matches).count();
    }

    private static String lower(Enum<?> value) {
        return value.name().toLowerCase(Locale.ROOT);
    }
}
