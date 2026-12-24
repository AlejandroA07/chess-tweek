import { describe, expect, it } from 'vitest'

import type { GameMove, GuidedGame } from './guidedGameApi'
import { replyNote, savedSummary } from './guidedGameText'

const game = { openingPlies: 0, opponent: { kind: 'common_replies', from: 1, to: 1 } } as GuidedGame

function reply(rank: number, listed: number, games: number) {
  return { ply: 1, byOwner: false, manual: false, reply: { rank, listed, games } } as unknown as GameMove
}

describe('replyNote', () => {
  it('keeps the reply count and the game count apart', () => {
    expect(replyNote(reply(1, 12, 240_528_673), game)).toBe('most played of 12 replies · 240,528,673 games')
  })

  it('names a single reply and a single game', () => {
    expect(replyNote(reply(1, 1, 1), game)).toBe('most played of 1 reply · 1 game')
  })
})

describe('savedSummary', () => {
  it('counts one of each error in the singular', () => {
    const entry = {
      ownerSide: 'black', rating: 1500, opponent: { kind: 'common_replies', from: 1, to: 1 }, plies: 6,
      phase: 'finished', result: 'stopped', inaccuracies: 1, mistakes: 1, blunders: 2, retries: 0,
    } as unknown as Parameters<typeof savedSummary>[0]
    expect(savedSummary(entry)).toContain('; 1 inaccuracy, 1 mistake, 2 blunders')
  })
})
