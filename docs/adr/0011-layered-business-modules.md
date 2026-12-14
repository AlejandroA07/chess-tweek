# Layered business modules

Accepted 2026-12-12; the code moves to it part by part (`docs/specs/platform-upgrade.md`, "Target code structure"). Five business modules (`accounts`, `games`, `puzzles`, `openings`, `practice`) plus a narrow `shared`. Each has `api`, `web`, `application`, `domain`, and `infrastructure` layers with downward-only calls, and other modules use only `api`. ArchUnit enforces both rules; the frontend mirrors the modules under `features/`. Still one program.

Until the move completes, the code keeps today's packages (`identity`, `gamereview`, `training`, `shared`, and `composition` for controllers and wiring), and `ArchitectureTest` enforces their boundaries.

## Considered options

- Global layers (`controllers/`, `services/`, `repositories/`): scatter each feature and let any service call any other.
- One module per feature: dozens of tiny modules and more boundary upkeep than value.

Reopen when a module needs its own process for measured resource isolation, or grows past what one person or agent can hold in mind.
