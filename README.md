# Chess Tweek

Chess Tweek is a local-first chess analysis and training application for macOS. It imports completed Lichess and Chess.com games, analyzes them with Stockfish, and turns the findings into focused practice: Puzzles, Own Puzzles from the owner's mistakes, opening study and repertoires, and guided thinking practice.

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

- Lichess: connect it in Settings to import Lichess games, show your live Lichess rating, and use the Lichess games explorer and repertoire coverage. No developer key or account setup is needed. It is optional: everything else, including the Masters explorer and Lichess studies, works without it.
- Chess.com: enter your Chess.com username in Settings to import Chess.com games. No login is needed.
- Stockfish, for game analysis and engine moves: `brew install stockfish`. The app also finds a `stockfish` on the PATH, and uses it only after it answers as Stockfish. Settings shows where it was found. Without it, a smaller built-in Stockfish works in the open page.
- The Puzzle library download, in Settings. It needs only the internet and about 6.4 GB of free disk space while it builds the library.

### Start and stop

```sh
git clone https://github.com/AlejandroA07/chess-tweek.git
cd chess-tweek
./scripts/start.sh
```

The first start installs the frontend packages and builds the app, which takes a few minutes; later starts skip the build when nothing has changed. Open `http://127.0.0.1:8080`, and press `Ctrl+C` in the terminal when you want to stop it. The app listens only on this computer, and keeps its data in `var/` inside the clone.

## Running it day to day

### Your data

Everything lives in `var/` inside the clone, readable only by your user. Git ignores it.

- `chess-tweek.db` is the database: games, analyses, Puzzles, training history, repertoires, notes and studies. With the full Puzzle library it is about 2.8 GB.
- `backups/` holds the backups made in Settings.
- The other files are keys the app makes itself: one lets your browser read your data, one seals the Lichess login. Never share or commit them. If they are deleted, the app makes new ones at the next start. You then reload the page and connect Lichess again; no data is lost.

### Backups

- In Settings, **Back up now** writes a backup of everything you made or earned, about 20 MB. It skips the Lichess Puzzle library, which can be downloaded again at any time. Nothing is backed up on its own.
- The newest three backups are kept in `var/backups`. They sit on the same disk as the database, so copy one elsewhere now and then, for example with Time Machine or to a USB drive.
- To restore, pick a backup in Settings and confirm. It is applied at the next start, after a safety backup of the current data; until then it can be cancelled. If anything goes wrong, the current data stays as it was, and Settings says what happened.
- After a restore, Settings asks you to download the Puzzle library again. Your Puzzle progress returns with it.

The rules are in `docs/specs/backup-restore.md`.

### Updating

1. Press **Back up now** in Settings, then stop the app.
2. `git pull` in the clone.
3. `./scripts/start.sh`. It rebuilds the app, and the database is upgraded on its own at that start.

An upgraded database cannot be opened by an older version of the app, and a backup made by a newer version cannot be restored into an older one.

### Moving to another Mac

Install the requirements above and clone the repository on the new Mac. Then, with the app stopped on both, copy the whole `var/` folder into the new clone. A copy can lose its owner-only access, which the app requires, so run `chmod -R go-rwx var` in the new clone before the first start. Copying only a backup works too: start the app once on the new Mac, put the backup file in `var/backups` without renaming it (Settings lists only files named as the app names them, such as `chess-tweek-20261224T091500000Z.db`), and restore it in Settings.

### When something goes wrong

- **"Port 8080 was already in use" when starting:** Chess Tweek, or something else, is already running. Find the terminal where it runs and press `Ctrl+C`, or open `http://127.0.0.1:8080` if it is the app itself.
- **The page says "Reload Chess Tweek":** the browser lost the app's cookie, usually after cookies were cleared. Reload the page.
- **Lichess shows as not connected, or the connection fails:** connect again in Settings. Your games and training stay available meanwhile, because the app no longer needs Lichess to open your data.
- **Stockfish is unavailable:** keep a page of the app open, so the built-in Stockfish can work. Settings says whether Stockfish was found on the Mac; `brew install stockfish` installs the stronger one.
- **Anything else:** the app writes what it does to the terminal it runs in. Copy the last lines from there when you report a problem.

## Product principles

- Game data, analysis results, training history, and backups stay on the local computer.
- Lichess retrieval and Stockfish analysis happen only when explicitly requested.
- Analysis findings remain reproducible through versioned engine settings and immutable analysis versions.
- Features are delivered as small, testable vertical slices.
