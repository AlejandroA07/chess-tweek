package com.chesstweek.puzzles.infrastructure;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import com.chesstweek.games.api.GameRef;
import com.chesstweek.puzzles.api.OwnPuzzleRemoval;

@Repository
public class JdbcOwnPuzzleRemoval implements OwnPuzzleRemoval {

    /** Null site and game choose every Own Puzzle of the account. */
    private static final String CHOSEN = """
            SELECT id FROM training_own_puzzle
            WHERE account_id = ? AND (? IS NULL OR (game_source = ? AND game_id = ?))""";

    private final JdbcTemplate jdbc;

    JdbcOwnPuzzleRemoval(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    @Transactional
    public int removeGame(String accountId, GameRef game) {
        return remove(accountId, game.source().value(), game.id());
    }

    @Override
    @Transactional
    public int removeAll(String accountId) {
        return remove(accountId, null, null);
    }

    /** The rows that keep a puzzle go first; its tactic labels and discard go with it. */
    private int remove(String accountId, String source, String gameId) {
        Object[] chosen = {accountId, source, source, gameId};
        jdbc.update("DELETE FROM training_own_puzzle_session_item WHERE puzzle_id IN (" + CHOSEN + ")", chosen);
        jdbc.update("DELETE FROM training_own_puzzle_attempt WHERE puzzle_id IN (" + CHOSEN + ")", chosen);
        jdbc.update("DELETE FROM training_own_puzzle_performance WHERE puzzle_id IN (" + CHOSEN + ")", chosen);
        return jdbc.update("DELETE FROM training_own_puzzle WHERE id IN (" + CHOSEN + ")", chosen);
    }
}
