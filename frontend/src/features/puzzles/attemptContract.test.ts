import { describe, expect, it } from 'vitest'
import { parseAttemptCore, parseCompletionCore } from './puzzles'

const core = {
  attemptId: 7,
  positionFen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
  ownerMoves: 2,
  fastSolveLimitMillis: 20_000,
  currentList: null,
}

const completion = {
  previousList: null,
  list: 'wrong_moves',
  successes: 0,
  strikes: 0,
  wrongMoves: 1,
  hintUsed: false,
  elapsedMillis: 4_200,
  fastSolveLimitMillis: 20_000,
}

describe('the one Puzzle attempt contract', () => {
  it('reads the common fields of any kind of attempt and ignores the rest', () => {
    expect(parseAttemptCore({ ...core, puzzle: { id: 3 }, previousMove: 'e2e4' })).toEqual(core)
  })

  it('refuses an attempt whose common fields are wrong', () => {
    expect(() => parseAttemptCore({ ...core, ownerMoves: 0 })).toThrow()
    expect(() => parseAttemptCore({ ...core, currentList: 'someday' })).toThrow()
  })

  it('reads the common fields of any completion', () => {
    expect(parseCompletionCore({ ...completion, sourceGame: {} })).toEqual(completion)
    expect(() => parseCompletionCore({ ...completion, strikes: 2 })).toThrow()
  })
})
