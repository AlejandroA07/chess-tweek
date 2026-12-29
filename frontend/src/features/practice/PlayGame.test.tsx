import { act, fireEvent, renderWithRouter, screen, waitFor, within } from '../../test/render'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { requestBody, requestUrl, settle } from '../../test/fetchStub'
import { ThinkingPractice, thinkingRoute } from './ThinkingPractice'
import { clockText, highestBeatenText, resultText, streakText } from './playText'
import { nearestRating, stockfishName } from './botRatings'
import type { BotGame } from './playApi'

const BASE = '/api/training/bot-games'
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
const AFTER_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
const STORED = 'abcdefgh01234567'

type Handler = (method: string, url: string) => Response | Promise<Response> | undefined

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('Play against Stockfish', () => {
  it('has its own route', () => {
    expect(thinkingRoute('#/training/thinking/play')).toEqual({ kind: 'play' })
    expect(thinkingRoute('#/training/thinking/play/1')).toBeNull()
  })

  it('starts with the chosen rating, time, and openings, and offers every rating', async () => {
    const requests = stub((method, url) => {
      if (method === 'POST' && url === BASE) return json(game(), 201)
      if (url === `${BASE}/openings?query=london`) {
        return json({ openings: [{ name: 'London System', botSide: 'white' }, { name: 'London System, with Bd3', botSide: 'white' }] })
      }
      return undefined
    }, home({ repertoires: [
      { id: 3, name: 'My London', botSide: 'white' }, { id: 4, name: 'My Caro-Kann', botSide: 'black' },
    ] }))
    renderPlay()

    const rating = await screen.findByLabelText('Stockfish’s rating')
    expect(rating).toHaveValue('1500')
    expect(within(rating).getAllByRole('option')).toHaveLength(57)
    expect(within(rating).getByRole('option', { name: '1200 (estimated) · beaten' })).toBeInTheDocument()
    expect(screen.getByLabelText('Minutes each')).toHaveValue('10')
    expect(screen.getByText('2 wins in a row, 5 beat it.')).toBeInTheDocument()
    expect(screen.getByText(/^Highest rating beaten: 1200 \(estimated\)\./)).toBeInTheDocument()

    fireEvent.change(rating, { target: { value: '3200' } })
    fireEvent.change(screen.getByLabelText('Minutes each'), { target: { value: '5' } })
    // The owner plays the other side of the bot's opening.
    fireEvent.click(screen.getByLabelText('My London (repertoire, you play Black)'))
    expect(screen.getByLabelText('My Caro-Kann (repertoire, you play White)')).not.toBeChecked()
    fireEvent.change(screen.getByLabelText('Add from the opening list'), { target: { value: 'l' } })
    fireEvent.change(screen.getByLabelText('Add from the opening list'), { target: { value: 'london' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Add London System' }))
    expect(screen.getByRole('button', { name: 'Add London System' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Add London System, with Bd3' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove London System, with Bd3' }))
    fireEvent.click(screen.getByRole('button', { name: 'Start the game' }))

    expect(await screen.findByRole('region', { name: 'The game' })).toBeInTheDocument()
    expect(requests).toContain(`POST ${BASE} {"rating":3200,"minutes":5,"openings":[{"repertoireId":3},{"name":"London System"}]}`)
    // One letter asks for nothing.
    expect(requests.filter((request) => request.includes('/openings?'))).toEqual([`GET ${BASE}/openings?query=london`])
  })

  it('chooses every repertoire at once and leaves out one that was deleted', async () => {
    const requests = stub((method, url) => method === 'POST' && url === BASE ? json(game(), 201) : undefined, home({
      game: game({ phase: 'finished', rating: 800, minutes: 3, openings: [{ repertoireId: 9, name: null }, { repertoireId: null, name: 'London System' }] }),
      repertoires: [{ id: 3, name: 'My London', botSide: 'white' }, { id: 4, name: 'My Caro-Kann', botSide: 'black' }],
    }))
    renderPlay()

    // The last game's settings start the next one.
    expect(await screen.findByLabelText('Stockfish’s rating')).toHaveValue('800')
    fireEvent.click(screen.getByRole('button', { name: 'Choose all repertoires' }))
    expect(screen.queryByRole('button', { name: 'Choose all repertoires' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Start the game' }))
    await waitFor(() => expect(requests).toContain(
      `POST ${BASE} {"rating":800,"minutes":3,"openings":[{"repertoireId":3},{"repertoireId":4},{"name":"London System"}]}`))
  })

  it('shows only the board and the clocks, and Stockfish answers each move by itself', async () => {
    const requests = stub((method, url) => {
      if (url === `${BASE}/7/moves/0`) return json(game({ phase: 'bot_to_move', ply: 1, fen: AFTER_E4, lastMove: 'e2e4' }))
      if (url === `${BASE}/7/replies/1`) return json(afterE5())
      return undefined
    }, home({ game: game() }))
    renderPlay()

    const region = await screen.findByRole('region', { name: 'The game' })
    expect(within(region).getByRole('timer', { name: 'Your clock' })).toHaveTextContent('10:00')
    expect(within(region).getByRole('timer', { name: 'Stockfish\'s clock' })).toHaveTextContent('10:00')
    expect(screen.queryByTestId('evaluation-bar')).not.toBeInTheDocument()
    expect(within(region).queryByRole('heading')).not.toBeInTheDocument()
    // Only Resign under the board: no step buttons, arrows, or history (decision 3).
    expect(within(region).queryByText(/History/)).not.toBeInTheDocument()
    expect(within(region).getAllByRole('button').filter((button) => !button.hasAttribute('data-square'))
      .map((button) => button.textContent)).toEqual(['Resign'])
    expect(within(region).queryByRole('table')).not.toBeInTheDocument()

    play('e2', 'white pawn', 'e4')
    await waitFor(() => expect(requests).toContain(`POST ${BASE}/7/replies/1`))
    expect(await screen.findByRole('button', { name: /^e5, black pawn/ })).toBeInTheDocument()
    expect(requests.filter((request) => request.startsWith('POST'))).toEqual([
      `POST ${BASE}/7/moves/0 {"move":"e2e4"}`, `POST ${BASE}/7/replies/1`,
    ])
    expect(screen.getByRole('timer', { name: 'Your clock' })).toHaveAttribute('data-running', 'true')
  })

  it('opens on the game as it is now after leaving the page and coming back', async () => {
    let current: unknown = home()
    stub((method, url) => {
      if (method === 'GET' && url === BASE) return json(current)
      if (method === 'POST' && url === BASE) {
        current = home({ game: afterE5({ ownerMs: 90_000 }) })
        return json(game(), 201)
      }
      return undefined
    })
    const page = (shown: boolean) => shown
      ? <ThinkingPractice connectionState="connected" route={{ kind: 'play' }} onSessionFailure={noFailure} /> : <p>Elsewhere</p>
    const view = renderWithRouter(page(true))
    fireEvent.click(await screen.findByRole('button', { name: 'Start the game' }))
    await screen.findByRole('region', { name: 'The game' })
    view.rerender(page(false))
    // Long enough for the page's reads to be dropped, as they are when another page opens.
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)) })
    view.rerender(page(true))
    expect(await screen.findByRole('timer', { name: 'Your clock' })).toHaveTextContent(/^1:(30|29)$/)
  })

  it('puts a refused move back and says why', async () => {
    stub((method, url) => url === `${BASE}/7/moves/0` ? json({ error: 'illegal_training_move' }, 400) : undefined, home({ game: game() }))
    renderPlay()
    await screen.findByRole('region', { name: 'The game' })
    play('e2', 'white pawn', 'e4')
    expect(await screen.findByRole('alert')).toHaveTextContent('That move is not legal in this position.')
    expect(screen.getByRole('button', { name: /^e2, white pawn/ })).toBeEnabled()
  })

  it('shows the game as it is now when another tab played on', async () => {
    let reads = 0
    stub((method, url) => {
      if (url === `${BASE}/7/moves/0`) return json({ error: 'bot_game_stale' }, 409)
      if (method === 'GET' && url === BASE) return json(home({ game: reads++ === 0 ? game() : afterE5() }))
      return undefined
    })
    renderPlay()
    await screen.findByRole('region', { name: 'The game' })
    play('d2', 'white pawn', 'd4')
    expect(await screen.findByRole('button', { name: /^e5, black pawn/ })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('asks a busy Stockfish again by itself, and after another failure on request', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const answers = [json({ error: 'engine_busy' }, 503), json({ error: 'engine_failed' }, 503), json(afterE5())]
    const requests = stub((method, url) => url === `${BASE}/7/replies/1` ? answers.shift() : undefined,
      home({ game: game({ phase: 'bot_to_move', ply: 1, fen: AFTER_E4, lastMove: 'e2e4' }) }))
    renderPlay()

    expect(await screen.findByRole('alert')).toHaveTextContent('Stockfish is busy with another task')
    expect(screen.queryByRole('button', { name: 'Ask Stockfish again' })).not.toBeInTheDocument()
    await act(async () => { await vi.advanceTimersByTimeAsync(3100) })
    fireEvent.click(await screen.findByRole('button', { name: 'Ask Stockfish again' }))
    expect(await screen.findByRole('button', { name: /^e5, black pawn/ })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(requests.filter((request) => request.includes('/replies/'))).toHaveLength(3)
  })

  it('takes a busy message away when the game went on in another tab', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const waiting = game({ phase: 'bot_to_move', ply: 1, fen: AFTER_E4, lastMove: 'e2e4' })
    const answers = [json({ error: 'engine_busy' }, 503), json({ error: 'bot_game_stale' }, 409)]
    let reads = 0
    stub((method, url) => {
      if (url === `${BASE}/7/replies/1`) return answers.shift()
      if (method === 'GET' && url === BASE) return json(home({ game: reads++ === 0 ? waiting : afterE5() }))
      return undefined
    })
    renderPlay()
    expect(await screen.findByRole('alert')).toHaveTextContent('Stockfish is busy with another task')
    await act(async () => { await vi.advanceTimersByTimeAsync(3100) })
    expect(await screen.findByRole('button', { name: /^e5, black pawn/ })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('counts the time down and asks the server when it runs out', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    let over = false
    const requests = stub((method, url) => {
      if (url === `${BASE}/7/clock`) {
        over = true
        return json(finished({ ending: 'timeout', result: 'loss' }))
      }
      if (method === 'GET' && url === BASE && over) return json(home({ game: finished({ ending: 'timeout', result: 'loss' }) }))
      return undefined
    }, home({ game: afterE5({ ownerMs: 25_000 }) }))
    renderPlay()

    const clock = await screen.findByRole('timer', { name: 'Your clock' })
    expect(clock).toHaveTextContent('0:25')
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000) })
    expect(clock.textContent).toMatch(/^0:1[45]\.\d$/)
    expect(requests.some((request) => request.includes('/clock'))).toBe(false)
    await act(async () => { await vi.advanceTimersByTimeAsync(15_500) })
    expect(await screen.findByText('You lost: your time ran out.')).toBeInTheDocument()
    expect(requests.filter((request) => request.includes('/clock'))).toHaveLength(1)
  })

  it('resigns after a confirmation, then opens the stored game or plays again', async () => {
    let over = false
    const requests = stub((method, url) => {
      if (url === `${BASE}/7/resign`) {
        over = true
        return json(finished({ ending: 'resignation', result: 'loss' }))
      }
      if (method === 'GET' && url === BASE && over) {
        return json(home({ game: finished({ ending: 'resignation', result: 'loss' }),
          ratings: [{ rating: 1500, wins: 2, draws: 0, losses: 1, streak: 0, beaten: false }] }))
      }
      if (method === 'POST' && url === BASE) return json(game({ id: 8 }), 201)
      return undefined
    }, home({ game: afterE5() }))
    renderPlay()

    fireEvent.click(await screen.findByRole('button', { name: 'Resign' }))
    fireEvent.click(screen.getByRole('button', { name: 'Keep playing' }))
    expect(requests.some((request) => request.includes('/resign'))).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Resign' }))
    fireEvent.click(screen.getByRole('button', { name: 'Resign the game' }))

    expect(await screen.findByText('You resigned.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open the game' })).toHaveAttribute('href', `#/games/bot/${STORED}`)
    expect(await screen.findByText('1500: 0 wins in a row, 5 beat it.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Play again' }))
    await waitFor(() => expect(requests).toContain(`POST ${BASE} {"rating":1500,"minutes":10,"openings":[]}`))
    expect(await screen.findByRole('region', { name: 'The game' })).toBeInTheDocument()
  })

  it('goes back to the setup when a game is given up before the first move', async () => {
    let gone = false
    stub((method, url) => {
      if (url === `${BASE}/7/resign`) {
        gone = true
        return new Response(null, { status: 204 })
      }
      if (method === 'GET' && url === BASE && gone) return json(home())
      return undefined
    }, home({ game: game() }))
    renderPlay()
    fireEvent.click(await screen.findByRole('button', { name: 'Resign' }))
    fireEvent.click(screen.getByRole('button', { name: 'Resign the game' }))
    expect(await screen.findByRole('heading', { name: 'New game' })).toBeInTheDocument()
  })

  it('says why a game could not start, reads again after a failure, and hands over a lost session', async () => {
    let reads = 0
    stub((method, url) => {
      if (method === 'POST' && url === BASE) return json({ error: 'engine_profile_missing' }, 409)
      if (method === 'GET' && url === BASE && reads++ === 0) return json({ error: 'internal_error' }, 500)
      return undefined
    })
    const first = renderPlay()
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Start the game' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Run the benchmark in Settings first.')
    first.unmount()

    stub((method, url) => url === BASE ? json({ error: 'not_connected' }, 401) : undefined)
    const onSessionFailure = vi.fn()
    renderPlay(onSessionFailure)
    await waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
  })

  it('reads nothing while the account cannot be read', () => {
    const requests = stub(() => undefined)
    renderWithRouter(<ThinkingPractice connectionState="unavailable" route={{ kind: 'play' }} onSessionFailure={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'Your data could not be opened' })).toBeInTheDocument()
    expect(requests).toEqual([])
  })
})

describe('the words of Play against Stockfish', () => {
  it('writes a clock', () => {
    expect(clockText(600_000)).toBe('10:00')
    expect(clockText(599_001)).toBe('10:00')
    expect(clockText(3_723_000)).toBe('1:02:03')
    expect(clockText(19_440)).toBe('0:19.5')
    expect(clockText(0)).toBe('0:00.0')
    expect(clockText(-5)).toBe('0:00.0')
  })

  it.each([
    ['checkmate', 'win', 'You won by checkmate.'],
    ['checkmate', 'loss', 'Stockfish won by checkmate.'],
    ['timeout', 'win', 'You won: Stockfish ran out of time.'],
    ['timeout', 'draw', 'Draw: the time ran out, but the other side has only a king.'],
    ['stalemate', 'draw', 'Draw by stalemate.'],
    ['insufficient_material', 'draw', 'Draw: neither side has enough material to mate.'],
    ['threefold_repetition', 'draw', 'Draw by threefold repetition.'],
    ['fifty_move_rule', 'draw', 'Draw by the fifty-move rule.'],
    ['move_limit', 'draw', 'Draw: the game reached the longest game kept here.'],
  ] as const)('says how a game ended: %s, %s', (ending, result, text) => {
    expect(resultText({ ending, result })).toBe(text)
  })

  it('writes streaks and ratings', () => {
    const entry = { rating: 1500, wins: 1, draws: 0, losses: 0, streak: 1, beaten: false }
    expect(streakText(entry, 5)).toBe('1 win in a row, 5 beat it')
    expect(streakText({ ...entry, beaten: true, streak: 6 }, 5)).toBe('Beaten; now 6 wins in a row')
    expect(highestBeatenText([entry])).toBe('No rating beaten yet')
    expect(highestBeatenText([{ ...entry, beaten: true }, { ...entry, rating: 3200, beaten: true }]))
      .toBe('Highest rating beaten: Full strength')
    expect(stockfishName(3200)).toBe('Stockfish at full strength')
    // A game kept from before the steps.
    expect([nearestRating(1523), nearestRating(3190), nearestRating(100)]).toEqual([1500, 3200, 400])
  })
})

function noFailure() {}

function renderPlay(onSessionFailure = vi.fn()) {
  return renderWithRouter(<ThinkingPractice connectionState="connected" route={{ kind: 'play' }} onSessionFailure={onSessionFailure} />)
}

function play(from: string, piece: string, to: string) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${from}, ${piece}`) }))
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${to},`) }))
}

function stub(handler: Handler, answer: unknown = home()) {
  const requests: string[] = []
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
    const url = requestUrl(input)
    const method = init?.method ?? 'GET'
    requests.push(`${method} ${url} ${init?.body === undefined ? '' : requestBody(init)}`.trim())
    const handled = handler(method, url)
    if (handled !== undefined) return handled
    if (method === 'GET' && url === BASE) return json(answer)
    throw new Error(`Unexpected request: ${method} ${url}`)
  })))
  return requests
}

function game(overrides: Partial<BotGame> = {}): BotGame {
  return {
    id: 7, ownerSide: 'white', rating: 1500, minutes: 10, openings: [], phase: 'owner_to_move', ply: 0, fen: START,
    lastMove: null, ownerMs: 600_000, botMs: 600_000, clockRunning: false, ending: null, result: null, storedGameId: null,
    ...overrides,
  }
}

function afterE5(overrides: Partial<BotGame> = {}) {
  return game({ ply: 2, fen: AFTER_E5, lastMove: 'e7e5', clockRunning: true, ...overrides })
}

function finished(overrides: Partial<BotGame>) {
  return afterE5({ phase: 'finished', clockRunning: false, storedGameId: STORED, ...overrides })
}

function home(overrides: object = {}) {
  return {
    game: null,
    ratings: [
      { rating: 1200, wins: 6, draws: 0, losses: 1, streak: 0, beaten: true },
      { rating: 1500, wins: 2, draws: 0, losses: 0, streak: 2, beaten: false },
    ],
    repertoires: [],
    choices: {
      lowestRating: 400, fullStrength: 3200, ratingStep: 50, lowestMeasuredRating: 1350, standardRating: 1500,
      minutes: [3, 5, 10, 15, 30, 60], standardMinutes: 10, winsToBeat: 5, maxOpenings: 50,
    },
    ...overrides,
  }
}

function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })
}
