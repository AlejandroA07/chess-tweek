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

/** My Openings in the database (migration V65). */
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
        return jdbc.query("""
                SELECT opening_key, name FROM training_opening_card
                WHERE account_id = ? ORDER BY position
                """,
                (row, index) -> new Card(row.getString(1), row.getString(2),
                        List.copyOf(variations.getOrDefault(row.getString(1), List.of()))),
                accountId);
    }

    @Override
    @Transactional
    public void save(String accountId, List<Card> cards) {
        checkAccount(accountId);
        if (!OpeningCards.valid(cards)) {
            throw new IllegalArgumentException("Invalid opening cards");
        }
        jdbc.update("DELETE FROM training_opening_card_variation WHERE account_id = ?", accountId);
        jdbc.update("DELETE FROM training_opening_card WHERE account_id = ?", accountId);
        List<Object[]> openingRows = new ArrayList<>();
        List<Object[]> variationRows = new ArrayList<>();
        for (Card card : cards) {
            openingRows.add(new Object[] {accountId, card.key(), card.name(), openingRows.size()});
            int position = 0;
            for (Variation variation : card.variations()) {
                variationRows.add(new Object[] {accountId, card.key(), variation.key(), variation.name(), position++});
            }
        }
        jdbc.batchUpdate("""
                INSERT INTO training_opening_card (account_id, opening_key, name, position) VALUES (?, ?, ?, ?)
                """, openingRows);
        jdbc.batchUpdate("""
                INSERT INTO training_opening_card_variation (account_id, opening_key, variation_key, name, position)
                VALUES (?, ?, ?, ?, ?)
                """, variationRows);
    }

    private static void checkAccount(String accountId) {
        if (accountId == null || !ACCOUNT_ID.matcher(accountId).matches()) {
            throw new IllegalArgumentException("Invalid account");
        }
    }
}
