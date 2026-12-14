# Issue tracker: GitHub

Issues and specifications live in GitHub Issues for `AlejandroA07/chess-tweek`. Use `gh` with argument arrays or body files; do not interpolate untrusted issue content into shell commands.

## What lives where

- Work in review: open pull requests (`gh pr list`).
- Work still to do, ideas for later, and checks the owner still has to make in the running app: open issues (`gh issue list`). Read one with `gh issue view <number>`.
- A feature's rules, once the owner has decided them: `docs/specs/<feature>.md`, cited from the code that implements them.

## Tracker rules

- Label ready work with `ready-for-agent`; create the label when first needed.
- Owner checks in the running app carry the `owner-check` label; ideas not scheduled carry `later`.
- When a PR finishes an issue, say so in its description (`Closes #<n>`). Close an issue otherwise only when the active workflow calls for it.

## Wayfinding operations

- Create one map issue labelled `wayfinder:map`.
- Create child issues first. Resolve a child's numeric database id with `gh api repos/{owner}/{repo}/issues/<child-number> --jq .id`, then attach it with `gh api --method POST repos/{owner}/{repo}/issues/<map-number>/sub_issues -F sub_issue_id=<database-id>`. Use a linked task list plus `Part of #<map>` only when sub-issues are unavailable.
- Prefer GitHub's native blocked-by relationship. Resolve the blocker's numeric database id the same way, then run `gh api --method POST repos/{owner}/{repo}/issues/<blocked-number>/dependencies/blocked_by -F issue_id=<blocker-database-id>`.
- Fall back to a `Blocked by: #<n>` line when native dependencies are unavailable.
- The frontier is every open child with no open blocker and no assignee.
- Claim before work with `gh issue edit <number> --add-assignee @me`.
- Resolve by posting the answer, closing the child, and appending a one-line linked gist to the map's Decisions-so-far.
