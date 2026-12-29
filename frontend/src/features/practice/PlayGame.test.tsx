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
const LICHESS = {
  opening: null, results: { white: 1200, draws: 0, black: 0 }, topGames: [], fetchedAt: '2026-12-09T10:00:00Z', stale: false,
  moves: [{ uci: 'g1f3', san: 'Nf3', averageRating: 1700, results: { white: 1200, draws: 0, black: 0 } }],
}

type Handler = (method: string, url: string, body: string) => Response | Promise<Response> | undefined

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('Play against Stockfish', () => {
  it('has its own route', () => {
    expect(thinkingRoute('#/training/thinking/play')).toEqual({ kind: 'play' })
    expect(thinkingRoute('#/training/thinking/play/1')).toBeNull()
  })

  it('sets up a game with the chosen rating, time, and openings, and turns the board for an opening', async () => {
    const requests = stub((method, url, body) => {
      if (method === 'POST' && url === BASE) return json(setUp(body), 201)
      if (url.includes('/replies/')) return new Promise<Response>(() => {})
      if (url === `${BASE}/openings?query=london`) {
        return json({ openings: [{ name: 'London System', botSide: 'white' }, { name: 'London System, with Bd3', botSide: 'white' }] })
      }
      return undefined
    }, home({ repertoires: [
      { id: 3, name: 'My London', botSide: 'white' }, { id: 4, name: 'My Caro-Kann', botSide: 'black' },
    ] }))
    renderPlay()

    // White is at the bottom, and there is nothing to press before the first move.
    expect(await board(/^Play against Stockfish: you play white\. It is your move/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /\bstart\b/i })).not.toBeInTheDocument()
    const rating = screen.getByLabelText('Stockfish’s rating')
    expect(rating).toHaveValue('1500')
    expect(within(rating).getAllByRole('option')).toHaveLength(57)
    expect(within(rating).getByRole('option', { name: '1200 (estimated) · beaten' })).toBeInTheDocument()
    expect(screen.getByLabelText('Your minutes')).toHaveValue('10')
    expect(screen.getByRole('timer', { name: 'Your clock' })).toHaveTextContent('10:00')
    expect(screen.getAllByRole('timer')).toHaveLength(1)
    expect(screen.getByText('2 wins in a row, 5 beat it.')).toBeInTheDocument()
    expect(screen.getByText('Highest rating beaten')).toHaveTextContent(/^Highest rating beaten 1200$/)
    expect(screen.getByRole('table', { name: 'Your results at each rating' })).toBeInTheDocument()

    fireEvent.change(rating, { target: { value: '3200' } })
    fireEvent.change(screen.getByLabelText('Your minutes'), { target: { value: '5' } })
    expect(screen.getByRole('timer', { name: 'Your clock' })).toHaveTextContent('5:00')
    // The owner plays the other side of the bot's opening, so the board turns.
    fireEvent.click(screen.getByLabelText('My London (repertoire, you play Black)'))
    expect(screen.getByLabelText('My Caro-Kann (repertoire, you play White)')).not.toBeChecked()
    expect(await board(/you play black\. Stockfish is to move/)).toBeInTheDocument()
    expect(squares()[0]).toBe('h1')
    expect(screen.getByRole('button', { name: 'Flip board' })).toBeDisabled()

    fireEvent.change(screen.getByLabelText('Add from the opening list'), { target: { value: 'l' } })
    fireEvent.change(screen.getByLabelText('Add from the opening list'), { target: { value: 'london' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Add London System' }))
    expect(screen.getByRole('button', { name: 'Add London System' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Add London System, with Bd3' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove London System, with Bd3' }))
    await waitFor(() => expect(requests.filter((request) => request.startsWith(`POST ${BASE} `)).at(-1)).toBe(
      `POST ${BASE} {"rating":3200,"minutes":5,"side":"white","openings":[{"repertoireId":3},{"name":"London System"}],"commonMoves":false}`))
    // One letter asks for nothing.
    expect(requests.filter((request) => request.includes('/openings?'))).toEqual([`GET ${BASE}/openings?query=london`])
  })

  it('flips the board to play Black, where Stockfish has moved, and the first move begins the game', async () => {
    const requests = stub((method, url, body) => {
      if (method === 'POST' && url === BASE) return json(setUp(body), 201)
      if (url === `${BASE}/7/replies/0`) return json(blackAfterE4())
      if (url === `${BASE}/7/moves/1`) return json(blackAfterE4({ phase: 'bot_to_move', ply: 2, fen: AFTER_E5, moves: ['e2e4', 'e7e5'] }))
      if (url === `${BASE}/7/replies/2`) return new Promise<Response>(() => {})
      return undefined
    })
    renderPlay()
    await board(/you play white/)
    fireEvent.click(screen.getByRole('button', { name: 'Flip board' }))

    expect(await board(/you play black\. It is your move/)).toBeInTheDocument()
    expect(squares()[0]).toBe('h1')
    expect(screen.getByRole('button', { name: /^e4, white pawn/ })).toBeInTheDocument()
    // Still to choose: it is no game until the owner moves.
    expect(screen.getByLabelText('Stockfish’s rating')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Resign' })).not.toBeInTheDocument()

    play('e7', 'black pawn', 'e5')
    expect(await screen.findByRole('region', { name: 'The game' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Stockfish’s rating')).not.toBeInTheDocument()
    expect(screen.getByText('Stockfish 1500')).toBeInTheDocument()
    expect(requests.filter((request) => request.startsWith(`POST ${BASE} `))).toEqual([
      `POST ${BASE} {"rating":1500,"minutes":10,"side":"white","openings":[],"commonMoves":false}`,
      `POST ${BASE} {"rating":1500,"minutes":10,"side":"black","openings":[],"commonMoves":false}`,
    ])
    // During the game the button only turns the view.
    fireEvent.click(screen.getByRole('button', { name: 'Flip board' }))
    expect(squares()[0]).toBe('a8')
    expect(requests.filter((request) => request.startsWith(`POST ${BASE} `))).toHaveLength(2)
  })

  it('keeps only the last of several quick choices', async () => {
    const answers: ((response: Response) => void)[] = []
    const requests = stub((method, url) => method === 'POST' && url === BASE
      ? new Promise<Response>((resolve) => { answers.push(resolve) }) : undefined)
    renderPlay()
    const rating = await screen.findByLabelText('Stockfish’s rating')
    await waitFor(() => expect(answers).toHaveLength(1))
    for (const value of ['1600', '1700', '1800']) fireEvent.change(rating, { target: { value } })
    await act(async () => { answers[0](json(game({ id: 1 }), 201)); await Promise.resolve() })
    await waitFor(() => expect(answers).toHaveLength(2))
    // The first answer is out of date, so there is no game to move in yet.
    expect(screen.getByRole('img', { name: 'The starting position' })).toBeInTheDocument()
    await act(async () => { answers[1](json(game({ id: 2, rating: 1800 }), 201)); await Promise.resolve() })
    expect(await board(/It is your move/)).toBeInTheDocument()
    expect(requests.filter((request) => request.startsWith('POST')).map((request) => /"rating":(\d+)/.exec(request)?.[1]))
      .toEqual(['1500', '1800'])
  })

  it('chooses every repertoire at once and leaves out one that was deleted', async () => {
    const requests = stub((method, url, body) => method === 'POST' && url === BASE ? json(setUp(body), 201)
      : url.includes('/replies/') ? new Promise<Response>(() => {}) : undefined, home({
      game: game({ rating: 800, minutes: 3, openings: [{ repertoireId: 9, name: null }, { repertoireId: null, name: 'London System' }] }),
      repertoires: [{ id: 3, name: 'My London', botSide: 'white' }, { id: 4, name: 'My Caro-Kann', botSide: 'black' }],
    }))
    renderPlay()

    // The last settings start the next game, set up again without the repertoire that is gone.
    expect(await screen.findByLabelText('Stockfish’s rating')).toHaveValue('800')
    await waitFor(() => expect(requests).toContain(
      `POST ${BASE} {"rating":800,"minutes":3,"side":"white","openings":[{"name":"London System"}],"commonMoves":false}`))
    fireEvent.click(screen.getByRole('button', { name: 'Choose all repertoires' }))
    expect(screen.queryByRole('button', { name: 'Choose all repertoires' })).not.toBeInTheDocument()
    await waitFor(() => expect(requests).toContain(
      `POST ${BASE} {"rating":800,"minutes":3,"side":"white","openings":[{"repertoireId":3},{"repertoireId":4},{"name":"London System"}],"commonMoves":false}`))
  })

  it('begins with the first move, and Stockfish answers each move by itself', async () => {
    const requests = stub((method, url) => {
      if (url === `${BASE}/7/moves/0`) return json(game({ phase: 'bot_to_move', ply: 1, fen: AFTER_E4, moves: ['e2e4'] }))
      if (url === `${BASE}/7/replies/1`) return json(afterE5())
      return undefined
    }, home({ game: game() }))
    renderPlay()

    await screen.findByRole('region', { name: 'New game' })
    play('e2', 'white pawn', 'e4')
    expect(await screen.findByRole('button', { name: /^e5, black pawn/ })).toBeInTheDocument()
    // The game that stood ready is the one played: no other is set up.
    expect(requests.filter((request) => request.startsWith('POST'))).toEqual([
      `POST ${BASE}/7/moves/0 {"move":"e2e4"}`, `POST ${BASE}/7/replies/1`,
    ])
    const region = screen.getByRole('region', { name: 'The game' })
    expect(within(region).getByRole('timer', { name: 'Your clock' })).toHaveAttribute('data-running', 'true')
    expect(within(region).getAllByRole('timer')).toHaveLength(1)
    // No help during a game, and nothing left to choose.
    expect(screen.queryByTestId('evaluation-bar')).not.toBeInTheDocument()
    expect(within(region).queryByRole('combobox')).not.toBeInTheDocument()
    expect(within(region).queryByRole('group', { name: 'Openings Stockfish plays' })).not.toBeInTheDocument()
  })

  it('looks back at earlier moves without taking any back', async () => {
    const requests = stub(() => undefined, home({ game: afterE5() }))
    renderPlay()
    await board(/It is your move/)
    expect(screen.getByRole('button', { name: 'Next move' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Previous move' }))
    expect(await board(/An earlier position/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^e4, white pawn/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /^e7, black pawn/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'First position' }))
    expect(screen.getByRole('button', { name: /^e2, white pawn/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Previous move' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Last position' }))
    expect(screen.getByRole('button', { name: /^e4, white pawn/ })).toBeEnabled()
    expect(requests).toEqual([`GET ${BASE}`])
  })

  it('opens on the game as it is now after leaving the page and coming back', async () => {
    let current: unknown = home({ game: game() })
    stub((method, url) => method === 'GET' && url === BASE ? json(current) : undefined)
    const page = (shown: boolean) => shown
      ? <ThinkingPractice connectionState="connected" route={{ kind: 'play' }} onSessionFailure={noFailure} /> : <p>Elsewhere</p>
    const view = renderWithRouter(page(true))
    await screen.findByRole('region', { name: 'New game' })
    current = home({ game: afterE5({ ownerMs: 90_000 }) })
    view.rerender(page(false))
    // Long enough for the page's reads to be dropped, as they are when another page opens.
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)) })
    view.rerender(page(true))
    expect(await screen.findByRole('timer', { name: 'Your clock' })).toHaveTextContent(/^1:(30|29)$/)
  })

  it('puts a refused move back and says why', async () => {
    stub((method, url) => url === `${BASE}/7/moves/0` ? json({ error: 'illegal_training_move' }, 400) : undefined, home({ game: game() }))
    renderPlay()
    await screen.findByRole('region', { name: 'New game' })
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
    await screen.findByRole('region', { name: 'New game' })
    play('d2', 'white pawn', 'd4')
    expect(await screen.findByRole('button', { name: /^e5, black pawn/ })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('asks a busy Stockfish again by itself, and after another failure on request', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const answers = [json({ error: 'engine_busy' }, 503), json({ error: 'engine_failed' }, 503), json(afterE5())]
    const requests = stub((method, url) => url === `${BASE}/7/replies/1` ? answers.shift() : undefined,
      home({ game: game({ phase: 'bot_to_move', ply: 1, fen: AFTER_E4, moves: ['e2e4'] }) }))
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
    const waiting = game({ phase: 'bot_to_move', ply: 1, fen: AFTER_E4, moves: ['e2e4'] })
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

  it('resigns after a confirmation, then offers the stored game and a new one', async () => {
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
    expect(await screen.findByText('0 wins in a row, 5 beat it.')).toBeInTheDocument()
    // With no rating beaten, the corner says 0.
    expect(screen.getByText('Highest rating beaten')).toHaveTextContent('Highest rating beaten 0')
    expect(screen.queryByRole('button', { name: 'Resign' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'New game' }))
    await waitFor(() => expect(requests).toContain(`POST ${BASE} {"rating":1500,"minutes":10,"side":"white","openings":[],"commonMoves":false}`))
    expect(await screen.findByRole('region', { name: 'New game' })).toBeInTheDocument()
  })

  it('aborts a game that nothing depends on, and sets up the next', async () => {
    const requests = stub((method, url, body) => {
      if (url === `${BASE}/7/abort`) return new Response(null, { status: 204 })
      if (method === 'POST' && url === BASE) return json({ ...setUp(body), id: 8 }, 201)
      return undefined
    }, home({ game: afterE5() }))
    renderPlay()
    fireEvent.click(await screen.findByRole('button', { name: 'Abort' }))
    expect(screen.getByText('An aborted game is not kept and does not count.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Keep playing' }))
    expect(requests.some((request) => request.includes('/abort'))).toBe(false)
    // The way back to the starting position is to abort, so that button asks the same.
    fireEvent.click(screen.getByRole('button', { name: 'Starting position' }))
    fireEvent.click(screen.getByRole('button', { name: 'Abort the game' }))
    expect(await screen.findByRole('region', { name: 'New game' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Starting position' })).toBeDisabled()
    expect(requests).toContain(`POST ${BASE}/7/abort {"endStreak":false}`)
    expect(screen.queryByRole('button', { name: 'Abort' })).not.toBeInTheDocument()
  })

  it('takes an aborted game off the board at once, so a late reply to it sets up nothing', async () => {
    let answerReply: (response: Response) => void = () => {}
    let answerStart: (response: Response) => void = () => {}
    const waiting = game({ phase: 'bot_to_move', ply: 3, fen: AFTER_E5, moves: ['e2e4', 'e7e5', 'g1f3'] })
    const requests = stub((method, url) => {
      if (url === `${BASE}/7/replies/3`) return new Promise<Response>((resolve) => { answerReply = resolve })
      if (url === `${BASE}/7/abort`) return new Response(null, { status: 204 })
      if (method === 'POST' && url === BASE) return new Promise<Response>((resolve) => { answerStart = resolve })
      return undefined
    }, home({ game: waiting }))
    renderPlay()
    fireEvent.click(await screen.findByRole('button', { name: 'Abort' }))
    fireEvent.click(screen.getByRole('button', { name: 'Abort the game' }))
    expect(await screen.findByRole('region', { name: 'New game' })).toBeInTheDocument()
    await waitFor(() => expect(requests.filter((request) => request.startsWith(`POST ${BASE} `))).toHaveLength(1))
    const reads = requests.filter((request) => request.startsWith(`GET ${BASE}`)).length
    await act(() => Promise.resolve(answerReply(json({ error: 'bot_game_not_found' }, 404))))
    await act(() => Promise.resolve(answerStart(json(game({ id: 8 }), 201))))
    expect(await board(/It is your move/)).toBeInTheDocument()
    expect(requests.filter((request) => request.startsWith(`POST ${BASE} `))).toHaveLength(1)
    expect(requests.filter((request) => request.startsWith(`GET ${BASE}`)).length).toBe(reads)
  })

  it('says that aborting ends the streak before it does, also when Stockfish cannot judge', async () => {
    const answers = [json({ error: 'engine_busy' }, 503), json({ error: 'bot_game_losing' }, 409), new Response(null, { status: 204 })]
    const requests = stub((method, url, body) => {
      if (url === `${BASE}/7/abort`) return answers.shift()
      if (method === 'POST' && url === BASE) return json({ ...setUp(body), id: 8 }, 201)
      return undefined
    }, home({ game: afterE5() }))
    renderPlay()
    fireEvent.click(await screen.findByRole('button', { name: 'Abort' }))
    fireEvent.click(screen.getByRole('button', { name: 'Abort the game' }))
    expect(await screen.findByText(/^Stockfish could not check whether you are losing\./)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('You are losing, so aborting ends your winning streak.')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'The game' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Abort and end the streak' }))
    expect(await screen.findByRole('region', { name: 'New game' })).toBeInTheDocument()
    expect(requests.filter((request) => request.includes('/abort'))).toEqual([
      `POST ${BASE}/7/abort {"endStreak":false}`, `POST ${BASE}/7/abort {"endStreak":false}`, `POST ${BASE}/7/abort {"endStreak":true}`,
    ])
  })

  it('shows the most common moves once the game is marked, and remembers the switch', async () => {
    const requests = stub((method, url, body) => {
      if (url === `${BASE}/7/common-moves`) return json(afterE5({ commonMoves: true }))
      if (url.startsWith('/api/explorer/lichess')) return json(LICHESS)
      if (url === `${BASE}/7/moves/2`) return json(game({ phase: 'bot_to_move', ply: 3, fen: AFTER_E5, moves: ['e2e4', 'e7e5', 'g1f3'], commonMoves: true }))
      if (url === `${BASE}/7/replies/3`) return new Promise<Response>(() => {})
      if (method === 'POST' && url === BASE) return json(setUp(body), 201)
      return undefined
    }, home({ game: afterE5() }))
    const first = renderPlay()
    await board(/It is your move/)
    expect(screen.queryByText('Most played in Lichess')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
    const box = screen.getByRole('dialog', { name: 'Settings' })
    expect(box).toHaveTextContent('does not count, won or lost')
    fireEvent.click(within(box).getByRole('switch', { name: 'Most common moves' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Play Nf3' }))
    expect(screen.getByText('This game does not count: it shows the most common moves.')).toBeInTheDocument()
    await waitFor(() => expect(requests).toContain(`POST ${BASE}/7/moves/2 {"move":"g1f3"}`))
    expect(requests).toContain(`POST ${BASE}/7/common-moves {"on":true}`)

    // The next game is set up with the switch as it was left.
    first.unmount()
    const next = stub((method, url, body) => method === 'POST' && url === BASE ? json(setUp(body), 201)
      : url.startsWith('/api/explorer/lichess') ? json(LICHESS) : undefined)
    renderPlay()
    expect(await screen.findByRole('button', { name: 'Play Nf3' })).toBeInTheDocument()
    expect(next).toContain(`POST ${BASE} {"rating":1500,"minutes":10,"side":"white","openings":[],"commonMoves":true}`)
  })

  it('hides the most common moves during a game that stays marked, and keeps them off when marking fails', async () => {
    localStorage.setItem('chess-tweek.play-stockfish.common-moves', 'on')
    let marked = true
    const requests = stub((_, url) => url.startsWith('/api/explorer/lichess') ? json(LICHESS)
      : url.endsWith('/common-moves') ? json({ error: 'internal_error' }, 500)
        : url === BASE ? json(home({ game: afterE5({ commonMoves: marked }) })) : undefined)
    const first = renderPlay()
    await screen.findByRole('button', { name: 'Play Nf3' })
    fireEvent.click(screen.getByRole('button', { name: 'Previous move' }))
    expect(screen.getByText('Go to the last move to see the most played moves.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
    fireEvent.click(screen.getByRole('switch', { name: 'Most common moves' }))
    expect(screen.queryByText(/to see the most played moves/)).not.toBeInTheDocument()
    expect(screen.getByText(/^This game does not count/)).toBeInTheDocument()
    expect(requests.some((request) => request.includes('/common-moves'))).toBe(false)
    first.unmount()

    marked = false
    renderPlay()
    await board(/It is your move/)
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
    fireEvent.click(screen.getByRole('switch', { name: 'Most common moves' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The most common moves could not be switched.')
    expect(screen.queryByText('Most played in Lichess')).not.toBeInTheDocument()
  })

  it('goes on with a game that another tab began', async () => {
    let reads = 0
    stub((method, url) => {
      if (method === 'POST' && url === BASE) return json({ error: 'bot_game_in_progress' }, 409)
      if (method === 'GET' && url === BASE && reads++ > 0) return json(home({ game: afterE5({ rating: 900 }) }))
      return undefined
    })
    renderPlay()
    expect(await screen.findByRole('region', { name: 'The game' })).toBeInTheDocument()
    expect(screen.getByText('Stockfish 900')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('says why no game could be set up, tries again, and hands over a lost session', async () => {
    let reads = 0
    let benchmarked = false
    stub((method, url) => {
      if (method === 'POST' && url === BASE) return benchmarked ? json(game(), 201) : json({ error: 'engine_profile_missing' }, 409)
      if (method === 'GET' && url === BASE && reads++ === 0) return json({ error: 'internal_error' }, 500)
      return undefined
    })
    const first = renderPlay()
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByText(/Run the benchmark in Settings first\./)).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'The starting position' })).toBeInTheDocument()
    benchmarked = true
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await board(/It is your move/)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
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

async function board(name: RegExp) {
  return await screen.findByRole('group', { name })
}

/** The board's squares as they are drawn, from the top left. */
function squares() {
  return [...document.querySelectorAll('button[data-square]')].map((square) => square.getAttribute('data-square'))
}

/** The game the server sets up for a request; My London and the London System are White's. */
function setUp(body: string) {
  const { rating, minutes, side, openings, commonMoves } = JSON.parse(body) as Pick<BotGame, 'rating' | 'minutes' | 'openings' | 'commonMoves'> & { side: 'white' | 'black' }
  const ownerSide = openings.length > 0 ? 'black' : side
  return game({ rating, minutes, ownerSide, commonMoves, phase: ownerSide === 'white' ? 'owner_to_move' : 'bot_to_move', ownerMs: minutes * 60_000,
    openings: openings.map(({ repertoireId, name }) => ({ repertoireId: repertoireId ?? null, name: name ?? null })) })
}

function blackAfterE4(overrides: Partial<BotGame> = {}) {
  return game({ ownerSide: 'black', ply: 1, fen: AFTER_E4, moves: ['e2e4'], ...overrides })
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
    const handled = handler(method, url, init?.body === undefined ? '' : requestBody(init))
    if (handled !== undefined) return handled
    if (method === 'GET' && url === BASE) return json(answer)
    throw new Error(`Unexpected request: ${method} ${url}`)
  })))
  return requests
}

function game(overrides: Partial<BotGame> = {}): BotGame {
  return {
    id: 7, ownerSide: 'white', rating: 1500, minutes: 10, openings: [], phase: 'owner_to_move', ply: 0, fen: START,
    moves: [], ownerMs: 600_000, clockRunning: false, commonMoves: false, ending: null, result: null, storedGameId: null,
    ...overrides,
  }
}

function afterE5(overrides: Partial<BotGame> = {}) {
  return game({ ply: 2, fen: AFTER_E5, moves: ['e2e4', 'e7e5'], clockRunning: true, ...overrides })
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
