package com.chesstweek.games.infrastructure;

import org.springframework.stereotype.Service;

import com.chesstweek.games.api.EngineHealth;
import com.chesstweek.games.api.EngineStatus;

@Service
class StockfishHealthService implements EngineHealth {

    private final StockfishEngineAccess engine;

    StockfishHealthService(StockfishEngineAccess engine) {
        this.engine = engine;
    }

    @Override
    public EngineStatus status() {
        return engine.status();
    }

    @Override
    public EngineStatus check() {
        return engine.checkNative();
    }

    @Override
    public boolean browserStandsIn() {
        return engine.browserStandsIn();
    }
}
