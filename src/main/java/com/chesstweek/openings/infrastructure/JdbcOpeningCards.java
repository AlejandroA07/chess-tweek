package com.chesstweek.openings.infrastructure;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import com.chesstweek.openings.api.OpeningCards;
import com.chesstweek.openings.api.Repertoires.Color;

/** My Openings in the database (migrations V65, V68 and V69). */
@Repository
public class JdbcOpeningCards implements OpeningCards {

    private static final Pattern ACCOUNT_ID = Pattern.compile("[A-Za-z0-9_-]{1,32}");

    private final JdbcTemplate jdbc;

    public JdbcOpeningCards(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    @Transactional(readOnly = true)
    public List<Card> cards(String accountId) {
        checkAccount(accountId);
        Map<String, List<Variation>> variations = new HashMap<>();
        jdbc.query("""
                SELECT opening_key, variation_key, name FROM training_opening_card_variation
                WHERE account_id = ? ORDER BY opening_key, position
                """,
                row -> {
                    variations.computeIfAbsent(row.getString(1), opening -> new ArrayList<>())
                            .add(new Variation(row.getString(2), row.getString(3)));
                },
                accountId);
        Map<String, List<String>> studies = new HashMap<>();
        jdbc.query("""
                SELECT opening_key, study_id FROM training_opening_card_study
                WHERE account_id = ? ORDER BY opening_key, position
                """,
                row -> {
                    studies.computeIfAbsent(row.getString(1), opening -> new ArrayList<>()).add(row.getString(2));
                },
                accountId);
        Map<String, List<Long>> repertoires = new HashMap<>();
        jdbc.query("""
                SELECT opening_key, repertoire_id FROM training_opening_card_repertoire
                WHERE account_id = ? ORDER BY opening_key, position
                """,
                row -> {
                    repertoires.computeIfAbsent(row.getString(1), opening -> new ArrayList<>()).add(row.getLong(2));
                },
                accountId);
        return jdbc.query("""
                SELECT opening_key, name, side FROM training_opening_card
                WHERE account_id = ? ORDER BY position
                """,
                (row, index) -> {
                    String key = row.getString(1);
                    return new Card(key, row.getString(2),
                            Color.fromValue(row.getString(3)).orElseGet(() -> OpeningCards.usualSide(key)),
                            List.copyOf(variations.getOrDefault(key, List.of())),
                            List.copyOf(studies.getOrDefault(key, List.of())),
                            List.copyOf(repertoires.getOrDefault(key, List.of())));
                },
                accountId);
    }

    @Override
    @Transactional
    public void save(String accountId, List<Card> cards) {
        checkAccount(accountId);
        if (!OpeningCards.valid(cards)) {
            throw new IllegalArgumentException("Invalid opening cards");
        }
        jdbc.update("DELETE FROM training_opening_card_study WHERE account_id = ?", accountId);
        jdbc.update("DELETE FROM training_opening_card_repertoire WHERE account_id = ?", accountId);
        jdbc.update("DELETE FROM training_opening_card_variation WHERE account_id = ?", accountId);
        jdbc.update("DELETE FROM training_opening_card WHERE account_id = ?", accountId);
        List<Object[]> openingRows = new ArrayList<>();
        List<Object[]> variationRows = new ArrayList<>();
        List<Object[]> studyRows = new ArrayList<>();
        List<Object[]> repertoireRows = new ArrayList<>();
        for (Card card : cards) {
            openingRows.add(new Object[] {accountId, card.key(), card.name(), openingRows.size(),
                    card.side() == null ? null : card.side().value()});
            int position = 0;
            for (Variation variation : card.variations()) {
                variationRows.add(new Object[] {accountId, card.key(), variation.key(), variation.name(), position++});
            }
            for (String study : card.studies()) {
                studyRows.add(new Object[] {card.key(), studyRows.size(), accountId, study});
            }
            for (Long repertoire : card.repertoires()) {
                repertoireRows.add(new Object[] {card.key(), repertoireRows.size(), accountId, repertoire});
            }
        }
        jdbc.batchUpdate("""
                INSERT INTO training_opening_card (account_id, opening_key, name, position, side) VALUES (?, ?, ?, ?, ?)
                """, openingRows);
        jdbc.batchUpdate("""
                INSERT INTO training_opening_card_variation (account_id, opening_key, variation_key, name, position)
                VALUES (?, ?, ?, ?, ?)
                """, variationRows);
        jdbc.batchUpdate("""
                INSERT INTO training_opening_card_study (account_id, opening_key, study_id, position)
                SELECT account_id, ?, study_id, ? FROM training_study WHERE account_id = ? AND study_id = ?
                """, studyRows);
        jdbc.batchUpdate("""
                INSERT INTO training_opening_card_repertoire (account_id, opening_key, repertoire_id, position)
                SELECT account_id, ?, id, ? FROM training_repertoire WHERE account_id = ? AND id = ?
                """, repertoireRows);
    }

    private static void checkAccount(String accountId) {
        if (accountId == null || !ACCOUNT_ID.matcher(accountId).matches()) {
            throw new IllegalArgumentException("Invalid account");
        }
    }
}
