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
}
