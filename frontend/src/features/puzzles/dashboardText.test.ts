import { describe, expect, it } from 'vitest'
import { openingsText } from './dashboardText'

describe('openingsText', () => {
  it('says the Openings Puzzles are being prepared while the index is built after startup', () => {
    expect(openingsText({ preparing: true, low: 1600, high: 2000, openings: [] }))
      .toBe('Preparing, ready in a few seconds')
  })

  it('gives each opening its percentage done once the index is built', () => {
    const variation = { key: 'London_System', name: 'London System', puzzles: 4, percentDone: 50, packages: [] }
    expect(openingsText({
      preparing: false, low: 1600, high: 2000,
      openings: [{ key: 'london', name: 'London System', side: 'white', percentDone: 50, variations: [variation] }],
    })).toBe('London System 50% done')
  })
})
