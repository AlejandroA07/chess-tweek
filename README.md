# Chess Tweek

Chess Tweek is a local-first chess analysis and training application for macOS. It imports completed Lichess and Chess.com games, analyzes them with native Stockfish, and turns the findings into focused practice: Puzzles, Own Puzzles from the owner's mistakes, opening study and repertoires, and guided thinking practice.

The owner's goal is to go from about 1300 to 2000 rapid on Chess.com while also playing on Lichess.

## Status

Open pull requests and [GitHub issues](https://github.com/AlejandroA07/chess-tweek/issues) are the record of what is in review and what is left to do. The app is not deployed and does not provide live-game assistance or in-app online play.

## Setup on a Mac

Chess Tweek runs only on macOS, from a clone of this repository. There is no installer and no server. For now the start script looks for Java where Homebrew puts it on an Apple silicon Mac (`/opt/homebrew`).

### Required

- [Homebrew](https://brew.sh)
- Java 25: `brew install openjdk@25`. The start script uses Homebrew's copy unless `JAVA_HOME` points to another Java 25.
- Node 24: `brew install node@24`, or any Node version manager; `.node-version` names the version.
- pnpm: `corepack enable pnpm`. The version is fixed in `package.json`.

### Optional

Each of these is needed only by the features that use it. Settings shows which ones the app found, and a feature that needs a missing one says so in its place.

- Lichess: connect it in Settings to import Lichess games, show your live Lichess rating, and use the Lichess games explorer and studies. No developer key or account setup is needed. The app recommends it, and the Masters explorer works without it.
- Chess.com: enter your Chess.com username in Settings to import Chess.com games. No login is needed.
- Stockfish, for game analysis and engine moves: `brew install stockfish`. The app also finds a `stockfish` on the PATH, and uses it only after it answers as Stockfish. Settings shows where it was found.
- The Puzzle library download, in Settings. It needs only the internet and about 6.4 GB of free disk space while it builds the library.

### Start and stop

```sh
git clone https://github.com/AlejandroA07/chess-tweek.git
cd chess-tweek
./scripts/start.sh
```

The first start installs the frontend packages and builds the app, which takes a few minutes; later starts skip the build when nothing has changed. Open `http://127.0.0.1:8080`, and press `Ctrl+C` in the terminal when you want to stop it. The app listens only on this computer, and keeps its data in `var/` inside the clone.

## Product principles

- Game data, analysis results, training history, and backups stay on the local computer.
- Lichess retrieval and Stockfish analysis happen only when explicitly requested; the one exception is the Settings switch for automatic analysis of Chess.com games, off at every start.
- Analysis findings remain reproducible through versioned engine settings and immutable analysis versions.
- Features are delivered as small, testable vertical slices.
