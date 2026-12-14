# Continuous integration on macOS and Windows

Platform upgrade plan Part 1.1 (`docs/planning/16-platform-upgrade-plan.md`), 2026-12-13.

## What runs

`.github/workflows/verify.yml` runs on every pull request and on every push to `main`, with two jobs side by side:

| Job | Runner | What it runs |
|---|---|---|
| Verify (macOS) | `macos-15` (Apple silicon, Homebrew at `/opt/homebrew`) | `node scripts/verify.mjs`, the same gate the owner runs locally |
| Verify (Windows, frontend) | `windows-2025` | The steps of the gate that work on Windows today, in the gate's order: the locked install, the course puzzle selector tests, the frontend tests, the frontend lint (from 2026-12-14), the production build, the browser tests (from 2026-12-14, `docs/dev/2026-12-14-playwright.md`), and the whitespace check. The backend tests and package are left out until Phase 3. |

Both jobs must pass, and neither may fail quietly: a red check always means something broke. (Owner decision, 2026-12-13. The first version let the Windows job run the whole gate and fail on every pull request without blocking. The owner did not want a check that is always red, because it would hide a new failure.)

Both jobs set up pnpm from `package.json`'s `packageManager` and Node from `.node-version`. The macOS job also sets up Temurin Java from `.java-version`, so CI uses the same versions the gate enforces, and it installs `zstd` with Homebrew because the Puzzle corpus tests call `/opt/homebrew/bin/zstd`. The Windows job tells Git not to convert line endings, so `git diff --check` and the tests see the files as committed.

The first Windows run found one frontend test that fails only sometimes: "loads the next page by itself when the end of the list scrolls into view" in `App.test.tsx` took 1,031 ms against Testing Library's default 1,000 ms wait, and passed on a rerun. `frontend/src/test/setup.ts` now gives every `findBy…` and `waitFor` 3 seconds (`asyncUtilTimeout`), the value some tests already passed one by one. No assertion changed.

## Security

- The workflow token can only read the repository (`permissions: contents: read`), and the checkout does not keep it (`persist-credentials: false`).
- Every action is pinned to a full commit SHA, with its release tag in a comment: `actions/checkout` v7.0.1, `pnpm/action-setup` v6.1.1, `actions/setup-node` v7.2.0, `actions/setup-java` v6.3.0.
- The workflow uses no secrets and runs on `pull_request`, not `pull_request_target`, so a pull request from a fork runs without write access or secrets.
- On a pull request, a newer push cancels the run in progress. Runs on `main` are never cancelled, so every merged commit is verified.

## Owner step after merging

Branch protection on `main` requires "Verify (macOS)" and "Verify (Windows, frontend)" (both set 2026-12-13). When Part 3.5 ends, the Windows job runs `node scripts/verify.mjs` and is renamed "Verify (Windows)", and branch protection changes to match.

## Known Windows failures (to fix in Phase 3)

Expected from reading `scripts/verify.mjs` and the code; the first CI run confirmed the first one ("Java 25 was not found"). The gate stops at the first one, so a run confirms only the first; each later item shows up once the one before it is fixed:

- `scripts/verify.mjs` looks for `bin/java` (Windows has `bin\java.exe`), so it stops before any test runs.
- It then runs `./mvnw` (Windows needs `mvnw.cmd`, which the repository does not have), runs `pnpm` without a shell (Windows installs `pnpm.cmd`), and joins `PATH` with `:` instead of `;`.
- `StockfishLocator` and `ZstdLocator` know only Homebrew paths (Parts 3.2 and 3.3).
- Private files rely on POSIX permissions (Part 3.4).

## Not done here

Maven downloads are not cached between runs, so each run fetches dependencies again; worth adding if run time becomes a problem, with the before-and-after time.
