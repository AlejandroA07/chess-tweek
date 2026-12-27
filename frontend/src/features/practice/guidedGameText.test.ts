import { describe, expect, it } from 'vitest'

import { savedSummary } from './guidedGameText'

describe('savedSummary', () => {
  it('counts one of each error in the singular', () => {
    const entry = {
      ownerSide: 'black', rating: 1500, opponent: { kind: 'common_replies', from: 1, to: 1 }, plies: 6,
      phase: 'finished', result: 'stopped', inaccuracies: 1, mistakes: 1, blunders: 2, retries: 0,
    } as unknown as Parameters<typeof savedSummary>[0]
    expect(savedSummary(entry)).toContain('; 1 inaccuracy, 1 mistake, 2 blunders')
  })
})
