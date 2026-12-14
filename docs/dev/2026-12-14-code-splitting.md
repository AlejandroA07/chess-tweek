# Loading each page's code when it opens

Platform upgrade plan Part 1.3, third step (`docs/planning/16-platform-upgrade-plan.md`), 2026-12-14. Measured against the baseline rule: no performance change without a before-and-after number (`docs/dev/2026-12-13-measurement-baseline.md`).

## Before and after

`pnpm frontend:build`, counting every JavaScript file `index.html` loads on the first visit (sizes in bytes; "compressed" is `gzip -9`):

| | Files | Raw | Compressed |
|---|---:|---:|---:|
| Baseline (2026-12-13) | 1 | 718,663 | 201,000 |
| Before this step (after TanStack Query) | 1 | 751,461 | 211,560 |
| After this step | 9 | 375,015 | 114,133 |

The first load is 50% smaller raw and 46% smaller compressed than before this step, and 48% and 43% smaller than the baseline. The rest of the app's code is in 27 more files (36 JavaScript files in all), each loaded the first time its page opens. The largest are the Training pages (77,317 raw), Puzzles (47,067), and Repertoires (35,806).

**The 200 KB target.** The plan's Phase 4 target is "first load under 200 KB of JavaScript". React DOM alone is about 190 KB raw when minified, so under 200 KB raw cannot be reached with React 19. Read as compressed transfer, which is what travels to the browser, the first load is now 114 KB. The main file (350,605 raw, 104,466 compressed) is now mostly React, React DOM, TanStack Query, the shell, and the Dashboard.

The server still sends every file uncompressed. Compressing responses is a Phase 4 backend change (`server.compression`), measured separately.

## How

- **`App.tsx` loads every page except the Dashboard with React's `lazy`,** and one `Suspense` shows "Opening the page…" while a page's code arrives. The Dashboard stays in the first load because the app opens on it.
- **A page is only split off if nothing loaded at start imports it.** `App.tsx` read its routes through parsers that lived in the page files, and those files import the screens. The parsers moved, unchanged, into small route modules: `trainingRoutes.ts`, `puzzleRoutes.ts`, and `openingsRoutes.ts`. The old files re-export them, so other importers are unchanged.
- **The Dashboard's shared status lines moved too.** The Dashboard borrowed `completedText`, `notesText`, and `openingsText` from other pages, which pulled in the chess board. These, with `countText` and `formatCount`, moved into `dashboardText.ts`.

No behaviour changed. The routes, titles, menus, and pages are the same. The only visible difference is the brief "Opening the page…" the first time a page is opened.

## Tests

Three tests in `App.test.tsx` read a page's content synchronously, right after the shell changed. They now wait for it with `findBy…`, because a page's code arrives a moment later the first time. No assertion changed. All 379 frontend tests and 760 backend tests pass.

## React Router

The plan pairs this step with React Router. Splitting the pages turned out not to need the router: React's `lazy` does it, once the route parsers no longer live in the page files. Adopting React Router now would mean rewriting most of `App.tsx` (routes, titles, menus, retired-address redirects) and the tests' navigation, for structure rather than speed. The owner deferred it to Part 5.2 on 2026-12-14 (decision 9 in the plan).
