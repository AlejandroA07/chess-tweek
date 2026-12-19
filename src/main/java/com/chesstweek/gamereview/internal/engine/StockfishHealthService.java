package com.chesstweek.gamereview.internal.engine;

import java.nio.file.Path;

import org.springframework.stereotype.Service;

import com.chesstweek.accounts.api.StockfishChoice;
import com.chesstweek.gamereview.EngineHealth;
import com.chesstweek.gamereview.EngineStatus;

@Service
class StockfishHealthService implements EngineHealth {

    private final StockfishEngineAccess engine;
    private final StockfishChoice choice;

    StockfishHealthService(StockfishEngineAccess engine, StockfishChoice choice) {
        this.engine = engine;
        this.choice = choice;
    }

    @Override
    public EngineStatus status() {
        return engine.status();
    }

    @Override
    public EngineStatus check() {
        return engine.withReadyEngine((connection, name) -> Boolean.TRUE).status();
    }

    @Override
    public EngineStatus choose(Path file) {
        if (!StockfishChoice.isValidPath(file)) {
            throw new IllegalArgumentException("Invalid Stockfish path");
        }
        EngineStatus status = engine.checkFile(file);
        if (status.state() == EngineStatus.State.READY) {
            choice.choose(file);
        }
        return status;
    }

    @Override
    public EngineStatus forgetChoice() {
        choice.clear();
        return engine.status();
    }
}
