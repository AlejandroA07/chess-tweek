import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '../../test/render'
import { requestBody, requestUrl, settle } from '../../test/fetchStub'
import { GameTest } from './GameTest'
import type { GameReview, JudgedMove } from './reviewData'

const PLIES = [
  ['white', 'e4', 'e2e4', 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'],
  ['black', 'e5', 'e7e5', 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'],
  ['white', 'Bc4', 'f1c4', 'rnbqkbnr/pppp1ppp/8/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR b KQkq - 1 2'],
  ['black', 'Nc6', 'b8c6', 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR w KQkq - 2 3'],
  ['white', 'Nc3', 'b1c3', 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/2N5/PPPP1PPP/R1BQK1NR b KQkq - 3 3'],
] as const
/** The puzzles before 2. Bc4 and before 3. Nc3, each solved by Nf3. */
const PUZZLES = [{ id: 1, ply: 3, list: null }, { id: 2, ply: 5, list: null }]

const review = {
  game: { source: 'lichess', id: 'game0001', ownerColor: 'white' },
  initialFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  plies: PLIES.map(([color, san, uci, fen], index) => ({ ply: index + 1, color, san, uci, fen })),
} as unknown as GameReview

describe('Test mode', () => {
  let calls: string[]
  /** Per attempt, as the server keeps them: finished, and whether the solution was shown. */
  let done: boolean[]
  let revealed: boolean[]
  let nextFailure: { status: number; error: string } | null
  const onFinished = vi.fn()
  const onExit = vi.fn()
  const onSessionFailure = vi.fn()

  beforeEach(() => {
    calls = []
    done = [false, false]
    revealed = [false, false]
    nextFailure = null
    vi.clearAllMocks()
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
      const url = requestUrl(input)
      calls.push(url.replace('/api/training/', ''))
      if (url.endsWith('/games/lichess/game0001/runs')) {
        done = [false, false]
        revealed = [false, false]
        return json(201, { runId: 7, total: 2 })
      }
      if (url.endsWith('/game-runs/7/next')) {
        if (nextFailure !== null) return json(nextFailure.status, { error: nextFailure.error })
        const open = done.indexOf(false)
        if (open < 0) {
          const solved = revealed.filter((shown) => !shown).length
          return json(200, { attempt: null, position: 2, total: 2, result: { solved, passed: solved === 2 } })
        }
        return json(200, { attempt: attempt(open), position: open + 1, total: 2, result: null })
      }
      const action = /attempts\/(\d+)\/(moves|hint|reveal)$/.exec(url)
      if (action !== null) {
        const index = Number(action[1]) - 1
        if (action[2] === 'hint') return json(200, { fromSquare: 'g1' })
        if (action[2] === 'reveal') {
          done[index] = true
          revealed[index] = true
          return json(200, { remainingMoves: ['g1f3'], completion: completion(index, 'hard_to_solve') })
        }
        if (!requestBody(init).includes('g1f3')) {
          return json(200, { outcome: 'wrong', wrongMoves: 1, opponentReply: null, completion: null })
        }
        done[index] = true
        return json(200, { outcome: 'solved', wrongMoves: 0, opponentReply: null, completion: completion(index, 'retiring') })
      }
      throw new Error(`Unexpected request: ${url}`)
    })))
  })

  afterEach(() => vi.unstubAllGlobals())

  function show(judged: JudgedMove[] = []) {
    return render(
      <GameTest review={review} puzzles={PUZZLES} judged={judged} onFinished={onFinished} onExit={onExit} onSessionFailure={onSessionFailure} />,
    )
  }

  it('plays the game to each puzzle, starting its time only there, and passes when all are solved', async () => {
    show()
    expect(await screen.findByRole('heading', { name: 'The game goes on' })).toBeInTheDocument()
    expect(await screen.findByRole('img', { name: 'Position after 1. e4.' }, { timeout: 3_000 })).toBeInTheDocument()
    expect(calls).toEqual(['games/lichess/game0001/runs'])
    expect(await screen.findByRole('heading', { name: 'White to move' }, { timeout: 3_000 })).toHaveFocus()
    expect(screen.getByText(/In the game you played 2\. Bc4\./)).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Questions before you move' })).toBeInTheDocument()
    expect(screen.getByText('Test mode · puzzle 1 of 2')).toBeInTheDocument()

    play('f1', 'c4')
    expect(await screen.findByText(/Not the best move\./)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Hint' }))
    expect(await screen.findByText(/Hint: move the piece on g1\./)).toBeInTheDocument()
    play('g1', 'f3')
    expect(await screen.findByRole('heading', { name: 'Solved' })).toBeInTheDocument()
    expect(onFinished).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Skip to the puzzle' }))
    await screen.findByText(/In the game you played 3\. Nc3\./)
    play('g1', 'f3')
    // The run is finished on the server before Continue, so closing the page cannot lose the tag.
    await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1))
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('heading', { name: 'Test passed' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Back to the review' }))
    expect(onExit).toHaveBeenCalled()
  })

  it('does not pass after Show solution, and runs again from the start', async () => {
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Skip to the puzzle' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Show solution' }))
    expect(await screen.findByRole('heading', { name: 'Solution shown' })).toBeInTheDocument()
    expect(screen.getByText(/does not count as solved in this run/)).toHaveTextContent('Training List: Hard to Solve.')
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Skip to the puzzle' }))
    await screen.findByText(/In the game you played 3\. Nc3\./)
    play('g1', 'f3')
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('heading', { name: 'Test finished' })).toBeInTheDocument()
    expect(screen.getByText(/You solved 1 of 2\./)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Run again' }))
    expect(await screen.findByRole('heading', { name: 'The game goes on' })).toBeInTheDocument()
    expect(calls.filter((call) => call.endsWith('/runs'))).toHaveLength(2)
  })

  it('shows why the best move is best once the puzzle is done, and not before', async () => {
    const line = (pv: string[], pvSan: string[]) => ({ move: pv[0], moveSan: pvSan[0], cp: 20, mate: null, win: 100, draw: 850, loss: 50, pv, pvSan })
    const moves = [{
      ply: 3, san: 'Bc4', uci: 'f1c4', fenBefore: PLIES[1][3], label: 'mistake', afterTerminal: 'none', tactics: [],
      expectedAfter: 900, before: [line(['g1f3', 'b8c6'], ['Nf3', 'Nc6'])], after: [line(['b8c6'], ['Nc6'])],
    }] as unknown as JudgedMove[]
    show(moves)
    fireEvent.click(await screen.findByRole('button', { name: 'Skip to the puzzle' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Hint' }))
    await screen.findByText(/Hint: move the piece on g1/)
    expect(screen.queryByRole('button', { name: 'Show me why' })).not.toBeInTheDocument()
    play('g1', 'f3')
    fireEvent.click(await screen.findByRole('button', { name: 'Show me why' }))
    const why = screen.getByRole('region', { name: 'Show me why' })
    expect(why).toHaveTextContent('You played 2. Bc4.')
    fireEvent.click(screen.getByRole('button', { name: 'Back to the puzzle' }))
    expect(screen.queryByRole('region', { name: 'Show me why' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show me why' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('heading', { name: 'The game goes on' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Show me why' })).not.toBeInTheDocument()
  })

  it('continues after a failed request, starts over when the run was replaced, and reports a lost session', async () => {
    nextFailure = { status: 503, error: 'training_unavailable' }
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Skip to the puzzle' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Test mode could not continue. Try again.')
    nextFailure = { status: 404, error: 'session_not_found' }
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText(/another Test mode run was started/)).toBeInTheDocument()
    nextFailure = { status: 401, error: 'not_connected' }
    fireEvent.click(screen.getByRole('button', { name: 'Start again' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Skip to the puzzle' }))
    await waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
  })

  it('names the sides of an imported game by color and turns the board to the solver', async () => {
    const imported = { ...review, game: { source: 'import', id: 'a1b2c3d4e5f6g7h8', ownerColor: 'white' } } as unknown as GameReview
    const blackPuzzle = {
      attemptId: 1,
      puzzle: { id: 1, label: 'mistake', phase: 'opening', opening: null, gamePlayedAt: '2026-12-25T10:00:00Z', tactics: [],
        sourceGame: { source: 'import', gameId: 'a1b2c3d4e5f6g7h8', ply: 2 } },
      positionFen: PLIES[0][3],
      previousMove: 'e2e4',
      solverMoves: 1,
    }
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => requestUrl(input).endsWith('/runs')
      ? json(201, { runId: 7, total: 1 })
      : json(200, { attempt: blackPuzzle, position: 1, total: 1, result: null }))))
    render(<GameTest review={imported} puzzles={[{ id: 1, ply: 2, list: null }]} judged={[]} onFinished={onFinished} onExit={onExit}
      onSessionFailure={onSessionFailure} />)
    expect(await screen.findByRole('heading', { name: 'Black to move' }, { timeout: 3_000 })).toBeInTheDocument()
    expect(screen.getByText(/In the game Black played 1… e5\./)).toBeInTheDocument()
    // Black solves, so h1 is the first square drawn.
    expect(screen.getAllByRole('button', { name: /^[a-h][1-8], / })[0]).toHaveAccessibleName(/^h1, /)
  })
})

function play(from: string, to: string) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${from}, white`) }))
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${to},`) }))
}

function attempt(index: number) {
  const { id, ply } = PUZZLES[index]
  return {
    attemptId: index + 1,
    puzzle: {
      id, label: 'mistake', phase: 'opening', openingFamily: null, openingName: null, tactics: [],
      sourceGame: { source: 'lichess', gameId: 'game0001', ply }, gamePlayedAt: '2026-11-20T18:00:00Z',
    },
    positionFen: PLIES[ply - 2][3],
    previousMove: PLIES[ply - 2][2],
    ownerMoves: 1,
    fastSolveLimitMillis: 20_000,
    currentList: null,
  }
}

function completion(index: number, list: string) {
  return {
    previousList: null, list, successes: 0, strikes: 0, wrongMoves: 0, hintUsed: false, elapsedMillis: 4_000,
    fastSolveLimitMillis: 20_000, sourceGame: { source: 'lichess', gameId: 'game0001', ply: PUZZLES[index].ply },
  }
}

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
