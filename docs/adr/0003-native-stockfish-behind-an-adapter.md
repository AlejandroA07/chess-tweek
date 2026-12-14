# Native Stockfish behind an adapter

The app talks UCI to a native Stockfish process from a Java `ProcessBuilder` adapter owned by the `gamereview` module. Domain code consumes normalized engine results, never process output. Every stored analysis records the engine version and settings; analysis runs one game at a time with fixed node budgets from a measured benchmark.

## Considered options

- Browser WebAssembly Stockfish for analysis: weaker background control. (The platform upgrade plans browser Stockfish for interactive features only; see `docs/specs/platform-upgrade.md`.)
- Lichess cloud analysis: incomplete, and not reproducible locally.
