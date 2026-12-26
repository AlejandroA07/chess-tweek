import { describe, expect, it } from 'vitest'
import { createHistory, stepFen } from './boardRules'

const fenAfter = (fen: string, ...moves: string[]) => stepFen(createHistory(fen, null, moves)[moves.length])

describe('stepFen', () => {
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

  it('writes a position back as it was read', () => {
    expect(fenAfter(START)).toBe(START)
  })

  it('keeps the en passant square, castling rights and side to move', () => {
    expect(fenAfter(START, 'e2e4')).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1')
    expect(fenAfter(START, 'e2e4', 'e7e5', 'e1e2')).toBe('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPPKPPP/RNBQ1BNR b kq - 0 1')
  })

  it('writes castling and a promotion', () => {
    expect(fenAfter('4k3/P7/8/8/8/8/8/4K2R w K - 0 1', 'e1g1', 'e8d7', 'a7a8n'))
      .toBe('N7/3k4/8/8/8/8/8/5RK1 b - - 0 1')
  })
})
