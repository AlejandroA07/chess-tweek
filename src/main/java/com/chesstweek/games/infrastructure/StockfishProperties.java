package com.chesstweek.games.infrastructure;

import java.nio.file.Path;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** {@code path} optionally names a local binary, tried instead of searching the PATH and Homebrew. */
@ConfigurationProperties("chess-tweek.stockfish")
record StockfishProperties(Path path) {}
