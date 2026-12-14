# Local modular monolith

One Spring Boot process serves the local API and the built React interface from the same origin, bound to `127.0.0.1`. The app has one owner, one computer, and several real capability boundaries; the expensive qualities are privacy and evidence integrity, not scale.

## Considered options

- A layerless application: lets OAuth, engine, reports, and puzzles couple freely.
- Separate frontend and API services, or microservices: operations cost with no isolation need.

Reopen when a capability needs its own process for measured reliability or resource isolation.
