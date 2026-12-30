import { describe, expect, it } from 'vitest'

import { playersAround, savedSummary } from './guidedGameText'

describe('savedSummary', () => {
  it('counts one of each error in the singular', () => {
    const entry = {
      ownerSide: 'black', rating: 1500, opponent: { kind: 'common_replies', from: 1, to: 1 }, plies: 6,
      phase: 'finished', result: 'stopped', judged: 5, inaccuracies: 1, mistakes: 1, blunders: 2, retries: 0,
    } as unknown as Parameters<typeof savedSummary>[0]
    expect(savedSummary(entry)).toContain('; 1 inaccuracy, 1 mistake, 2 blunders')
  })

  it('says that nothing was judged rather than that there were no errors', () => {
    const entry = {
      ownerSide: 'white', rating: 1500, opponent: { kind: 'common_replies', from: 1, to: 1 }, plies: 6,
      phase: 'finished', result: 'stopped', judged: 0, inaccuracies: 0, mistakes: 0, blunders: 0, retries: 0,
    } as unknown as Parameters<typeof savedSummary>[0]
    expect(savedSummary(entry)).toContain('; no moves judged')
    expect(savedSummary({ ...entry, judged: 3 })).toContain('; no errors among judged moves')
  })
})

describe('playersAround', () => {
  it.each([
    // From 1400 to 1800.
    [1500, [1400, 1600], '1400–1799'],
    [1599, [1400, 1600], '1400–1799'],
    // From 1500 to 1900.
    [1600, [1400, 1600, 1800], '1400–1999'],
    [1632, [1400, 1600, 1800], '1400–1999'],
    [1690, [1400, 1600, 1800], '1400–1999'],
    // From 1600 to 2000.
    [1700, [1600, 1800], '1600–1999'],
    [2350, [2200, 2500], '2200 and up'],
    [1100, [1000, 1200], '1000–1399'],
    [400, [0], 'up to 999'],
    [3200, [2500], '2500 and up'],
  ])('takes the Lichess groups around the hundred of %i', (rating, groups, text) => {
    expect(playersAround(rating)).toEqual({ groups, text })
  })
})
