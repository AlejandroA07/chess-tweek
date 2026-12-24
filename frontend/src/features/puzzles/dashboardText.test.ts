import { describe, expect, it } from 'vitest'
import { openingsText } from './dashboardText'

describe('openingsText', () => {
  it('says the Openings Puzzles are being prepared while the index is built after startup', () => {
    expect(openingsText({ preparing: true, low: 1600, high: 2000, openings: [] }))
      .toBe('Preparing, ready in a few seconds')
  })

  it('points to Settings, where the Lichess puzzles are imported, while no opening has puzzles', () => {
    const variation = { key: 'London_System', name: 'London System', puzzles: 0, percentDone: 0, packages: [] }
    expect(openingsText({
      preparing: false, low: 1600, high: 2000,
      openings: [{ key: 'london', name: 'London System', side: 'white', percentDone: 0, variations: [variation] }],
    })).toBe('No puzzles yet: import the Lichess puzzles in Settings')
  })

  it('gives each opening its percentage done once the index is built', () => {
    const variation = { key: 'London_System', name: 'London System', puzzles: 4, percentDone: 50, packages: [] }
    expect(openingsText({
      preparing: false, low: 1600, high: 2000,
      openings: [{ key: 'london', name: 'London System', side: 'white', percentDone: 50, variations: [variation] }],
    })).toBe('London System 50% done')
  })
})
