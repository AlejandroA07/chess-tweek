package com.chesstweek.puzzles.infrastructure;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.function.Supplier;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import com.chesstweek.games.api.GameRef;
import com.chesstweek.puzzles.application.GameRunStore;

@Repository
public class JdbcGameRunStore implements GameRunStore {

    private static final String KEPT = """
            NOT EXISTS (SELECT 1 FROM training_own_puzzle_discard d
                        WHERE d.account_id = p.account_id AND d.puzzle_id = p.id)""";

    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;

    JdbcGameRunStore(JdbcTemplate jdbc, PlatformTransactionManager transactions) {
        this.jdbc = jdbc;
        this.transaction = new TransactionTemplate(transactions);
    }

    @Override
    public <T> T inTransaction(Supplier<T> work) {
        return transaction.execute(status -> work.get());
    }

    @Override
    public boolean hasPuzzles(String accountId, GameRef game) {
        return jdbc.queryForObject("""
                SELECT COUNT(*) FROM training_own_puzzle
                WHERE account_id = ? AND game_source = ? AND game_id = ?
                """, Integer.class, accountId, game.source().value(), game.id()) > 0;
    }

    @Override
    public List<Long> puzzles(String accountId, GameRef game) {
        return jdbc.queryForList("""
                SELECT p.id FROM training_own_puzzle p
                WHERE p.account_id = ? AND p.game_source = ? AND p.game_id = ? AND\s""" + KEPT
                + " ORDER BY p.source_ply", Long.class, accountId, game.source().value(), game.id());
    }

    @Override
    public long start(String accountId, GameRef game, List<Long> puzzles, long nowMillis) {
        return inTransaction(() -> {
            jdbc.update("DELETE FROM training_own_puzzle_run WHERE account_id = ?", accountId);
            jdbc.update("""
                    INSERT INTO training_own_puzzle_run (account_id, game_source, game_id, created_at_ms)
                    VALUES (?, ?, ?, ?)
                    """, accountId, game.source().value(), game.id(), nowMillis);
            long runId = jdbc.queryForObject("SELECT last_insert_rowid()", Long.class);
            List<Object[]> items = new ArrayList<>();
            for (long puzzle : puzzles) {
                items.add(new Object[] {runId, items.size() + 1, puzzle});
            }
            jdbc.batchUpdate(
                    "INSERT INTO training_own_puzzle_run_item (run_id, position, puzzle_id) VALUES (?, ?, ?)", items);
            return runId;
        });
    }

    @Override
    public Optional<GameRef> game(String accountId, long runId) {
        return jdbc.query("SELECT game_source, game_id FROM training_own_puzzle_run WHERE account_id = ? AND id = ?",
                (row, number) -> GameRef.parse(row.getString(1), row.getString(2)).orElseThrow(),
                accountId, runId).stream().findFirst();
    }

    @Override
    public List<Item> items(String accountId, long runId) {
        return jdbc.query("""
                SELECT i.puzzle_id, COALESCE(a.status = 'completed', 0), COALESCE(a.revealed, 0)
                FROM training_own_puzzle_run r
                JOIN training_own_puzzle_run_item i ON i.run_id = r.id
                JOIN training_own_puzzle p ON p.id = i.puzzle_id
                LEFT JOIN training_own_puzzle_attempt a ON a.id = i.attempt_id
                WHERE r.account_id = ? AND r.id = ? AND\s""" + KEPT + " ORDER BY i.position",
                (row, number) -> new Item(row.getLong(1), row.getInt(2) == 1, row.getInt(3) == 1),
                accountId, runId);
    }

    @Override
    public void attach(long runId, long puzzleId, long attemptId) {
        jdbc.update("UPDATE training_own_puzzle_run_item SET attempt_id = ? WHERE run_id = ? AND puzzle_id = ?",
                attemptId, runId, puzzleId);
    }
}
