import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '../../test/render'
import { FRAME_MS, IDEA_MS, WhyBest } from './WhyBest'
import { whyStory } from './whyStory'
import type { JudgedMove, Ply, Tactic } from './reviewData'

const line = (loss: number, pv: string[], pvSan: string[]) => ({
  move: pv[0], moveSan: pvSan[0], cp: -28, mate: null, win: 3, draw: 997 - loss, loss, pv, pvSan,
})

// 6...e6 instead of 6...Bf5 7.Bxf5 Qa5+, which forks the king and the bishop.
const mistake = {
  ply: 12, san: 'e6', uci: 'e7e6', fenBefore: 'rnbqkb1r/pp2pppp/2p5/8/3PB3/8/PPP2PPP/R1BQK1NR b KQkq - 0 6',
  phase: 'opening', pass: 'deep', label: 'mistake', mateEvent: 'none', playedBest: false, bestMove: 'c8f5', bestMoveSan: 'Bf5',
  expectedBefore: 964, expectedAfter: 581, loss: 383, afterTerminal: 'none',
  before: [line(39, ['c8f5', 'e4f5', 'd8a5', 'c1d2', 'a5f5', 'g1f3'], ['Bf5', 'Bxf5', 'Qa5+', 'Bd2', 'Qxf5', 'Nf3'])],
  after: [line(10, ['g1f3', 'b8d7', 'd1e2'], ['Nf3', 'Nd7', 'Qe2'])],
  tactics: [{ theme: 'fork', kind: 'missed', piece: 'queen', square: 'a5', targets: ['e1', 'f5'], lineIndex: 2 }],
} as unknown as JudgedMove
const plies = Array.from({ length: 12 }, (_, index) => ({
  ply: index + 1, color: index % 2 === 0 ? 'white' : 'black', san: 'x', uci: 'a2a3',
  fen: index === 11 ? 'rnbqkb1r/pp3ppp/2p1p3/8/3PB3/8/PPP2PPP/R1BQK1NR w KQkq - 0 7' : '8/8/8/8/8/8/8/8 w - - 0 1',
})) as Ply[]

function story(overrides: Partial<JudgedMove> = {}) {
  const told = whyStory({ ...mistake, ...overrides }, plies, 'You')
  if (told === null) throw new Error('No story')
  return told
}
const tactic = (values: Partial<Tactic>) => [{ ...mistake.tactics[0], ...values }] as Tactic[]

describe('what Show me why tells', () => {
  it('follows the played move, then the best one up to the fork and what it wins', () => {
    const { frames, readMore } = story()
    expect(frames.map((frame) => `${frame.part}: ${frame.caption}`)).toEqual([
      'played: You played 6… e6.', 'played: After 6… e6:', 'played: 7. Nf3.', 'played: 7… Nd7.', 'played: 8. Qe2.',
      'best: Best was 6… Bf5.', 'best: 6… Bf5.', 'best: 7. Bxf5.', 'best: 7… Qa5+.', 'best: 8. Bd2.', 'best: 8… Qxf5.',
    ])
    expect(frames.filter((frame) => frame.idea !== null)).toEqual([frames[8]])
    expect(frames[8]).toMatchObject({ idea: 'Fork: king and bishop', pointers: ['a5e1', 'a5f5'], spots: ['a5', 'e1', 'f5'] })
    // The bar goes from White slightly better to White clearly better.
    expect(frames[0].evaluation.whiteExpected).toBe(2_000 - (2 * 3 + 958))
    expect(readMore).toEqual({ name: 'forks', url: 'https://en.wikipedia.org/wiki/Fork_(chess)' })
  })

  it('finds the fork of an analysis that kept no place for it, and shows an undefended piece before it is taken', () => {
    expect(story({ tactics: tactic({ lineIndex: null }) }).frames[8].idea).toBe('Fork: king and bishop')
    const hanging = story({ tactics: tactic({ theme: 'hanging_piece', kind: 'allowed', piece: 'bishop', square: 'e4', targets: [], lineIndex: null }) })
    expect(hanging.frames[1]).toMatchObject({ idea: 'Undefended bishop', spots: ['e4'], pointers: [] })
  })

  it('says that no tactic was found and gives no reason or link', () => {
    const { frames, readMore } = story({ tactics: [] })
    expect(frames.every((frame) => frame.idea === null)).toBe(true)
    expect(frames[frames.length - 1].caption).toBe('8. Bd2. The analysis found no tactic here: compare where the two lines lead.')
    expect(readMore).toBeNull()
  })

  it('has nothing to tell without a best line, and tells of a stalemate without a reply', () => {
    expect(whyStory({ ...mistake, before: [] }, plies, 'You')).toBeNull()
    const drawn = story({ after: [], afterTerminal: 'stalemate', expectedAfter: 1_000 })
    expect(drawn.frames[1]).toMatchObject({ caption: 'After 6… e6 the game is drawn by stalemate.', evaluation: { whiteExpected: 1_000 } })
    expect(drawn.frames[2].part).toBe('best')
  })
})

describe('Show me why on the board', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('plays by itself, waits longer at the idea, and pauses, steps and plays again', () => {
    const { container } = render(<WhyBest story={story()} orientation="black" closeLabel="Back" onClose={() => {}} />)
    for (let step = 0; step < 8; step += 1) act(() => void vi.advanceTimersByTime(FRAME_MS))
    expect(screen.getByRole('heading', { name: 'With the best move' })).toBeInTheDocument()
    expect(screen.getByText('Fork: king and bishop')).toBeInTheDocument()
    expect(container.querySelectorAll('[data-spot]')).toHaveLength(3)
    act(() => void vi.advanceTimersByTime(IDEA_MS - 1))
    expect(screen.getByText('Fork: king and bishop')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    act(() => void vi.advanceTimersByTime(IDEA_MS))
    expect(screen.getByText('Fork: king and bishop')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Previous move' }))
    expect(screen.getByText('7. Bxf5.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Last position' }))
    fireEvent.click(screen.getByRole('button', { name: 'Play again' }))
    expect(screen.getByText('You played 6… e6.')).toBeInTheDocument()
    act(() => void vi.advanceTimersByTime(FRAME_MS))
    expect(screen.getByText('After 6… e6:')).toBeInTheDocument()
  })
})
