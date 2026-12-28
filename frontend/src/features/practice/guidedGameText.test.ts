import { describe, expect, it } from 'vitest'

import { savedSummary } from './guidedGameText'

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
