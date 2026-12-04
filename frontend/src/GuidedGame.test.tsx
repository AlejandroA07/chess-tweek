import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ThinkingPractice, thinkingRoute } from './ThinkingPractice'

const PRACTICE = '/api/training/thinking-practice'
const GAMES = '/api/training/guided-game/games'
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
const AFTER_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
const AFTER_NF3 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2'

type Handler = (method: string, url: string, body: unknown) => Response | undefined

describe('GuidedGame', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.sessionStorage.clear()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('has its own routes', () => {
    expect(thinkingRoute('#/training/thinking/game')).toEqual({ kind: 'game', gameId: null })
    expect(thinkingRoute('#/training/thinking/game/12')).toEqual({ kind: 'game', gameId: 12 })
    expect(thinkingRoute('#/training/thinking/game/0')).toBeNull()
    expect(thinkingRoute('#/training/thinking/game/x')).toBeNull()
  })

  it('starts at one of your mistakes, chosen or at random, as the side that made it', async () => {
    const requests = stub((method, url) => method === 'POST' && url === GAMES
      ? json(game({ ownerSide: 'black', openingPlies: 3, ply: 3, moves: [
        move(0, 'e2e4', 'e4', false, []), move(1, 'e7e5', 'e5', false, []), move(2, 'g1f3', 'Nf3', false, [])],
        fen: AFTER_NF3, previousFen: AFTER_E5, lastMove: 'g1f3', lastMoveSan: 'Nf3' }), 201)
      : undefined, [], [mistake(7, 4, 'blunder'), mistake(9, 27, 'inaccuracy')])
    const first = renderGame()

    const select = await screen.findByLabelText('Mistake')
    expect(screen.getByLabelText('One of your mistakes')).toBeChecked()
    expect(within(select).getByRole('option', { name: 'Blunder at move 2… (Italian Game), 1 Dec 2026' })).toBeInTheDocument()
    expect(within(select).getByRole('option', { name: 'Inaccuracy at move 14. (Italian Game), 1 Dec 2026' })).toBeInTheDocument()
    // The side is the one that made the mistake, so it is not asked.
    expect(screen.queryByLabelText('White')).not.toBeInTheDocument()
    fireEvent.change(select, { target: { value: '9' } })
    await clickStart()
    await waitFor(() => expect(requests).toContain(`POST ${GAMES} {"rating":1500,"ownPuzzleId":9}`))
    // The moves before it are marked as from your game, and the last one is named as played there.
    expect(await screen.findByText('White played in your game')).toBeInTheDocument()
    expect(screen.getAllByText('from your game')).toHaveLength(3)
    first.unmount()

    requests.length = 0
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.1)
    renderGame()
    await screen.findByLabelText('Mistake')
    await clickStart()
    await waitFor(() => expect(requests).toContain(`POST ${GAMES} {"rating":1500,"ownPuzzleId":7}`))
    random.mockRestore()
  })

  it('starts from the standard position instead, and says when there are no mistakes yet', async () => {
    stub((method, url) => method === 'POST' && url === GAMES
      ? json({ error: 'own_puzzle_not_found' }, 404) : undefined, [], [mistake(7, 4, 'blunder')])
    const first = renderGame()
    await clickStart()
    expect(await screen.findByRole('alert')).toHaveTextContent('That mistake can no longer be played')
    fireEvent.click(screen.getByLabelText('The standard starting position'))
    expect(screen.getByLabelText('White')).toBeChecked()
    expect(screen.queryByLabelText('Mistake')).not.toBeInTheDocument()
    first.unmount()

    vi.unstubAllGlobals()
    stub(() => undefined)
    renderGame()
    expect(await screen.findByText(/No mistakes to start from yet/)).toBeInTheDocument()
    expect(screen.getByLabelText('One of your mistakes')).toBeDisabled()
    expect(screen.getByLabelText('The standard starting position')).toBeChecked()
  })

  it('starts a game with the chosen side and a checked rating, and lists saved games', async () => {
    const requests = stub((method, url) => method === 'POST' && url === GAMES ? json(game(), 201) : undefined, [saved()])
    renderGame()

    expect(await screen.findByRole('heading', { name: 'Guided Game' })).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Italian try' })).toHaveAttribute('href', '#/training/thinking/game/4')
    expect(screen.getByText('White against 1700; 12 moves, in progress; 1 inaccuracies, 0 mistakes, 0 blunders; 1 retry'))
      .toBeInTheDocument()
    const rating = screen.getByLabelText('Stockfish rating')
    expect(rating).toHaveValue(1500)
    fireEvent.change(rating, { target: { value: '1000' } })
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a rating from 1320 to 3190.')
    expect(screen.getByRole('button', { name: 'Start game' })).toBeDisabled()
    fireEvent.change(rating, { target: { value: '1650' } })
    fireEvent.click(screen.getByLabelText('Black'))
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }))

    await waitFor(() => expect(requests).toContain(`POST ${GAMES} {"side":"black","rating":1650}`))
  })

  it('offers 1500 and White again for every new game', async () => {
    stub(() => undefined)
    renderGame()

    await waitFor(() => expect(screen.getByLabelText('Stockfish rating')).toHaveValue(1500))
    expect(screen.getByLabelText('White')).toBeChecked()
    expect(window.localStorage.length).toBe(0)
  })

  it('plays a move with the checklist, explains an error, and goes on after Keep', async () => {
    let state = game()
    const requests = stub((method, url) => {
      if (method === 'POST' && url === GAMES) return json(state, 201)
      if (url === `${GAMES}/1/moves/0`) {
        state = game({ phase: 'review', pending: attempt('pending'), finding: finding() })
        return json(state)
      }
      if (url === `${GAMES}/1/moves/0/keep`) {
        state = game({ phase: 'engine_to_move', fen: AFTER_E4, ply: 1, previousFen: START, lastMove: 'e2e4',
          lastMoveSan: 'e4', moves: [move(0, 'e2e4', 'e4', true, [attempt('kept')])] })
        return json(state)
      }
      if (url === `${GAMES}/1/replies/1`) {
        state = game({ fen: AFTER_E5, ply: 2, previousFen: AFTER_E4, lastMove: 'e7e5', lastMoveSan: 'e5',
          moves: [move(0, 'e2e4', 'e4', true, [attempt('kept')]), move(1, 'e7e5', 'e5', false, [])] })
        return json(state)
      }
      return undefined
    })
    renderGame()

    await clickStart()
    expect(await screen.findByRole('heading', { name: 'Your move' })).toBeInTheDocument()
    expect(screen.getByText('Starting position')).toBeInTheDocument()
    // Before the first move there is no opponent move, so the Read item asks about the start.
    expect(screen.getByText('This is the starting position: what does each side want first?')).toBeInTheDocument()
    expect(screen.queryByText('What changed?')).not.toBeInTheDocument()
    // Nothing is written: no reasoning field, no step-by-step questions.
    expect(screen.queryByLabelText('Your reasoning')).not.toBeInTheDocument()
    expect(screen.getByText('Unless you save it, the game is discarded when you leave this page.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('checkbox', { name: /^Read:/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /^Verify:/ }))
    // The move is played as soon as it is made on the board.
    fireEvent.click(screen.getByRole('button', { name: 'e2, white pawn' }))
    fireEvent.click(screen.getByRole('button', { name: 'e4, empty' }))

    expect(await screen.findByRole('heading', { name: 'Stockfish’s review' })).toBeInTheDocument()
    const commit = requests.find((request) => request.startsWith(`POST ${GAMES}/1/moves/0 `))!
    expect(JSON.parse(commit.slice(commit.indexOf('{')))).toEqual({
      helpLevel: 'cues',
      answers: {
        read: { text: 'Checked' },
        choose: { text: '', notSure: true },
        test: { text: '', notSure: true },
        verify: { text: 'Checked' },
      },
      move: 'e2e4',
    })
    expect(screen.getByText('e4 is an inaccuracy: your expected score fell by 8.0 percentage points.'))
      .toBeInTheDocument()
    expect(screen.getByText('1. d4')).toBeInTheDocument()
    expect(screen.getByText('1. d4 d5')).toBeInTheDocument()
    expect(screen.getByText('1... e5 2. Nf3')).toBeInTheDocument()
    expect(screen.getByText('Before this move, you ticked Read.')).toBeInTheDocument()
    // The board opens on Stockfish's reply e5, not at the end of its line (Nf3 is not played yet).
    expect(screen.getByRole('button', { name: 'e5, black pawn' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'g1, white knight' })).toBeInTheDocument()
    // The Game Review's coach card says why.
    const coach = screen.getByRole('region', { name: 'Coach' })
    expect(within(coach).getByText(/1\. e4 lowered your expected score/)).toBeInTheDocument()
    expect(screen.getByLabelText(/Your move on the board, showing Stockfish's reply first/)).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Stockfish’s better move and its line'))
    expect(screen.getByLabelText(/Stockfish's preferred line on the board/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Keep my move' }))
    await waitFor(() => expect(requests).toContain(`POST ${GAMES}/1/replies/1`))
    expect(await screen.findByRole('heading', { name: 'Your move' })).toBeInTheDocument()
    // From the second move on, Read asks about the opponent's move, and the checklist starts empty.
    expect(screen.getByText('What changed?')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /^Read:/ })).not.toBeChecked()
    expect(requests.filter((request) => request === `POST ${GAMES}/1/replies/1`)).toHaveLength(1)
    expect(screen.getByText('1... e5')).toBeInTheDocument()
    expect(screen.getByText(/1\. e4/, { selector: 'span' })).toBeInTheDocument()
    expect(screen.getByText('Your last move')).toBeInTheDocument()
  })

  it('goes straight on to Stockfish after a move without an error', async () => {
    const clean = { ...attempt('kept'), review: { ...attempt('kept').review, label: 'none', lossPercentagePoints: 0 } }
    const requests = stub((method, url) => {
      if (method === 'POST' && url === GAMES) return json(game(), 201)
      if (url === `${GAMES}/1/moves/0`) {
        return json(game({ phase: 'engine_to_move', fen: AFTER_E4, ply: 1, previousFen: START, lastMove: 'e2e4',
          lastMoveSan: 'e4', moves: [move(0, 'e2e4', 'e4', true, [clean])] }))
      }
      if (url === `${GAMES}/1/replies/1`) {
        return json(game({ fen: AFTER_E5, ply: 2, previousFen: AFTER_E4, lastMove: 'e7e5', lastMoveSan: 'e5',
          moves: [move(0, 'e2e4', 'e4', true, [clean]), move(1, 'e7e5', 'e5', false, [])] }))
      }
      return undefined
    })
    renderGame()

    await clickStart()
    await screen.findByRole('heading', { name: 'Your move' })
    fireEvent.click(screen.getByRole('button', { name: 'e2, white pawn' }))
    fireEvent.click(screen.getByRole('button', { name: 'e4, empty' }))

    await waitFor(() => expect(requests).toContain(`POST ${GAMES}/1/replies/1`))
    expect(await screen.findByText('1... e5', { selector: 'dd' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Stockfish’s review' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Keep my move' })).not.toBeInTheDocument()
    expect(screen.getByText('no error', { exact: false, selector: 'dd' })).toBeInTheDocument()
  })

  it('keeps the checklist and takes the move back when it cannot be checked', async () => {
    stub((method, url) => {
      if (method === 'POST' && url === GAMES) return json(game(), 201)
      if (url === `${GAMES}/1/moves/0`) return json({ error: 'engine_busy' }, 503)
      return undefined
    })
    renderGame()

    await clickStart()
    await screen.findByRole('heading', { name: 'Your move' })
    fireEvent.click(screen.getByRole('checkbox', { name: /^Test:/ }))
    fireEvent.click(screen.getByRole('button', { name: 'e2, white pawn' }))
    fireEvent.click(screen.getByRole('button', { name: 'e4, empty' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Stockfish is busy with another task')
    expect(screen.getByRole('checkbox', { name: /^Test:/ })).toBeChecked()
    expect(screen.getByRole('button', { name: 'e2, white pawn' })).toBeInTheDocument()
  })

  it('hides the review of a retried move until the next move is committed', async () => {
    const retried = { ...attempt('retried'), review: null }
    stub((method, url) => {
      if (method === 'POST' && url === GAMES) return json(game({ phase: 'review', pending: attempt('pending') }), 201)
      if (url === `${GAMES}/1/moves/0/retry`) return json(game({ retriedHere: [retried] }))
      return undefined
    })
    renderGame()

    await clickStart()
    fireEvent.click(await screen.findByRole('button', { name: 'Retry from before it' }))

    expect(await screen.findByText(/You are trying this move again\. Before, you played/)).toBeInTheDocument()
    expect(screen.getByText(/review of it appears again after your next move here/)).toBeInTheDocument()
    expect(screen.queryByText(/inaccuracy/)).not.toBeInTheDocument()
    expect(screen.queryByText('1. d4 d5')).not.toBeInTheDocument()
  })

  it('keeps the position when Stockfish is busy and asks again on request', async () => {
    let busy = true
    const requests = stub((method, url) => {
      if (method === 'POST' && url === GAMES) return json(game({ ownerSide: 'black', phase: 'engine_to_move' }), 201)
      if (url === `${GAMES}/1/replies/0`) {
        if (busy) return json({ error: 'engine_busy' }, 503)
        return json(game({ ownerSide: 'black', fen: AFTER_E4, ply: 1, previousFen: START, lastMove: 'e2e4',
          lastMoveSan: 'e4', moves: [move(0, 'e2e4', 'e4', false, [])] }))
      }
      return undefined
    })
    renderGame()

    await clickStart()
    expect(await screen.findByRole('alert')).toHaveTextContent('Stockfish is busy with another task')
    busy = false
    fireEvent.click(screen.getByRole('button', { name: 'Ask Stockfish again' }))

    expect(await screen.findByRole('heading', { name: 'Your move' })).toBeInTheDocument()
    expect(screen.getByText('1. e4', { selector: 'dd' })).toBeInTheDocument()
    expect(requests.filter((request) => request === `POST ${GAMES}/1/replies/0`)).toHaveLength(2)
  })

  it('discards an unsaved game when the page is left, and keeps a saved one', async () => {
    let saved = false
    const requests = stub((method, url) => {
      if (method === 'POST' && url === GAMES) return json(game(), 201)
      if (url === `${GAMES}/1/save`) {
        saved = true
        return json(game({ saved: true, title: 'Morning game' }))
      }
      if (method === 'DELETE') return new Response(null, { status: 204 })
      return undefined
    })
    const first = renderGame()
    await clickStart()
    await screen.findByRole('heading', { name: 'Your move' })
    // Leaving with an unsaved, unfinished game asks for confirmation first.
    const leaving = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(leaving)
    expect(leaving.defaultPrevented).toBe(true)
    first.unmount()
    await waitFor(() => expect(requests).toContain(`DELETE ${GAMES}/1`))

    requests.length = 0
    const second = renderGame()
    await clickStart()
    fireEvent.change(await screen.findByLabelText('Title (optional)'), { target: { value: ' Morning game ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save this game' }))
    expect(await screen.findByText(/It stays under Saved games until you delete it\./)).toBeInTheDocument()
    expect(requests).toContain(`POST ${GAMES}/1/save {"title":"Morning game"}`)
    expect(saved).toBe(true)
    const leavingSaved = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(leavingSaved)
    expect(leavingSaved.defaultPrevented).toBe(false)
    second.unmount()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200))
    })
    expect(requests.some((request) => request.startsWith('DELETE'))).toBe(false)
  })

  it('stops a game and states the result', async () => {
    stub((method, url) => {
      if (method === 'POST' && url === GAMES) return json(game(), 201)
      if (url === `${GAMES}/1/stop`) return json(game({ phase: 'finished', result: 'stopped', ending: 'stopped' }))
      return undefined
    })
    renderGame()

    await clickStart()
    fireEvent.click(await screen.findByRole('button', { name: 'Stop' }))
    fireEvent.click(screen.getByRole('button', { name: 'Stop the game' }))

    expect(await screen.findByRole('heading', { name: 'Game over' })).toBeInTheDocument()
    expect(screen.getByText('You stopped the game.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Stop' })).not.toBeInTheDocument()
  })

  it('reopens a saved game and explains a missing one', async () => {
    stub((method, url) => {
      if (url === `${GAMES}/4`) return json(game({ id: 4, saved: true, title: 'Italian try', phase: 'finished',
        result: 'black_wins', ending: 'checkmate' }))
      if (url === `${GAMES}/5`) return json({ error: 'guided_game_not_found' }, 404)
      return undefined
    })
    const first = renderGame(4)
    expect(await screen.findByRole('heading', { name: 'Italian try' })).toBeInTheDocument()
    expect(screen.getByText('Stockfish won by checkmate.')).toBeInTheDocument()
    expect(screen.getByText(/This game is saved\./)).toBeInTheDocument()
    first.unmount()

    renderGame(5)
    expect(await screen.findByRole('heading', { name: 'That game is not available' })).toBeInTheDocument()
  })

  it('asks for a connection and hands a lost session to the shell', async () => {
    stub(() => undefined)
    render(<ThinkingPractice connectionState="disconnected" route={{ kind: 'game', gameId: null }} onSessionFailure={vi.fn()} />)
    expect(await screen.findByRole('status')).toHaveTextContent('Sign in with Lichess to use Guided Game')
    expect(screen.getByRole('status')).toHaveTextContent('Nothing is played online')

    vi.unstubAllGlobals()
    stub((method, url) => url === GAMES ? json({ error: 'not_connected' }, 401) : undefined)
    const onSessionFailure = vi.fn()
    render(<ThinkingPractice connectionState="connected" route={{ kind: 'game', gameId: null }} onSessionFailure={onSessionFailure} />)
    await waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
  })
})

/**
 * Starts a game once the rating and the mistakes have loaded; until then Start game is disabled.
 * With no mistakes stubbed, the game starts from the standard position.
 */
async function clickStart() {
  const start = await screen.findByRole('button', { name: 'Start game' })
  await waitFor(() => expect(start).toBeEnabled())
  fireEvent.click(start)
}

function renderGame(gameId: number | null = null) {
  return render(<ThinkingPractice connectionState="connected" route={{ kind: 'game', gameId }} onSessionFailure={vi.fn()} />)
}

function stub(handler: Handler, savedGames: unknown[] = [], mistakes: unknown[] = []) {
  const requests: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input.toString()
    const method = init?.method ?? 'GET'
    requests.push(`${method} ${url} ${init?.body ?? ''}`.trim())
    const handled = handler(method, url, init?.body === undefined ? undefined : JSON.parse(String(init.body)))
    if (handled !== undefined) return handled
    if (url === PRACTICE) return json(catalog())
    if (url === `${PRACTICE}/progress`) return json({ contentVersion: 1, positions: {} })
    if (method === 'GET' && url === '/api/training/guided-game/mistakes') return json(mistakes)
    if (method === 'GET' && url === GAMES) {
      return json({ ratings: { lowest: 1320, highest: 3190, standard: 1500 }, games: savedGames })
    }
    throw new Error(`Unexpected request: ${method} ${url}`)
  }))
  return requests
}

function game(overrides: object = {}) {
  return {
    id: 1,
    ownerSide: 'white',
    rating: 1500,
    saved: false,
    title: null,
    phase: 'owner_to_move',
    result: null,
    ending: null,
    startFen: START,
    openingPlies: 0,
    fen: START,
    previousFen: null,
    lastMove: null,
    lastMoveSan: null,
    ply: 0,
    moves: [],
    retriedHere: [],
    pending: null,
    finding: null,
    ...overrides,
  }
}

function move(ply: number, uci: string, san: string, byOwner: boolean, attempts: unknown[]) {
  return { ply, move: uci, san, byOwner, attempts }
}

function attempt(state: 'pending' | 'kept' | 'retried') {
  return {
    attemptNumber: 0,
    move: 'e2e4',
    moveSan: 'e4',
    helpLevel: 'full',
    state,
    answers: { read: { text: 'Nothing changed yet.', notSure: false }, test: { text: '', notSure: true } },
    review: {
      label: 'inaccuracy',
      mateEvent: 'none',
      lossPercentagePoints: 8,
      bestLine: ['d2d4', 'd7d5'],
      bestLineSan: ['d4', 'd5'],
      answerLine: ['e7e5', 'g1f3'],
      answerLineSan: ['e5', 'Nf3'],
    },
  }
}

/** The Game Review's finding for 1. e4, as the server sends it with the move under review. */
function finding() {
  return {
    ply: 1, san: 'e4', uci: 'e2e4', fenBefore: START, phase: 'opening', pass: 'quick', label: 'inaccuracy',
    mateEvent: 'none', playedBest: false, bestMove: 'd2d4', bestMoveSan: 'd4', expectedBefore: 1000, expectedAfter: 840,
    loss: 160, afterTerminal: 'none',
    before: [{ move: 'd2d4', moveSan: 'd4', cp: 20, mate: null, win: 100, draw: 800, loss: 100,
      pv: ['d2d4', 'd7d5'], pvSan: ['d4', 'd5'] }],
    after: [], tactics: [], positional: null, onlyMove: null,
  }
}

function mistake(ownPuzzleId: number, ply: number, label: string) {
  return {
    ownPuzzleId, label, phase: 'opening', openingName: 'Italian Game', gameSource: 'lichess', ply,
    gamePlayedAtMs: Date.UTC(2026, 11, 1, 18),
  }
}

function saved() {
  return {
    id: 4, title: 'Italian try', ownerSide: 'white', rating: 1700, plies: 12, phase: 'owner_to_move',
    result: null, inaccuracies: 1, mistakes: 0, blunders: 0, retries: 1, savedAtMs: 1_765_000_000_000,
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
      key: 'threat-full-routine', theme: 'threat', stage: 'full_routine',
      source: { kind: 'lichess-game', gameId: 'abcdEFGH', puzzleId: null, ply: 58 },
      previousFen: 'r3k3/r7/8/8/8/8/8/3QK3 b - - 1 29', lastMove: 'a8a7', lastMoveSan: 'Ra7',
      fen: 'r3k3/8/8/8/8/8/8/3QK3 w - - 2 30', orientation: 'white', givenSteps: {}, workedReference: null,
    }],
  }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
