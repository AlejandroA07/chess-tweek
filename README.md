# Chess Tweek

Chess Tweek is a local-first chess analysis and training application for macOS. It imports completed Lichess and Chess.com games, analyzes them with native Stockfish, and turns the findings into focused practice: Puzzles, Own Puzzles from the owner's mistakes, opening study and repertoires, and guided thinking practice.

The owner's goal is to go from about 1300 to 2000 rapid on Chess.com while also playing on Lichess.

## Status

Open pull requests and [GitHub issues](https://github.com/AlejandroA07/chess-tweek/issues) are the record of what is in review and what is left to do. The app is not deployed and does not provide live-game assistance or in-app online play.

Start the local application with `./scripts/start.sh`, open `http://127.0.0.1:8080`, and press `Ctrl+C` when you want to stop it.

## Product principles

- Game data, analysis results, training history, and backups stay on the local computer.
- Lichess retrieval and Stockfish analysis happen only when explicitly requested; the one exception is the Settings switch for automatic analysis of Chess.com games, off at every start.
- Analysis findings remain reproducible through versioned engine settings and immutable analysis versions.
- Features are delivered as small, testable vertical slices.
