import { describe, expect, it } from 'vitest'

import { lastMoveText, movesText } from './moveCount'

describe('movesText', () => {
  it('counts a turn for each side as one move', () => {
    expect(movesText(0)).toBe('0 moves')
    expect(movesText(1)).toBe('1 move')
    expect(movesText(2)).toBe('1 move')
    expect(movesText(3)).toBe('2 moves')
    expect(movesText(4)).toBe('2 moves')
  })
})

describe('lastMoveText', () => {
  it('numbers White’s and Black’s last move from the position after it', () => {
    expect(lastMoveText('rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1', 'd4')).toBe('1. d4')
    expect(lastMoveText('rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 2', 'd5')).toBe('1… d5')
    expect(lastMoveText('rnbqkbnr/ppp1pppp/8/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR b KQkq - 1 2', 'Bf4')).toBe('2. Bf4')
  })
})
