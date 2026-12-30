import { describe, expect, it } from 'vitest'

import { playersAt, savedSummary } from './guidedGameText'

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

describe('playersAt', () => {
  it.each([
    [400, 0, 'up to 999'],
    [1000, 1000, '1000–1199'],
    [1500, 1400, '1400–1599'],
    [1599, 1400, '1400–1599'],
    [1600, 1600, '1600–1799'],
    [1632, 1600, '1600–1799'],
    [2350, 2200, '2200–2499'],
    [3200, 2500, '2500 and up'],
  ])('takes the Lichess group that %i is in', (rating, group, text) => {
    expect(playersAt(rating)).toEqual({ groups: [group], text })
  })
})
