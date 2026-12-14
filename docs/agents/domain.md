# Domain documentation

Read root `GLOSSARY.md` and relevant `docs/adr/` entries when they exist.

- Proceed silently when domain files do not exist; create them lazily through `domain-modeling` only after a term or qualifying decision is resolved.
- Use the glossary's canonical vocabulary in issues, specifications, tests, reviews, and code.
- Surface conflicts with an existing ADR instead of silently overriding it.
- Treat `GLOSSARY.md` as a glossary, not as a specification or implementation guide.
- ADR numbers 0006 and 0008 are retired (decisions for features that were never built or were removed); do not reuse them.
