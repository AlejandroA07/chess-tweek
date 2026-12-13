# Continuous integration on macOS and Windows

Platform upgrade plan Part 1.1 (`docs/planning/16-platform-upgrade-plan.md`), 2026-12-13.

## What runs

`.github/workflows/verify.yml` runs `node scripts/verify.mjs`, the same gate the owner runs locally, on every pull request and on every push to `main`. It runs twice, side by side:

| Job | Runner | Blocks a merge |
|---|---|---|
| Verify (macOS) | `macos-15` (Apple silicon, Homebrew at `/opt/homebrew`) | Yes, once branch protection requires it |
| Verify (Windows) | `windows-2025` | No: the job may fail without failing the run (`continue-on-error`) until Phase 3 makes the app run on Windows (Part 3.5) |

Each job sets up pnpm from `package.json`'s `packageManager`, Node from `.node-version`, and Temurin Java from `.java-version`, so CI uses the same versions the gate enforces. The macOS job installs `zstd` with Homebrew because the Puzzle corpus tests call `/opt/homebrew/bin/zstd`. Git is told not to convert line endings, so `git diff --check` sees the files as committed.

## Security

- The workflow token can only read the repository (`permissions: contents: read`), and the checkout does not keep it (`persist-credentials: false`).
- Every action is pinned to a full commit SHA, with its release tag in a comment: `actions/checkout` v7.0.1, `pnpm/action-setup` v6.1.1, `actions/setup-node` v7.2.0, `actions/setup-java` v6.3.0.
- The workflow uses no secrets and runs on `pull_request`, not `pull_request_target`, so a pull request from a fork runs without write access or secrets.
- On a pull request, a newer push cancels the run in progress. Runs on `main` are never cancelled, so every merged commit is verified.

## Owner step after merging

Turn on branch protection for `main` (GitHub, Settings, Branches) requiring the status check "Verify (macOS)". Windows is added as a required check when Part 3.5 ends.

The Windows check still shows as failed (a red X) on a pull request while Windows is unsupported; `continue-on-error` only keeps the workflow run green. It does not block a merge because it is not a required check. When Part 3.5 ends, the workflow sets `blocking: true` for Windows and branch protection adds "Verify (Windows)".

## Known Windows failures (to fix in Phase 3)

Expected from reading `scripts/verify.mjs` and the code. The gate stops at the first one, so a run confirms only the first; each later item shows up once the one before it is fixed:

- `scripts/verify.mjs` looks for `bin/java` (Windows has `bin\java.exe`), so it stops before any test runs.
- It then runs `./mvnw` (Windows needs `mvnw.cmd`, which the repository does not have), runs `pnpm` without a shell (Windows installs `pnpm.cmd`), and joins `PATH` with `:` instead of `;`.
- `StockfishLocator` and `ZstdLocator` know only Homebrew paths (Parts 3.2 and 3.3).
- Private files rely on POSIX permissions (Part 3.4).

## Not done here

Maven downloads are not cached between runs, so each run fetches dependencies again; worth adding if run time becomes a problem, with the before-and-after time.
