import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ThinkingPractice, thinkingRoute } from './ThinkingPractice'

const PRACTICE = '/api/training/thinking-practice'
const LOOP = '/api/training/puzzle-loop'
const FEN = 'r3k3/8/8/8/8/8/8/3QK3 w - - 2 30'
const PREVIOUS = 'r3k3/r7/8/8/8/8/8/3QK3 b - - 1 29'
const NEXT_FEN = '3rk3/8/8/3Q4/8/8/8/4K3 w - - 4 31'

type Handler = (url: string, init?: RequestInit) => Response | undefined

describe('PuzzleLoop', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.sessionStorage.clear()
  })
  afterEach(() => vi.unstubAllGlobals())

  it('has its own route and is offered on the Thinking Practice home', () => {
    expect(thinkingRoute('#/training/thinking/loop')).toEqual({ kind: 'loop' })
    expect(thinkingRoute('#/training/thinking/loop/1')).toBeNull()
    vi.stubGlobal('fetch', vi.fn(async () => json(catalog())))
    render(<ThinkingPractice connectionState="connected" route={{ kind: 'home' }} onSessionFailure={vi.fn()} />)

    expect(screen.getByRole('link', { name: 'Open Puzzle Loop' })).toHaveAttribute('href', '#/training/thinking/loop')
    expect(screen.queryByText('Planned')).not.toBeInTheDocument()
  })

  it('explains what is practised and where positions come from', async () => {
    stubFetch([], () => undefined, { ownPuzzlePositions: 0 })
    renderLoop()

    expect(await screen.findByRole('heading', { name: 'What you are practising' })).toBeInTheDocument()
    expect(screen.getByText('None yet. Analyze one of your games under Games to add them.')).toBeInTheDocument()
    expect(screen.getByText('5 positions from your analyzed games where the analysis flagged no error or tactic.')).toBeInTheDocument()
    expect(screen.getByText('Lichess puzzles rated 1400–1799.')).toBeInTheDocument()
    expect(screen.getByText(/shown only after your last move in it/)).toBeInTheDocument()
    expect(screen.getByText('2 positions finished; 1 independent checked answer.')).toBeInTheDocument()
  })

  it('asks for a connection without loading account practice', async () => {
    const requests = stubFetch([], () => undefined)
    renderLoop('disconnected')

    expect(await screen.findByRole('heading', { name: 'What you are practising' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Puzzle Loop needs a Lichess connection')
    expect(screen.queryByRole('button', { name: 'Start Puzzle Loop' })).not.toBeInTheDocument()
    expect(requests.some((request) => request.includes(LOOP))).toBe(false)
  })

  it('validates and remembers the library rating range', async () => {
    const requests = stubFetch([], (url) => url === `${LOOP}/exercises` ? json(exercise(0), 201) : undefined)
    renderLoop()

    const from = await screen.findByLabelText('From')
    const start = screen.getByRole('button', { name: 'Start Puzzle Loop' })
    fireEvent.change(from, { target: { value: '1750' } })
    expect(screen.getByRole('alert')).toHaveTextContent('The range must be at least 100 points wide.')
    expect(start).toBeDisabled()
    fireEvent.change(from, { target: { value: '300' } })
    expect(screen.getByRole('alert')).toHaveTextContent('Ratings must be between 400 and 3300.')
    fireEvent.change(from, { target: { value: '1500' } })
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '1999' } })
    expect(screen.getByText('Lichess puzzles rated 1500–1999.')).toBeInTheDocument()
    fireEvent.click(start)

    expect(await screen.findByRole('heading', { name: 'Read' })).toBeInTheDocument()
    expect(requests).toContain(`POST ${LOOP}/exercises {"minRating":1500,"maxRating":1999}`)
    expect(JSON.parse(window.localStorage.getItem('chess-tweek.puzzle-loop.range')!)).toEqual({ min: 1500, max: 1999 })
  })

  it('answers each decision with the routine and reveals the source only at the end', async () => {
    const requests = stubFetch([], (url, init) => {
      if (url === `${LOOP}/exercises`) return json(exercise(0), 201)
      if (url === `${LOOP}/exercises/7/decisions/0`) {
        return json(feedback(0, JSON.parse(String(init?.body)).move, { next: exercise(1, NEXT_FEN), source: null }))
      }
      if (url === `${LOOP}/exercises/7/decisions/1`) {
        return json(feedback(1, null, { next: null, source: ownSource() }))
      }
      if (url.endsWith('/self-assessment')) return new Response(null, { status: 204 })
      return undefined
    })
    renderLoop()

    fireEvent.click(await screen.findByRole('button', { name: 'Start Puzzle Loop' }))
    expect(await screen.findByRole('heading', { name: 'Read' })).toBeInTheDocument()
    expect(screen.getByText('29... Ra7')).toBeInTheDocument()
    // The explanation stays beside the board, and nothing reveals the source yet.
    expect(screen.getByRole('heading', { name: 'What you are practising' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Where it came from' })).not.toBeInTheDocument()
    expect(screen.queryByText(/From one of your games|Lichess puzzle [A-Za-z0-9]+,/)).not.toBeInTheDocument()
    expect(screen.queryByText('Qd5')).not.toBeInTheDocument()

    await answerRoutine({ move: ['d1, white queen', 'd5, empty'] })
    fireEvent.click(screen.getByRole('button', { name: 'Commit answer' }))

    expect(await screen.findByRole('heading', { name: 'Your answer is saved' })).toBeInTheDocument()
    expect(screen.getByText('Qd5 is one of the checked answers.', { selector: 'p[data-result]' })).toBeInTheDocument()
    expect(screen.getByText('Recorded as independent practice.')).toBeInTheDocument()
    expect(screen.getByText('30. Qd5 Rd8')).toBeInTheDocument()
    expect(screen.queryByText(/Where it came from/)).not.toBeInTheDocument()
    const first = requests.find((request) => request.startsWith(`POST ${LOOP}/exercises/7/decisions/0`))!
    expect(JSON.parse(first.split('/decisions/0 ')[1])).toEqual({
      helpLevel: 'full',
      answers: {
        read: { text: 'The rook moved.' },
        choose: { text: 'Centralise.' },
        test: { text: '', notSure: true },
        verify: { text: 'd5 is safe.' },
      },
      move: 'd1d5',
    })

    // The own comparison is saved apart from the checked move result.
    fireEvent.change(screen.getByLabelText('Read', { selector: 'select' }), { target: { value: 'partly' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save comparison' }))
    expect(await screen.findByText('Comparison saved.')).toBeInTheDocument()
    expect(requests).toContain(`POST ${LOOP}/exercises/7/decisions/0/self-assessment {"assessments":{"read":"partly"}}`)

    fireEvent.click(screen.getByRole('button', { name: 'Continue to your next move' }))
    const read = await screen.findByRole('heading', { name: 'Read' })
    await waitFor(() => expect(read).toHaveFocus())
    expect(screen.getByText(/The opponent replied Rd8; start again at Read/)).toBeInTheDocument()

    await answerRoutine({ move: null })
    fireEvent.click(screen.getByRole('button', { name: 'Commit answer' }))

    expect(await screen.findByText('You answered Not sure for the move.', { selector: 'p[data-result]' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Where it came from' })).toBeInTheDocument()
    expect(screen.getByText(/From one of your games: a mistake you played on move 30\./)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open the game at this move' }))
      .toHaveAttribute('href', '#/games/lichess/abcdEFGH/ply/59')
    expect(screen.getByRole('button', { name: 'Next position' })).toBeInTheDocument()
    expect(requests.filter((request) => request === `GET ${LOOP}`)).toHaveLength(2)
  })

  it('names a library puzzle after the last move and offers Try again as assisted practice', async () => {
    const requests = stubFetch([], (url) => {
      if (url === `${LOOP}/exercises`) return json(exercise(0), 201)
      if (url === `${LOOP}/exercises/7/decisions/0`) {
        return json(feedback(0, 'd1d1x', { next: null, source: librarySource(), moveResult: 'not_checked' }))
      }
      if (url === `${LOOP}/exercises/7/try-again`) return json({ ...exercise(0), exerciseId: 8, kind: 'assisted', tryAgain: true }, 201)
      return undefined
    })
    renderLoop()

    fireEvent.click(await screen.findByRole('button', { name: 'Start Puzzle Loop' }))
    await answerRoutine({ move: ['d1, white queen', 'd5, empty'] })
    fireEvent.click(screen.getByRole('button', { name: 'Commit answer' }))

    expect(await screen.findByText(/is not among the checked answers. That does not make it wrong/)).toBeInTheDocument()
    expect(screen.getByText(/Lichess puzzle Ab12C, rated 1620\. Themes: back rank mate, fork\./)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open the puzzle on Lichess' }))
      .toHaveAttribute('href', 'https://lichess.org/training/Ab12C')

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'Read' })).toBeInTheDocument()
    expect(screen.getByText('Assisted')).toBeInTheDocument()
    expect(requests).toContain(`POST ${LOOP}/exercises/7/try-again`)
  })

  it('says only what the analysis flagged for an ordinary move', async () => {
    stubFetch([], (url) => {
      if (url === `${LOOP}/exercises`) return json(exercise(0), 201)
      if (url === `${LOOP}/exercises/7/decisions/0`) {
        return json(feedback(0, null, { next: null, source: { ...ownSource(), kind: 'ordinary', label: 'none' } }))
      }
      return undefined
    })
    renderLoop()

    fireEvent.click(await screen.findByRole('button', { name: 'Start Puzzle Loop' }))
    await answerRoutine({ move: null })
    fireEvent.click(screen.getByRole('button', { name: 'Commit answer' }))

    expect(await screen.findByText(
      /an ordinary move on move 30, where the analysis flagged no error, tactic, or mate\./)).toBeInTheDocument()
    expect(screen.queryByText(/nothing to find|no tactic, error, or mate to find/)).not.toBeInTheDocument()
  })

  it('continues an unfinished position and keeps its draft', async () => {
    const requests = stubFetch([], (url) => url === `${LOOP}/current` ? json(exercise(0)) : undefined, { openExerciseId: 7 })
    const first = renderLoop()

    expect(await screen.findByText(/leaves the unfinished one unanswered/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Continue where you left off' }))
    fireEvent.change(await screen.findByLabelText('Your reasoning'), { target: { value: 'Kept.' } })
    first.unmount()

    renderLoop()
    fireEvent.click(await screen.findByRole('button', { name: 'Continue where you left off' }))
    expect(await screen.findByLabelText('Your reasoning')).toHaveValue('Kept.')
    expect(requests.filter((request) => request === `GET ${LOOP}/current`)).toHaveLength(2)
  })

  it('explains an empty pool, a stale answer, and a failed save', async () => {
    let commitStatus: 'stale' | 'failed' = 'failed'
    stubFetch([], (url) => {
      if (url === `${LOOP}/exercises`) {
        return window.localStorage.getItem('fail-start') === 'yes'
          ? json({ error: 'loop_no_position' }, 404)
          : json(exercise(0), 201)
      }
      if (url === `${LOOP}/exercises/7/decisions/0`) {
        return commitStatus === 'stale' ? json({ error: 'attempt_finished' }, 409) : json({ error: 'training_unavailable' }, 503)
      }
      return undefined
    })
    window.localStorage.setItem('fail-start', 'yes')
    renderLoop()

    fireEvent.click(await screen.findByRole('button', { name: 'Start Puzzle Loop' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No position is available. Analyze one of your games under Games')

    window.localStorage.setItem('fail-start', 'no')
    fireEvent.click(screen.getByRole('button', { name: 'Start Puzzle Loop' }))
    await answerRoutine({ move: null })
    fireEvent.click(screen.getByRole('button', { name: 'Commit answer' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Your answer could not be saved. Your draft is kept')
    expect(screen.getByLabelText('Your reasoning')).toHaveValue('d5 is safe.')

    commitStatus = 'stale'
    fireEvent.click(screen.getByRole('button', { name: 'Commit answer' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('This position was already answered or replaced')
  })

  it('hands a lost session to the shell', async () => {
    stubFetch([], (url) => url === LOOP ? json({ error: 'not_connected' }, 401) : undefined)
    const onSessionFailure = vi.fn()
    render(<ThinkingPractice connectionState="connected" route={{ kind: 'loop' }} onSessionFailure={onSessionFailure} />)

    await waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
  })
})

function renderLoop(connectionState: 'connected' | 'disconnected' = 'connected') {
  return render(<ThinkingPractice connectionState={connectionState} route={{ kind: 'loop' }} onSessionFailure={vi.fn()} />)
}

/** Answers Read, Choose, Test, and Verify; Test is Not sure. A null move answers Not sure. */
async function answerRoutine({ move }: { move: [string, string] | null }) {
  fireEvent.change(await screen.findByLabelText('Your reasoning'), { target: { value: 'The rook moved.' } })
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  await screen.findByRole('heading', { name: 'Choose' })
  fireEvent.change(screen.getByLabelText('Your reasoning'), { target: { value: 'Centralise.' } })
  if (move === null) {
    fireEvent.click(screen.getByLabelText('Not sure of a move'))
  } else {
    fireEvent.click(screen.getByRole('button', { name: move[0] }))
    fireEvent.click(screen.getByRole('button', { name: move[1] }))
  }
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  await screen.findByRole('heading', { name: 'Test' })
  fireEvent.click(screen.getByLabelText('Not sure'))
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  await screen.findByRole('heading', { name: 'Verify' })
  fireEvent.change(screen.getByLabelText('Your reasoning'), { target: { value: 'd5 is safe.' } })
}

function stubFetch(requests: string[], handler: Handler, overrides: object = {}) {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input.toString()
    requests.push(`${init?.method ?? 'GET'} ${url} ${init?.body ?? ''}`.trim())
    const handled = handler(url, init)
    if (handled !== undefined) return handled
    if (url === PRACTICE) return json(catalog())
    if (url === `${PRACTICE}/progress`) return json({ contentVersion: 1, positions: {} })
    if (url === LOOP) return json(overview(overrides))
    throw new Error(`Unexpected request: ${url}`)
  }))
  return requests
}

function overview(overrides: object) {
  return {
    ownPuzzlePositions: 3,
    ordinaryPositions: 5,
    libraryAvailable: true,
    defaultRange: { min: 1400, max: 1799 },
    ratingLimits: { lowest: 400, highest: 3300, minSpan: 99 },
    counts: { finishedExercises: 2, committedDecisions: 3, independentCheckedAnswers: 1, notSure: 1 },
    openExerciseId: null,
    ...overrides,
  }
}

function exercise(decisionIndex: number, fen = FEN) {
  return {
    exerciseId: 7,
    decisionIndex,
    previousFen: decisionIndex === 0 ? PREVIOUS : '3rk3/r7/8/3Q4/8/8/8/4K3 b - - 3 30',
    lastMove: decisionIndex === 0 ? 'a8a7' : 'a8d8',
    lastMoveSan: decisionIndex === 0 ? 'Ra7' : 'Rd8',
    fen,
    orientation: 'white',
    kind: 'independent',
    tryAgain: false,
    range: { min: 1400, max: 1799 },
  }
}

function feedback(
  decisionIndex: number,
  move: string | null,
  { next, source, moveResult }: { next: unknown; source: unknown; moveResult?: string },
) {
  return {
    exerciseId: 7,
    decisionIndex,
    move: move === null ? null : 'd1d5',
    moveSan: move === null ? null : 'Qd5',
    moveResult: moveResult ?? (move === null ? 'not_sure' : 'checked_answer'),
    kind: 'independent',
    acceptedMoves: ['d1d5'],
    acceptedMovesSan: ['Qd5'],
    referenceLine: ['d1d5', 'a7d7'],
    referenceLineSan: ['Qd5', 'Rd8'],
    next,
    source,
  }
}

function ownSource() {
  return {
    kind: 'own_puzzle', gameSource: 'lichess', gameId: 'abcdEFGH', ply: 59, label: 'mistake',
    phase: 'middlegame', openingName: null, puzzleId: null, rating: null, themes: [], gameUrl: null,
  }
}

function librarySource() {
  return {
    kind: 'library', gameSource: null, gameId: null, ply: null, label: null, phase: null,
    openingName: null, puzzleId: 'Ab12C', rating: 1620, themes: ['backRankMate', 'fork'],
    gameUrl: 'https://lichess.org/abcdEFGH#59',
  }
}

function catalog() {
  return {
    key: 'thinking-practice',
    version: 1,
    title: 'Thinking Practice',
    attribution: 'Positions from Lichess, released under CC0.',
    routine: [
      { key: 'read', title: 'Read', cue: 'What changed?', questions: ['What changed after the move?'] },
      { key: 'choose', title: 'Choose', cue: 'Which move, and why?', questions: ['Which useful move?'] },
      { key: 'test', title: 'Test', cue: 'Their best reply?', questions: ['What is their best reply?'] },
      { key: 'verify', title: 'Verify', cue: 'Is it safe?', questions: ['Is the square safe?'] },
    ],
    themes: [{ key: 'threat', title: 'Answer a threat', description: 'Deal with it first.' }],
    positions: [{
      key: 'threat-full-routine',
      theme: 'threat',
      stage: 'full_routine',
      source: { kind: 'lichess-game', gameId: 'abcdEFGH', puzzleId: null, ply: 58 },
      previousFen: PREVIOUS,
      lastMove: 'a8a7',
      lastMoveSan: 'Ra7',
      fen: FEN,
      orientation: 'white',
      givenSteps: {},
      workedReference: null,
    }],
  }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
