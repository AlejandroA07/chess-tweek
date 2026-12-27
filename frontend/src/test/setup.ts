import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterEach } from 'vitest'

// The default 1 s wait for findBy… and waitFor is too short on slower CI machines: on a
// CI runner, a role query over the whole App page once took 1,031 ms and failed, and on the
// Intel macOS runner the first open of a lazily loaded page took over 3 s (PR #220). The
// assertions are unchanged; only how long they may wait for the page to settle. A test that
// passes is not slowed. Vitest's own per-test limit (vite.config.ts) stays above this wait.
configure({ asyncUtilTimeout: 10_000 })

// jsdom lays nothing out, so nothing ever changes size: the observer it lacks has nothing to report.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}

afterEach(cleanup)
