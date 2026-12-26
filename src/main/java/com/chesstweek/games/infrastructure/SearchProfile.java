package com.chesstweek.games.infrastructure;

import org.springframework.dao.DataAccessException;

import com.chesstweek.games.api.EngineProfile;
import com.chesstweek.games.application.EngineProfileStore;

/** Picks the profile an engine task searches with, once it is known which engine answered. */
final class SearchProfile {

    private SearchProfile() {}

    /**
     * The Mac's Stockfish needs {@code stored}, the profile its owner's benchmark made, to be of
     * this very engine; null when it is not. The browser's engine measures itself the first time it
     * is used (docs/specs/browser-stockfish.md, rule 3); null when that fails.
     */
    static EngineProfile of(
            EngineProfile stored, EngineProfileStore profiles, UciConnection connection, String engineName)
            throws UciConnection.UciException {
        if (!EngineProfile.isBrowserEngine(engineName)) {
            return stored != null && engineName.equals(stored.engineName()) ? stored : null;
        }
        try {
            EngineProfile latest = profiles.latestOfBrowser()
                    .filter(profile -> profile.engineName().equals(engineName))
                    .orElse(null);
            if (latest != null) {
                return latest;
            }
            EngineProfile measured = StockfishBenchmarkService.measureOnce(connection, engineName);
            return measured == null ? null : profiles.save(measured);
        } catch (DataAccessException exception) {
            return null;
        }
    }
}
