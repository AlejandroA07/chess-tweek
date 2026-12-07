# Development server writes

The owner opened the app through the frontend development server (`http://127.0.0.1:5173`, from `pnpm frontend:dev`) with the packaged app running in another terminal (`./scripts/start.sh`). Random puzzle then showed "A puzzle could not be started. Try again."

## Cause

The development server forwards `/api` to the app on `http://127.0.0.1:8080`, but kept the browser's `Origin: http://127.0.0.1:5173`. Every write requires the app's own origin (`LoopbackRequestPolicy`), so every write through port 5173 was refused with `403`, and the page showed its generic start failure. The backend and the owner's data were fine: the same Random start succeeded 20 of 20 times against a copy of the owner database.

## Fix

`frontend/devProxy.ts` decides the forwarded origin: only `http://127.0.0.1:5173` is presented as `http://127.0.0.1:8080`; any other origin, and a missing one, passes through unchanged. `frontend/vite.config.ts` applies it before each `/api` request is forwarded, and pins the development server to port 5173 so the rule always matches its page. The backend policy is unchanged, so requests from other sites, from `localhost`, or marked `Sec-Fetch-Site: cross-site` are still refused.

`frontend/devProxy.test.ts` covers the rule. Live check through the development server: the development origin reached the session check (`401 not_connected` without a cookie), while `https://example.com`, `http://localhost:5173`, and a cross-site request got `403`.

## Live-refresh workflow

1. Terminal 1: `./scripts/start.sh` (the backend and API on port 8080).
2. Terminal 2: `pnpm frontend:dev`.
3. Open `http://127.0.0.1:5173` (not `localhost`). Frontend edits refresh live; backend changes need a restart of terminal 1.
