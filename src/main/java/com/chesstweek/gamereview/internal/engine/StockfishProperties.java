package com.chesstweek.gamereview.internal.engine;

import java.nio.file.Path;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** {@code path} optionally names a local binary, used unless a file is chosen in Settings. */
@ConfigurationProperties("chess-tweek.stockfish")
record StockfishProperties(Path path) {}
