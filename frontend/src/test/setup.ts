import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterEach } from 'vitest'

// The default 1 s wait for findBy… and waitFor is too short on slower CI machines: on the
// Windows runner, a role query over the whole App page once took 1,031 ms and failed. The
// assertions are unchanged; only how long they may wait for the page to settle.
configure({ asyncUtilTimeout: 3_000 })

afterEach(cleanup)
