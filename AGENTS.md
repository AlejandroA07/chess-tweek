# Chess Tweek

Single-owner macOS app. Spring Boot serves React and the API on `127.0.0.1`. Data stays local in SQLite.

## Commands

Use Java 25, Node 24 and pnpm. Analysis needs Stockfish on the PATH or in Homebrew. The full gate needs `osv-scanner` (`brew install osv-scanner`).

- Start with `./scripts/start.sh`. For live UI edits, also run `pnpm frontend:dev` and open `http://127.0.0.1:5173`.
- Backend tests and packaging — `./mvnw clean verify`.
- Frontend — `pnpm frontend:test`, `pnpm frontend:lint`, `pnpm frontend:build`. Build before `pnpm frontend:e2e` (Playwright mocks every `/api` request).
- After changing an API response record, run `pnpm api:types`. `ApiTypesTest` fails until `frontend/src/shared/api/apiTypes.ts` matches.
- `node scripts/verify.mjs` checks only docs and whitespace for local edits limited to `README.md`, `GLOSSARY.md` and approved Markdown under `docs/`. Otherwise it runs the full suite, including for `AGENTS.md`.
- Full verification on a clean commit — `node scripts/verify.mjs --full`. Use `--verbose` for diagnosis. GitHub requires `Verify` (Linux) in `.github/workflows/verify.yml`.

## Project rules

- Work only on `feature/<topic>` branches. After focused checks, commit coherent changes on the current branch. Keep application code off planning, documentation and wording branches.
- Push only the current branch explicitly to `origin` on request. Only the owner merges.
- Before a requested push that changes more than approved docs, review the branch's whole diff against `origin/main`: a code review, plus a security review when it touches endpoints, untrusted input, stored data, files, networking, dependencies or CI. Fix the findings, then run the full gate once on the final clean commit. List both reviews and their results in the PR.
- Propose dependencies to the owner before adding them.
- Never weaken or remove tests to pass a check. Fix every lint and compiler warning. No disable comments, `@SuppressWarnings` or relaxed rules.
- Never edit a Flyway migration, even to fix a comment or link.
- Use `frontend/src/styles/tokens.css` and existing CSS Modules. No second design system or copied generated UI code.
- Require explicit authorization, boundary validation, safe errors and parameterized queries for every endpoint.
- Use response DTOs to expose only approved fields. Never return domain or database entities. Test denied access (401 or 403) for changed endpoints.
- Never read, print or commit runtime secrets or OAuth tokens. Keep `var/` and local harness files out of Git.

## Documentation

- Keep status in GitHub. Use `gh pr list` and `gh issue list`. Track remaining work in issues per `docs/agents/issue-tracker.md`.
- Follow `.github/pull_request_template.md` for changes, verification and owner checks.
- Check behavior in code and tests. `ArchitectureTest` enforces module boundaries. See `GLOSSARY.md` and `docs/agents/domain.md` for terms.
- Record owner-approved feature rules in `docs/specs/<feature>.md` and cite them from implementing code. See `docs/specs/platform-upgrade.md` for the visual rework.
- Reserve `docs/adr/` (`NNNN-slug.md`) for surprising, hard-to-reverse decisions with real trade-offs.
- Other new docs belong in `docs/design/`, `docs/agents/` or `docs/research/` (requested, cited research only).
- Keep this guide within 80 lines of commands, rules and pointers. `node scripts/check-docs.mjs` checks length, document locations and links.
