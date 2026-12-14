# One SQLite database with module-owned tables

One SQLite file with Flyway migrations. Each module owns its tables and reaches them only through its own repositories with parameterized Spring JDBC. Information crosses modules through public query and command contracts assembled at the composition root, never by importing another module's repository. External Lichess IDs and account IDs may be copied as scoped values; there is no foreign key across module ownership. OAuth tokens are never database data.

## Considered options

- PostgreSQL or Docker: a service with no need in a single-user local app.
- One generic repository: makes data ownership unenforceable.
- One SQLite file per module: complicates backup and storage caps.

Reopen when concurrent writers or measured query volume exceed SQLite's local single-process envelope.
