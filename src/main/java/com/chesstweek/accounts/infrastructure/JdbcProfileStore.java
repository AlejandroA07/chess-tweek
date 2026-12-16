package com.chesstweek.accounts.infrastructure;

import java.time.Instant;
import java.util.Optional;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import com.chesstweek.accounts.api.Profile;
import com.chesstweek.accounts.application.ProfileStore;

@Repository
public class JdbcProfileStore implements ProfileStore {

    private final JdbcTemplate jdbc;

    public JdbcProfileStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<Profile> find() {
        return jdbc.query(
                        "SELECT id, display_name, created_at_ms FROM accounts_profile WHERE singleton = 1",
                        (row, index) -> new Profile(
                                row.getString("id"),
                                row.getString("display_name"),
                                Instant.ofEpochMilli(row.getLong("created_at_ms"))))
                .stream()
                .findFirst();
    }

    @Override
    @Transactional
    public boolean insertIfAbsent(Profile profile) {
        return jdbc.update("""
                INSERT INTO accounts_profile (singleton, id, display_name, created_at_ms)
                VALUES (1, ?, ?, ?)
                ON CONFLICT (singleton) DO NOTHING
                """,
                profile.id(), profile.displayName(), profile.createdAt().toEpochMilli()) == 1;
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<String> settledId() {
        return jdbc.queryForList(
                        "SELECT id FROM accounts_profile WHERE singleton = 1 AND settled_at_ms IS NOT NULL", String.class)
                .stream()
                .findFirst();
    }

    @Override
    @Transactional
    public String settle(String accountId, String lichessAccountId, Instant at) {
        jdbc.update("""
                UPDATE accounts_profile SET id = ?, lichess_account_id = ?, settled_at_ms = ?
                WHERE singleton = 1 AND settled_at_ms IS NULL
                """, accountId, lichessAccountId, at.toEpochMilli());
        return settledId().orElseThrow(() -> new IllegalStateException("The profile was not settled"));
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<String> lichessAccountId() {
        return jdbc.queryForList(
                        "SELECT lichess_account_id FROM accounts_profile WHERE singleton = 1 AND lichess_account_id IS NOT NULL",
                        String.class)
                .stream()
                .findFirst();
    }

    @Override
    @Transactional
    public String linkLichess(String lichessAccountId) {
        jdbc.update(
                "UPDATE accounts_profile SET lichess_account_id = ? WHERE singleton = 1 AND lichess_account_id IS NULL",
                lichessAccountId);
        return lichessAccountId().orElseThrow(() -> new IllegalStateException("The profile has no Lichess account"));
    }

    @Override
    @Transactional
    public void replaceLichess(String lichessAccountId) {
        jdbc.update("UPDATE accounts_profile SET lichess_account_id = ? WHERE singleton = 1", lichessAccountId);
    }

    @Override
    @Transactional
    public boolean rename(String displayName) {
        return jdbc.update("UPDATE accounts_profile SET display_name = ? WHERE singleton = 1", displayName) == 1;
    }
}
