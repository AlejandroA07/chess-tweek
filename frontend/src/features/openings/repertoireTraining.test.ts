import { afterEach, describe, expect, it } from 'vitest'
import { playUci } from '../../shared/chess/boardPosition'
import { START_FEN } from './explorerRoutes'
import type { Repertoire } from './repertoireApi'
import {
  distinctLines, judgeMove, linesOf, mostCommon, NEW_ROUND, nextMoves, savedRound, saveRound, shownSteps, withMove, type TrainingRound,
} from './repertoireTraining'

/** A repertoire for White that holds these lines from the first move; UCI stands in for SAN. */
function repertoire(...lines: string[]): Repertoire {
  const moves = new Map<string, Repertoire['moves'][number]>()
  for (const line of lines) {
    let from = START_FEN
    line.split(' ').forEach((uci, index) => {
      const to = playUci(from, uci)!
      moves.set(`${from} ${uci}`, { from, uci, san: uci, to, ownerMove: index % 2 === 0 })
      from = to
    })
  }
  return {
    repertoire: {
      id: 1, name: 'Test', subname: '', note: '', color: 'white', startMoves: [], moveCount: moves.size, coverageTarget: 1000, updatedAt: '',
    },
    startFen: START_FEN, startUci: [], moves: [...moves.values()],
  }
}

const ids = (value: Repertoire) => linesOf(value, []).map((line) => line.id)
const round = (moves: string, ...done: string[]): TrainingRound => ({ done, moves: moves === '' ? [] : moves.split(' ') })
const ucis = (steps: { uci: string }[]) => steps.map((step) => step.uci)

describe('repertoire training', () => {
  afterEach(() => sessionStorage.clear())

  it('makes one line for every end of the repertoire', () => {
    expect(ids(repertoire('d2d4 d7d5 c1f4', 'd2d4 g8f6 c1f4 e7e6'))).toEqual(['d2d4,d7d5,c1f4', 'd2d4,g8f6,c1f4,e7e6'])
    expect(ids({ ...repertoire('d2d4'), moves: [] })).toEqual([])
  })

  it('starts every line at the first move of the game', () => {
    const after = playUci(START_FEN, 'e2e4')!
    const to = playUci(after, 'c7c6')!
    const value: Repertoire = {
      ...repertoire('d2d4'), startFen: after, startUci: ['e2e4'], moves: [{ from: after, uci: 'c7c6', san: 'c6', to, ownerMove: true }],
    }
    expect(linesOf(value, [{ uci: 'e2e4', san: 'e4', fen: after }]).map((line) => line.id)).toEqual(['e2e4,c7c6'])
  })

  it('trains what follows a shared position once, without losing a move', () => {
    // Both orders reach the same position, from which two replies are saved.
    const lines = linesOf(repertoire('d2d4 d7d5 c2c4 e7e6 b1c3', 'c2c4 e7e6 d2d4 d7d5 b1c3', 'd2d4 d7d5 c2c4 e7e6 g1f3'), [])
    expect(lines.map((line) => line.id)).toEqual(['d2d4,d7d5,c2c4,e7e6,b1c3', 'd2d4,d7d5,c2c4,e7e6,g1f3', 'c2c4,e7e6,d2d4,d7d5,b1c3'])
  })

  it('ends a line that would come back to a position it passed', () => {
    // playUci drops the castling rights, so only the second time round is the same position.
    expect(ids(repertoire('g1f3 g8f6 f3g1 f6g8 g1f3'))).toEqual(['g1f3,g8f6,f3g1,f6g8'])
  })

  it('stays small when many move orders meet', () => {
    // Four independent moves each, in every order: 576 orders, far fewer positions.
    const white = ['a2a3', 'c2c3', 'e2e3', 'g2g3']
    const black = ['a7a6', 'c7c6', 'e7e6', 'g7g6']
    const orders = (moves: string[]): string[][] => moves.length === 0 ? [[]]
      : moves.flatMap((move) => orders(moves.filter((other) => other !== move)).map((rest) => [move, ...rest]))
    const value = repertoire(...orders(white).flatMap((own) => orders(black).map((other) =>
      own.flatMap((move, index) => [move, other[index]]).join(' '))))
    const lines = linesOf(value, [])
    expect(lines.length).toBeLessThanOrEqual(value.moves.length)
    const trained = new Set(lines.flatMap((line) => line.steps.map((step) => step.fen)))
    expect(value.moves.every((move) => trained.has(move.to))).toBe(true)
  })

  it('offers only replies that lead to an unfinished line', () => {
    const lines = linesOf(repertoire('d2d4 d7d5 c1f4', 'd2d4 g8f6 c1f4'), [])
    expect(ucis(nextMoves(lines, round('d2d4')))).toEqual(['d7d5', 'g8f6'])
    expect(ucis(nextMoves(lines, round('d2d4', 'd2d4,d7d5,c1f4')))).toEqual(['g8f6'])
    expect(nextMoves(lines, round('', 'd2d4,d7d5,c1f4', 'd2d4,g8f6,c1f4'))).toEqual([])
  })

  it('tells a right move from a wrong one, a finished one and another move order', () => {
    const lines = distinctLines([
      ...linesOf(repertoire('d2d4 d7d5 c1f4'), []), ...linesOf(repertoire('d2d4 d7d5 g1f3', 'g1f3 d7d5 d2d4 e7e6'), []),
    ])
    expect(judgeMove(lines, round(''), 'e2e4')).toBe('wrong')
    expect(judgeMove(lines, round('d2d4 d7d5'), 'c1f4')).toBe('right')
    expect(judgeMove(lines, round('d2d4 d7d5', 'd2d4,d7d5,c1f4'), 'c1f4')).toBe('finished')
    expect(judgeMove(lines, round('d2d4 d7d5'), 'a2a3')).toBe('wrong')
    const other = linesOf(repertoire('g1f3 d7d5 d2d4 g8f6 c1f4', 'd2d4 d7d5 g1f3 g8f6 c1f4'), [])
    const shorter = other.map((line, index) => index === 1 ? { ...line, steps: line.steps.slice(0, 4), id: 'short' } : line)
    expect(judgeMove(shorter, round('d2d4 d7d5 g1f3 g8f6'), 'c1f4')).toBe('other_order')
  })

  it('finishes a line only with its last move', () => {
    const lines = linesOf(repertoire('d2d4 d7d5 c1f4'), [])
    const before = withMove(lines, withMove(lines, NEW_ROUND, 'd2d4'), 'd7d5')
    expect(before).toEqual(round('d2d4 d7d5'))
    expect(withMove(lines, before, 'c1f4')).toEqual(round('d2d4 d7d5 c1f4', 'd2d4,d7d5,c1f4'))
  })

  it('goes on to a longer line of another repertoire that starts the same', () => {
    const lines = distinctLines([
      ...linesOf(repertoire('d2d4 d7d5 c1f4'), []), ...linesOf(repertoire('d2d4 d7d5 c1f4 g8f6'), []), ...linesOf(repertoire('d2d4 d7d5 c1f4'), []),
    ])
    expect(lines).toHaveLength(2)
    const after = withMove(lines, round('d2d4 d7d5'), 'c1f4')
    expect(after.done).toEqual(['d2d4,d7d5,c1f4'])
    expect(ucis(nextMoves(lines, after))).toEqual(['g8f6'])
  })

  it('picks the reply with the most games, and saved order without counts', () => {
    const replies = [{ uci: 'd7d5', san: 'd5', fen: '' }, { uci: 'g8f6', san: 'Nf6', fen: '' }]
    expect(mostCommon(replies, new Map([['d7d5', 10], ['g8f6', 20]])).uci).toBe('g8f6')
    expect(mostCommon(replies, new Map()).uci).toBe('d7d5')
  })

  it('keeps a round in the session and ignores storage it cannot read', () => {
    saveRound('one', round('d2d4', 'x'))
    expect(savedRound('one')).toEqual(round('d2d4', 'x'))
    expect(savedRound('two')).toEqual(NEW_ROUND)
    for (const broken of ['{', 'null', '{"done":[1],"moves":[]}', '{"done":[]}', '[]']) {
      sessionStorage.setItem('repertoire-training-round one', broken)
      expect(savedRound('one')).toEqual(NEW_ROUND)
    }
  })

  it('knows when an edit took the moves on the board away', () => {
    const lines = linesOf(repertoire('d2d4 d7d5 c1f4'), [])
    expect(shownSteps(lines, ['d2d4', 'd7d5'])?.map((step) => step.uci)).toEqual(['d2d4', 'd7d5'])
    expect(shownSteps(lines, ['e2e4'])).toBeNull()
  })
})
