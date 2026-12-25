package com.chesstweek.games.infrastructure;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import com.chesstweek.games.api.GameRef;
import com.chesstweek.games.api.MoveNotes.Cause;
import com.chesstweek.games.api.MoveNotes.Note;
import com.chesstweek.games.application.MoveNoteStore;

@Repository
public class JdbcMoveNoteStore implements MoveNoteStore {

    private static final String OF_GAME = " WHERE account_id = ? AND source = ? AND game_id = ?";

    private final JdbcTemplate jdbc;

    JdbcMoveNoteStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    @Transactional(readOnly = true)
    public List<Note> notes(String accountId, GameRef game) {
        Map<Integer, List<Cause>> causes = new HashMap<>();
        jdbc.query("SELECT ply, cause FROM game_review_move_cause" + OF_GAME, row -> {
            causes.computeIfAbsent(row.getInt(1), ply -> new ArrayList<>())
                    .add(Cause.fromValue(row.getString(2)).orElseThrow());
        }, accountId, game.source().value(), game.id());
        return jdbc.query("SELECT ply, why_played, why_bad, why_better, takeaway FROM game_review_move_note"
                        + OF_GAME + " ORDER BY ply",
                (row, number) -> new Note(row.getInt(1), row.getString(2), row.getString(3), row.getString(4),
                        row.getString(5), causes.getOrDefault(row.getInt(1), List.of())),
                accountId, game.source().value(), game.id());
    }

    @Override
    @Transactional
    public void replace(String accountId, GameRef game, Note note, long nowMillis) {
        remove(accountId, game, note.ply());
        jdbc.update("""
                INSERT INTO game_review_move_note (
                    account_id, source, game_id, ply, why_played, why_bad, why_better, takeaway, updated_at_ms
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, accountId, game.source().value(), game.id(), note.ply(), note.whyPlayed(), note.whyBad(),
                note.whyBetter(), note.takeaway(), nowMillis);
        for (Cause cause : note.causes()) {
            jdbc.update("""
                    INSERT INTO game_review_move_cause (account_id, source, game_id, ply, cause)
                    VALUES (?, ?, ?, ?, ?)
                    """, accountId, game.source().value(), game.id(), note.ply(), cause.value());
        }
    }

    @Override
    public void remove(String accountId, GameRef game, int ply) {
        jdbc.update("DELETE FROM game_review_move_note" + OF_GAME + " AND ply = ?",
                accountId, game.source().value(), game.id(), ply);
    }
}
