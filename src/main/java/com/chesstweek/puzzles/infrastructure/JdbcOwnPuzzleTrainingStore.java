package com.chesstweek.puzzles.infrastructure;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.function.Supplier;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import com.chesstweek.puzzles.api.OwnPuzzleTraining.ChangeOutcome;
import com.chesstweek.puzzles.api.PuzzleTraining.TrainingList;
import com.chesstweek.puzzles.application.OwnPuzzleTrainingStore;
import com.chesstweek.puzzles.application.PerformanceState;

/**
 * Own Puzzle training state: New, Discarded, and the Own Puzzle rows the trainer reads, plus the
 * shared attempt, list, and session state over Own Puzzle tables. Every query is scoped to the
 * account that owns the puzzles. The puzzles of an imported game are played only in that game's
 * Test mode, so no list or count here includes them (docs/specs/imported-page.md, decision 3).
 */
@Repository
public class JdbcOwnPuzzleTrainingStore implements OwnPuzzleTrainingStore {

    private static final PerformanceState.Tables TABLES = new PerformanceState.Tables(
            "training_own_puzzle_attempt",
            "training_own_puzzle_performance",
            "training_own_puzzle_session",
            "training_own_puzzle_session_item",
            "group_key",
            "AND puzzle_id NOT IN (SELECT id FROM training_own_puzzle WHERE game_source = 'import')");

    private static final String SELECT = """
            SELECT p.id, p.position_fen, p.previous_move_uci, p.solution_uci, p.label, p.phase,
                   p.opening_name, p.game_source, p.game_id, p.source_ply, p.game_played_at_ms,
                   (SELECT group_concat(t.theme || '/' || t.kind, ' ')
                    FROM training_own_puzzle_tactic t WHERE t.own_puzzle_id = p.id)
            FROM training_own_puzzle p
            """;
    private static final String UNCLASSIFIED = """
            NOT EXISTS (SELECT 1 FROM training_own_puzzle_performance s
                        WHERE s.account_id = p.account_id AND s.puzzle_id = p.id)
            """;
    private static final String DISCARDED = """
            EXISTS (SELECT 1 FROM training_own_puzzle_discard d
                    WHERE d.account_id = p.account_id AND d.puzzle_id = p.id)
            """;
    private static final String LISTED = " AND p.game_source <> 'import'";
    /** Binds the site twice: a null site matches every source game. */
    private static final String SITE = " AND (? IS NULL OR p.game_source = ?)";
    private static final String NEWEST_FIRST = " ORDER BY p.game_played_at_ms DESC, p.id DESC";

    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;
    private final TransactionTemplate readOnly;
    private final JdbcPerformanceState state;

    JdbcOwnPuzzleTrainingStore(JdbcTemplate jdbc, PlatformTransactionManager transactions) {
        this.jdbc = jdbc;
        this.transaction = new TransactionTemplate(transactions);
        this.readOnly = new TransactionTemplate(transactions);
        this.readOnly.setReadOnly(true);
        this.state = new JdbcPerformanceState(jdbc, transactions, TABLES);
    }

    @Override
    public JdbcPerformanceState state() {
        return state;
    }

    @Override
    public <T> T inTransaction(Supplier<T> work) {
        return transaction.execute(status -> work.get());
    }

    @Override
    public <T> T reading(Supplier<T> work) {
        return readOnly.execute(status -> work.get());
    }

    @Override
    public Optional<PuzzleRow> puzzle(String accountId, long id) {
        return jdbc.query(SELECT + " WHERE p.account_id = ? AND p.id = ?",
                JdbcOwnPuzzleTrainingStore::row, accountId, id).stream().findFirst();
    }

    @Override
    public boolean isNew(String accountId, long id) {
        return count(" WHERE p.account_id = ? AND p.id = ? AND " + UNCLASSIFIED
                + " AND NOT " + DISCARDED + LISTED, accountId, id) == 1;
    }

    @Override
    public Optional<Long> newestNew(String accountId, String site) {
        return newAt(accountId, site, 0);
    }

    @Override
    public Optional<Long> newAt(String accountId, String site, int index) {
        return jdbc.queryForList("SELECT p.id FROM training_own_puzzle p WHERE p.account_id = ? AND "
                + UNCLASSIFIED + " AND NOT " + DISCARDED + LISTED + SITE + NEWEST_FIRST + " LIMIT 1 OFFSET ?",
                Long.class, accountId, site, site, index).stream().findFirst();
    }

    @Override
    public int countNew(String accountId) {
        return countNew(accountId, null);
    }

    @Override
    public int countNew(String accountId, String site) {
        return count(" WHERE p.account_id = ? AND " + UNCLASSIFIED + " AND NOT " + DISCARDED + LISTED + SITE,
                accountId, site, site);
    }

    @Override
    public int countDiscarded(String accountId) {
        return count(" WHERE p.account_id = ? AND " + DISCARDED + LISTED, accountId);
    }

    @Override
    public List<PuzzleRow> newPage(String accountId, String site, int offset, int limit) {
        return jdbc.query(SELECT + " WHERE p.account_id = ? AND " + UNCLASSIFIED + " AND NOT "
                        + DISCARDED + LISTED + SITE + NEWEST_FIRST + " LIMIT ? OFFSET ?",
                JdbcOwnPuzzleTrainingStore::row, accountId, site, site, limit, offset);
    }

    @Override
    public List<PuzzleRow> discardedPage(String accountId, int offset, int limit) {
        return jdbc.query(SELECT + " WHERE p.account_id = ? AND " + DISCARDED + LISTED + NEWEST_FIRST
                        + " LIMIT ? OFFSET ?",
                JdbcOwnPuzzleTrainingStore::row, accountId, limit, offset);
    }

    @Override
    public List<PuzzleRow> kept(String accountId) {
        return jdbc.query(SELECT + " WHERE p.account_id = ? AND NOT " + DISCARDED + LISTED + NEWEST_FIRST,
                JdbcOwnPuzzleTrainingStore::row, accountId);
    }

    @Override
    public int countInList(String accountId, TrainingList list) {
        return state.count(accountId, list);
    }

    @Override
    public List<PuzzleRow> inListPage(String accountId, TrainingList list, int offset, int limit) {
        return jdbc.query(SELECT + """
                 JOIN training_own_puzzle_performance s
                   ON s.account_id = p.account_id AND s.puzzle_id = p.id AND s.list = ?
                 WHERE p.account_id = ?
                """ + LISTED + NEWEST_FIRST + " LIMIT ? OFFSET ?", JdbcOwnPuzzleTrainingStore::row,
                PerformanceState.databaseValue(list), accountId, limit, offset);
    }

    @Override
    public List<PuzzleRow> inList(String accountId, TrainingList list) {
        return jdbc.query(SELECT + """
                 JOIN training_own_puzzle_performance s
                   ON s.account_id = p.account_id AND s.puzzle_id = p.id AND s.list = ?
                 WHERE p.account_id = ?
                """ + LISTED + NEWEST_FIRST, JdbcOwnPuzzleTrainingStore::row,
                PerformanceState.databaseValue(list), accountId);
    }

    @Override
    public ChangeOutcome discard(String accountId, long id, long nowMillis) {
        return transaction.execute(status -> {
            PuzzleRow puzzle = puzzle(accountId, id).orElse(null);
            // An imported game's puzzle is in no list to discard it from.
            if (puzzle == null || puzzle.gameSource().equals("import")) {
                return ChangeOutcome.NOT_FOUND;
            }
            if (state.performance(accountId, id).isPresent()) {
                return ChangeOutcome.CLASSIFIED;
            }
            jdbc.update("""
                    INSERT INTO training_own_puzzle_discard (account_id, puzzle_id, discarded_at_ms)
                    VALUES (?, ?, ?)
                    ON CONFLICT (account_id, puzzle_id) DO NOTHING
                    """, accountId, id, nowMillis);
            state.abandonActive(accountId, id, nowMillis);
            return ChangeOutcome.DONE;
        });
    }

    @Override
    public ChangeOutcome restore(String accountId, long id) {
        return transaction.execute(status -> {
            if (puzzle(accountId, id).isEmpty()) {
                return ChangeOutcome.NOT_FOUND;
            }
            int deleted = jdbc.update("""
                    DELETE FROM training_own_puzzle_discard WHERE account_id = ? AND puzzle_id = ?
                    """, accountId, id);
            return deleted == 1 ? ChangeOutcome.DONE : ChangeOutcome.NOT_DISCARDED;
        });
    }

    private int count(String where, Object... arguments) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM training_own_puzzle p" + where,
                Integer.class, arguments);
    }

    private static PuzzleRow row(ResultSet row, int number) throws SQLException {
        return new PuzzleRow(
                row.getLong(1),
                row.getString(2),
                row.getString(3),
                List.of(row.getString(4).split(" ")),
                row.getString(5),
                row.getString(6),
                row.getString(7),
                row.getString(8),
                row.getString(9),
                row.getInt(10),
                row.getLong(11),
                tactics(row.getString(12)));
    }

    private static List<String> tactics(String value) {
        if (value == null || value.isBlank()) {
            return List.of();
        }
        List<String> tactics = new ArrayList<>(List.of(value.split(" ")));
        tactics.sort(Comparator.naturalOrder());
        return List.copyOf(tactics);
    }
}
