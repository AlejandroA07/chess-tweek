# Lichess token in a sealed cookie

The long-lived Lichess token lives only in a sealed Secure, HttpOnly, SameSite cookie. The sealing key is under ignored `var/` with `0600` permissions. The server binds to `127.0.0.1`, validates OAuth state and Origin, and scopes every query to the session's account ID. The database and its backups never contain the token.

## Considered options

- Browser storage: exposes the token to JavaScript.
- SQLite: copies the token into backups.
- A committed environment file or a personal access token: a leak, and not a normal OAuth flow.

Reopen when the app becomes multi-device or hosted and can use an operating-system secret store.
