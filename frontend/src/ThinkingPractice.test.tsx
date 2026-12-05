import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ThinkingPractice, thinkingRoute } from './ThinkingPractice'

const BASE = '/api/training/thinking-practice'
const FEN = 'r3k3/8/8/8/8/8/8/3QK3 w - - 2 30'
const PREVIOUS = 'r3k3/r7/8/8/8/8/8/3QK3 b - - 1 29'

describe('ThinkingPractice', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.sessionStorage.clear()
  })
  afterEach(() => vi.unstubAllGlobals())

  it('parses only its own routes', () => {
    expect(thinkingRoute('#/training/thinking')).toEqual({ kind: 'home' })
    expect(thinkingRoute('#/training/thinking/guided')).toEqual({ kind: 'guided' })
    expect(thinkingRoute('#/training/thinking/guided/threat-full-routine'))
      .toEqual({ kind: 'position', key: 'threat-full-routine' })
    expect(thinkingRoute('#/training/thinking/guided/Bad_Key')).toBeNull()
    expect(thinkingRoute('#/training')).toBeNull()
  })

  it('shows saved progress on each dashboard card', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = input.toString()
      if (url === BASE) return response(catalog())
      if (url === `${BASE}/progress`) {
        return response({
          contentVersion: 1,
          positions: {
            'threat-prediction': {
              exampleViews: 0, committed: 2, independentCheckedAnswers: 1,
              lastMoveResult: 'checked_answer', lastKind: 'independent',
            },
          },
        })
      }
      if (url === '/api/training/guided-game/games') {
        return response({ ratings: { lowest: 1320, highest: 3190, standard: 1500 }, games: [] })
      }
      if (url === '/api/training/puzzle-loop') {
        return response({
          ownPuzzlePositions: 3, ordinaryPositions: 40, libraryAvailable: true,
          defaultRange: { min: 1200, max: 1800 },
          ratingLimits: { lowest: 400, highest: 3300, minSpan: 99 },
          counts: { finishedExercises: 1, committedDecisions: 4, independentCheckedAnswers: 2, notSure: 0 },
          openExerciseId: 9,
        })
      }
      if (url === '/api/training/courses/grandmaster-thinking-method/progress') {
        return response({
          courseKey: 'grandmaster-thinking-method', contentVersion: 1, completedLessons: 3,
          totalLessons: 12, recommendedLessonKey: 'read-the-last-move', lessons: {},
        })
      }
      throw new Error(`Unexpected request: ${url}`)
    }))
    render(<ThinkingPractice connectionState="connected" route={{ kind: 'home' }} onSessionFailure={vi.fn()} />)

    const card = (title: string) => screen.getByRole('heading', { name: title }).closest('li')!
    expect(await within(card('Guided Game')).findByText('No saved games yet')).toBeInTheDocument()
    // A worked example is read, not answered, so it does not count.
    expect(await within(card('Guided Reasoning')).findByText('1 of 2 positions answered')).toBeInTheDocument()
    expect(await within(card('Puzzle Loop')).findByText('1 exercise finished; one in progress')).toBeInTheDocument()
    expect(await within(card('Grandmaster Thinking Method')).findByText('3 of 12 lessons completed'))
      .toBeInTheDocument()
  })

  it('asks for the Lichess connection instead of loading progress while disconnected', async () => {
    const requests: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      requests.push(input.toString())
      return response(catalog())
    }))
    render(<ThinkingPractice connectionState="disconnected" route={{ kind: 'home' }} onSessionFailure={vi.fn()} />)

    expect(screen.getAllByText('Connect Lichess to see your progress')).toHaveLength(4)
    await waitFor(() => expect(requests).toEqual([BASE]))
  })

  it('waits instead of asking for a connection while the connection is being checked', () => {
    vi.stubGlobal('fetch', vi.fn(async () => response(catalog())))
    render(<ThinkingPractice connectionState="checking" route={{ kind: 'home' }} onSessionFailure={vi.fn()} />)

    expect(screen.queryByText('Connect Lichess to see your progress')).not.toBeInTheDocument()
    expect(screen.getAllByText('Loading…')).toHaveLength(4)
  })

  it('reports a lost session from a dashboard card and says the progress could not be loaded', async () => {
    const onSessionFailure = vi.fn()
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = input.toString()
      if (url === BASE) return response(catalog())
      if (url === '/api/training/courses/grandmaster-thinking-method/progress') {
        return response({ code: 'not_connected' }, 401)
      }
      return response({}, 500)
    }))
    render(<ThinkingPractice connectionState="connected" route={{ kind: 'home' }} onSessionFailure={onSessionFailure} />)

    const course = screen.getByRole('heading', { name: 'Grandmaster Thinking Method' }).closest('li')!
    expect(await within(course).findByText('Could not be loaded')).toBeInTheDocument()
    expect(onSessionFailure).toHaveBeenCalledWith('not_connected')
  })

  it('is the Training dashboard: one card per destination, with no heading or introduction', () => {
    vi.stubGlobal('fetch', vi.fn(async () => response(catalog())))
    render(<ThinkingPractice connectionState="connected" route={{ kind: 'home' }} onSessionFailure={vi.fn()} />)

    // The page title, "Training Dashboard", is the only heading above the cards.
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Thinking Practice' })).not.toBeInTheDocument()
    expect(screen.queryByText(/Nothing here is timed/)).not.toBeInTheDocument()
    // Four cards sit two across.
    expect(screen.getByRole('list', { name: 'Training destinations' })).toHaveAttribute('data-columns', '2')
    const cards = within(screen.getByRole('list', { name: 'Training destinations' })).getAllByRole('listitem')
    expect(cards.map((card) => within(card).getByRole('heading').textContent))
      .toEqual(['Guided Game', 'Guided Reasoning', 'Puzzle Loop', 'Grandmaster Thinking Method'])
    // Every card ends in the same action.
    for (const card of cards) expect(within(card).getByRole('link')).toHaveTextContent(/^Open$/)
    expect(screen.getByRole('link', { name: 'Open Grandmaster Thinking Method' }))
      .toHaveAttribute('href', '#/training')
    expect(screen.getByRole('link', { name: 'Open Guided Reasoning' }))
      .toHaveAttribute('href', '#/training/thinking/guided')
    expect(screen.getByRole('link', { name: 'Open Puzzle Loop' }))
      .toHaveAttribute('href', '#/training/thinking/loop')
    expect(screen.getByRole('link', { name: 'Open Guided Game' }))
      .toHaveAttribute('href', '#/training/thinking/game')
    expect(screen.queryByText('Planned')).not.toBeInTheDocument()
  })

  it('keeps positions readable without an account and asks for a connection to answer', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      expect(input.toString()).toBe(BASE)
      return response(catalog())
    }))
    render(<ThinkingPractice connectionState="disconnected" route={{ kind: 'guided' }} onSessionFailure={vi.fn()} />)

    expect(await screen.findByRole('link', { name: 'Back to Training dashboard' })).toHaveAttribute('href', '#/training/thinking')
    expect(screen.queryByText(/Each theme starts with a worked example/)).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Answering and saving practice require a Lichess connection.')
    expect(screen.getByRole('link', { name: 'Worked example' }))
      .toHaveAttribute('href', '#/training/thinking/guided/threat-worked-example')
    expect(screen.getByRole('link', { name: 'Full routine' }))
      .toHaveAttribute('href', '#/training/thinking/guided/threat-full-routine')
    expect(screen.getAllByText('Not started')).toHaveLength(3)
    expect(screen.getByText(/CC0/)).toBeInTheDocument()
  })

  it('teaches with a worked example and records the reading', async () => {
    const requests: string[] = []
    vi.stubGlobal('fetch', fetchFor(requests))
    render(
      <ThinkingPractice
        connectionState="connected"
        route={{ kind: 'position', key: 'threat-worked-example' }}
        onSessionFailure={vi.fn()}
      />,
    )

    expect(await screen.findByRole('heading', { name: 'How a strong player reasons here' })).toBeInTheDocument()
    expect(screen.getByText('The rook on a7 checks nothing yet.')).toBeInTheDocument()
    expect(screen.getByText('Qd5')).toBeInTheDocument()
    expect(screen.getByText('30. Qd5 Rd7')).toBeInTheDocument()
    expect(screen.getByText('29... Ra7')).toBeInTheDocument()
    await waitFor(() => expect(requests).toContain(`POST ${BASE}/positions/threat-worked-example/views`))
  })

  it('withholds the reference until the whole routine is committed', async () => {
    const requests: string[] = []
    vi.stubGlobal('fetch', fetchFor(requests))
    render(
      <ThinkingPractice
        connectionState="connected"
        route={{ kind: 'position', key: 'threat-full-routine' }}
        onSessionFailure={vi.fn()}
      />,
    )

    expect(await screen.findByRole('heading', { name: 'Read' })).toBeInTheDocument()
    expect(screen.queryByText(/SECRET/)).not.toBeInTheDocument()
    const continueButton = screen.getByRole('button', { name: 'Continue' })
    expect(continueButton).toBeDisabled()
    expect(screen.getByText('Write your reasoning or choose Not sure to continue.')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Your reasoning'), { target: { value: 'The rook moved.' } })
    fireEvent.click(continueButton)
    const choose = await screen.findByRole('heading', { name: 'Choose' })
    await waitFor(() => expect(choose).toHaveFocus())

    // Less help, then full questions restored: the attempt records the most help used.
    fireEvent.change(screen.getByLabelText('Questions'), { target: { value: 'none' } })
    expect(screen.queryByText('Which useful move?')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show full questions' }))
    expect(screen.getByText('Which useful move?')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'd1, white queen' }))
    fireEvent.click(screen.getByRole('button', { name: 'd5, empty' }))
    expect(screen.getByText('d1 to d5')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Not sure'))
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))

    fireEvent.click(await screen.findByLabelText('Not sure'))
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    // The draft of an earlier step is kept when going back.
    fireEvent.click(await screen.findByRole('button', { name: 'Back' }))
    expect(screen.getByLabelText('Not sure')).toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))

    expect(await screen.findByRole('heading', { name: 'Verify' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Your reasoning'), { target: { value: 'd5 is safe.' } })
    expect(screen.queryByText(/SECRET/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Commit answer' }))

    expect(await screen.findByRole('heading', { name: 'Your answer is saved' })).toBeInTheDocument()
    expect(screen.getByText('Qd5 is one of the checked answers.', { selector: 'p[data-result]' }))
      .toBeInTheDocument()
    expect(screen.getByText(/Recorded as independent practice/)).toBeInTheDocument()
    expect(screen.getByText('SECRET verify')).toBeInTheDocument()
    expect(screen.getAllByText(/Your answer:/)).toHaveLength(4)
    expect(requests).toContain(`POST ${BASE}/positions/threat-full-routine/attempts {"helpLevel":"full"}`)
    const commit = requests.find((request) => request.startsWith(`POST ${BASE}/attempts/41/response`))
    expect(JSON.parse(commit!.split('/response ')[1])).toEqual({
      answers: {
        read: { text: 'The rook moved.' },
        choose: { text: '', notSure: true },
        test: { text: '', notSure: true },
        verify: { text: 'd5 is safe.' },
      },
      move: 'd1d5',
    })

    fireEvent.change(screen.getByLabelText('Read'), { target: { value: 'partly' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save comparison' }))
    expect(await screen.findByText('Comparison saved.')).toBeInTheDocument()
    expect(requests).toContain(`POST ${BASE}/attempts/41/self-assessment {"assessments":{"read":"partly"}}`)
  })

  it('gives the Read step for a prediction and accepts Not sure for the move', async () => {
    const requests: string[] = []
    vi.stubGlobal('fetch', fetchFor(requests))
    window.localStorage.setItem('chess-tweek.thinking-practice.help', 'cues')
    render(
      <ThinkingPractice
        connectionState="connected"
        route={{ kind: 'position', key: 'threat-prediction' }}
        onSessionFailure={vi.fn()}
      />,
    )

    expect(await screen.findByRole('heading', { name: 'Read (given)' })).toBeInTheDocument()
    expect(screen.getByText('The rook came to a7.')).toBeInTheDocument()
    expect(screen.getByText('Which move, and why?')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Your reasoning'), { target: { value: 'Centralise.' } })
    const commit = screen.getByRole('button', { name: 'Commit answer' })
    expect(commit).toBeDisabled()
    fireEvent.click(screen.getByLabelText('Not sure of a move'))
    fireEvent.click(commit)

    expect(await screen.findByText('You answered Not sure for the move.', { selector: 'p[data-result]' }))
      .toBeInTheDocument()
    expect(screen.getByText(/part of the reasoning was given/)).toBeInTheDocument()
    expect(requests).toContain(`POST ${BASE}/positions/threat-prediction/attempts {"helpLevel":"cues"}`)
    expect(screen.getByRole('link', { name: 'Review example' }))
      .toHaveAttribute('href', '#/training/thinking/guided/threat-worked-example')
  })

  it('keeps a draft across a remount and reuses the started attempt when saving is retried', async () => {
    const requests: string[] = []
    let failSubmit = true
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input.toString()
      requests.push(`${init?.method ?? 'GET'} ${url}`)
      if (url === BASE) return response(catalog())
      if (url.endsWith('/progress')) return response({ contentVersion: 1, positions: {} })
      if (url.endsWith('/attempts')) return response({ attemptId: 41 }, 201)
      if (url.endsWith('/attempts/41/response')) {
        if (failSubmit) return response({ error: 'training_unavailable' }, 503)
        return response({
          attemptId: 41, positionKey: 'x', move: null, moveSan: null, moveResult: 'not_sure',
          kind: 'assisted', referenceSeenBefore: false, reference: secretReference(),
        })
      }
      throw new Error(`Unexpected request: ${url}`)
    }))
    const view = (
      <ThinkingPractice
        connectionState="connected"
        route={{ kind: 'position', key: 'threat-prediction' }}
        onSessionFailure={vi.fn()}
      />
    )
    const first = render(view)
    fireEvent.change(await screen.findByLabelText('Your reasoning'), { target: { value: 'Kept.' } })
    fireEvent.click(screen.getByLabelText('Not sure of a move'))
    first.unmount()

    render(view)
    expect(await screen.findByLabelText('Your reasoning')).toHaveValue('Kept.')
    expect(screen.getByLabelText('Not sure of a move')).toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Commit answer' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Your draft is kept')

    failSubmit = false
    fireEvent.click(screen.getByRole('button', { name: 'Commit answer' }))
    expect(await screen.findByRole('heading', { name: 'Your answer is saved' })).toBeInTheDocument()
    expect(requests.filter((request) => request.endsWith('/attempts'))).toHaveLength(1)
    expect(window.sessionStorage.length).toBe(0)
  })

  it('asks for Verify again when the move changes after it, before committing', async () => {
    vi.stubGlobal('fetch', fetchFor([]))
    render(
      <ThinkingPractice
        connectionState="connected"
        route={{ kind: 'position', key: 'threat-full-routine' }}
        onSessionFailure={vi.fn()}
      />,
    )
    for (const title of ['Read', 'Choose', 'Test']) {
      expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument()
      fireEvent.click(screen.getByLabelText('Not sure'))
      if (title === 'Choose') {
        fireEvent.click(screen.getByRole('button', { name: 'd1, white queen' }))
        fireEvent.click(screen.getByRole('button', { name: 'd5, empty' }))
      }
      fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    }
    expect(await screen.findByRole('heading', { name: 'Verify' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Your reasoning'), { target: { value: 'd5 is safe.' } })
    expect(screen.getByRole('button', { name: 'Commit answer' })).toBeEnabled()

    // The move controls stay available on Verify; changing the move needs a recheck.
    fireEvent.click(screen.getByRole('button', { name: 'd1, white queen' }))
    fireEvent.click(screen.getByRole('button', { name: 'd4, empty' }))
    expect(screen.getByRole('button', { name: 'Commit answer' })).toBeDisabled()
    expect(screen.getByText('Check Verify again for your new move before committing.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'I checked Verify again' }))
    expect(screen.getByRole('button', { name: 'Commit answer' })).toBeEnabled()
  })

  it('keeps the draft when saving fails and hands session loss to the shell', async () => {
    const onSessionFailure = vi.fn()
    let failure = 503
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = input.toString()
      if (url === BASE) return response(catalog())
      if (url.endsWith('/progress')) return response({ contentVersion: 1, positions: {} })
      if (url.endsWith('/attempts')) {
        return failure === 401
          ? response({ error: 'not_connected' }, 401)
          : response({ error: 'training_unavailable' }, 503)
      }
      throw new Error(`Unexpected request: ${url}`)
    }))
    render(
      <ThinkingPractice
        connectionState="connected"
        route={{ kind: 'position', key: 'threat-prediction' }}
        onSessionFailure={onSessionFailure}
      />,
    )

    fireEvent.change(await screen.findByLabelText('Your reasoning'), { target: { value: 'Keep me.' } })
    fireEvent.click(screen.getByLabelText('Not sure of a move'))
    fireEvent.click(screen.getByRole('button', { name: 'Commit answer' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Your draft is kept')
    expect(screen.getByLabelText('Your reasoning')).toHaveValue('Keep me.')

    failure = 401
    fireEvent.click(screen.getByRole('button', { name: 'Commit answer' }))
    await waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
  })
})

function fetchFor(requests: string[]) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input.toString()
    requests.push(`${init?.method ?? 'GET'} ${url} ${init?.body ?? ''}`.trim())
    if (url === BASE) return response(catalog())
    if (url.endsWith('/progress')) return response({ contentVersion: 1, positions: {} })
    if (url.endsWith('/views')) return new Response(null, { status: 204 })
    if (url.endsWith('/attempts')) return response({ attemptId: 41 }, 201)
    if (url.endsWith('/attempts/41/response')) {
      const body = JSON.parse(String(init?.body))
      return response({
        attemptId: 41,
        positionKey: 'x',
        move: body.move ?? null,
        moveSan: body.move === undefined ? null : 'Qd5',
        moveResult: body.move === undefined ? 'not_sure' : 'checked_answer',
        kind: url.includes('41') && body.answers.read !== undefined ? 'independent' : 'assisted',
        referenceSeenBefore: false,
        reference: secretReference(),
      })
    }
    if (url.endsWith('/self-assessment')) return new Response(null, { status: 204 })
    throw new Error(`Unexpected request: ${url}`)
  })
}

function secretReference() {
  return {
    acceptedMoves: ['d1d5'],
    acceptedMovesSan: ['Qd5'],
    referenceLine: ['d1d5', 'a7d7'],
    referenceLineSan: ['Qd5', 'Rd7'],
    steps: { read: 'SECRET read', choose: 'SECRET choose', test: 'SECRET test', verify: 'SECRET verify' },
    summary: 'SECRET summary',
  }
}

function catalog() {
  const source = { kind: 'lichess-game', gameId: 'abcdEFGH', puzzleId: null, ply: 58 }
  const position = (key: string, stage: string, extra: object) => ({
    key,
    theme: 'threat',
    stage,
    source,
    previousFen: PREVIOUS,
    lastMove: 'a8a7',
    lastMoveSan: 'Ra7',
    fen: FEN,
    orientation: 'white',
    givenSteps: {},
    workedReference: null,
    ...extra,
  })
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
    positions: [
      position('threat-worked-example', 'worked_example', {
        givenSteps: { read: 'The rook on a7 checks nothing yet.', choose: 'Centralise.', test: 'Rd7.', verify: 'Safe.' },
        workedReference: {
          acceptedMoves: ['d1d5'],
          acceptedMovesSan: ['Qd5'],
          referenceLine: ['d1d5', 'a7d7'],
          referenceLineSan: ['Qd5', 'Rd7'],
          steps: { read: 'The rook on a7 checks nothing yet.', choose: 'Centralise.', test: 'Rd7.', verify: 'Safe.' },
          summary: 'Read first.',
        },
      }),
      position('threat-prediction', 'prediction', { givenSteps: { read: 'The rook came to a7.' } }),
      position('threat-full-routine', 'full_routine', {}),
    ],
  }
}

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}
