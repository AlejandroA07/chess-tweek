import { act, fireEvent, renderWithRouter, screen, waitFor, within } from '../../test/render'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { requestBody, requestUrl, settle } from '../../test/fetchStub'
import { ThinkingPractice, thinkingRoute } from './ThinkingPractice'
import { clockText, highestBeatenText, resultText } from './playText'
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

  it('starts a game from the Play button with the chosen rating, timer, and openings', async () => {
    const requests = stub((method, url, body) => {
      if (method === 'POST' && url === BASE) return json(setUp(body), 201)
      if (url.includes('/replies/')) return new Promise<Response>(() => {})
      if (url === `${BASE}/openings?query=london`) {
        return json({ openings: [{ name: 'London System', botSide: 'white' }, { name: 'London System, with Bd3', botSide: 'white' }] })
      }
      return undefined
    }, home({ repertoires: REPERTOIRES }))
    renderPlay()

    // White is at the bottom, and nothing is set up on the server until Play is pressed.
    expect(await board(/^The starting position, seen as White$/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^e2, white pawn/ })).toBeDisabled()
    expect(requests).toEqual([`GET ${BASE}`])
    fireEvent.click(rating())
    fireEvent.click(screen.getByRole('option', { name: 'Full strength, not beaten' }))
    expect(rating()).toHaveTextContent('Max')

    // Folded away: the repertoires, then those of each opening. The board turns to the other side.
    expect(screen.queryByRole('button', { name: 'London System' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Repertoires' }))
    fireEvent.click(screen.getByRole('button', { name: 'London System' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'for blitz (played by White)' }))
    expect(screen.getByRole('checkbox', { name: 'Main repertoire (played by White)' })).not.toBeChecked()
    expect(await board(/seen as Black/)).toBeInTheDocument()
    expect(squares()[0]).toBe('h1')
    expect(screen.getByRole('button', { name: 'Flip board' })).toBeDisabled()

    const search = screen.getByRole('searchbox', { name: 'Search openings' })
    fireEvent.change(search, { target: { value: 'l' } })
    fireEvent.change(search, { target: { value: 'london' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Add London System' }))
    expect(screen.getByRole('button', { name: 'Add London System' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Add London System, with Bd3' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove London System, with Bd3' }))
    expect(within(screen.getByRole('list', { name: 'Chosen openings' })).getAllByRole('listitem').map((item) => item.firstChild?.textContent))
      .toEqual(['London System (for blitz) (played by White)', 'London System (played by White)'])
    // One letter asks for nothing.
    expect(requests.filter((request) => request.includes('/openings?'))).toEqual([`GET ${BASE}/openings?query=london`])

    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    expect(await board(/you play black\. Stockfish is to move/)).toBeInTheDocument()
    expect(requests.filter((request) => request.startsWith(`POST ${BASE} `))).toEqual([
      `POST ${BASE} {"rating":3200,"minutes":10,"timed":false,"side":"white","openings":[{"repertoireId":4},{"name":"London System"}],"casual":false}`,
    ])
  })

  it('has one timer, off at first, whose minutes are edited in place', async () => {
    const requests = stub((method, url, body) => method === 'POST' && url === BASE ? json(setUp(body), 201) : undefined,
      home({ game: finished({ minutes: 7, timed: true, ending: 'resignation', result: 'loss' }) }))
    renderPlay()
    // The minutes are those of the last game, which had a timer.
    const minutes = await screen.findByRole('spinbutton', { name: 'Your minutes' })
    expect(minutes).toHaveValue('7')
    expect(minutes).toBeDisabled()
    expect(screen.getByRole('group', { name: 'Your clock' })).toHaveTextContent(':00')
    const timer = screen.getByRole('switch', { name: 'Timer' })
    expect(timer).not.toBeChecked()
    fireEvent.click(timer)
    fireEvent.click(screen.getByRole('button', { name: 'More time' }))
    expect(minutes).toHaveValue('10')
    fireEvent.keyDown(minutes, { key: 'ArrowDown' })
    expect(minutes).toHaveValue('5')
    // Empty while typing, it keeps the time it had; more than the most becomes the most.
    fireEvent.change(minutes, { target: { value: '' } })
    expect(minutes).toHaveValue('')
    fireEvent.blur(minutes)
    expect(minutes).toHaveValue('5')
    fireEvent.change(minutes, { target: { value: '999' } })
    fireEvent.blur(minutes)
    expect(minutes).toHaveValue('180')
    expect(screen.getByRole('button', { name: 'More time' })).toBeDisabled()
    fireEvent.change(minutes, { target: { value: '12' } })

    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    expect(await screen.findByRole('timer', { name: 'Your clock' })).toHaveTextContent(/^12:00$/)
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument()
    expect(requests).toContain(`POST ${BASE} {"rating":1500,"minutes":12,"timed":true,"side":"white","openings":[],"casual":false}`)
  })

  it('shows no clock in a game without the timer', async () => {
    stub(() => undefined, home({ game: afterE5({ timed: false, clockRunning: false }) }))
    renderPlay()
    await board(/It is your move/)
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
  })

  it('flips the board to play Black, where Stockfish moves first', async () => {
    const requests = stub((method, url, body) => {
      if (method === 'POST' && url === BASE) return json(setUp(body), 201)
      if (url === `${BASE}/7/replies/0`) return json(blackAfterE4())
      return undefined
    })
    renderPlay()
    await board(/seen as White/)
    fireEvent.click(screen.getByRole('button', { name: 'Flip board' }))
    expect(squares()[0]).toBe('h1')
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))

    expect(await board(/you play black\. It is your move/)).toBeInTheDocument()
    expect(squares()[0]).toBe('h1')
    expect(screen.getByRole('button', { name: /^e4, white pawn/ })).toBeInTheDocument()
    expect(requests).toEqual([
      `GET ${BASE}`,
      `POST ${BASE} {"rating":1500,"minutes":10,"timed":false,"side":"black","openings":[],"casual":false}`,
      `POST ${BASE}/7/replies/0`,
    ])
    // During the game the button only turns the view.
    fireEvent.click(screen.getByRole('button', { name: 'Flip board' }))
    expect(squares()[0]).toBe('a8')
    expect(requests).toHaveLength(3)
  })

  it('chooses the side with White and Black, unless an opening decides it', async () => {
    const requests = stub((method, url, body) => method === 'POST' && url === BASE ? json(setUp(body), 201)
      : url.includes('/replies/') ? new Promise<Response>(() => {}) : undefined, home({ repertoires: REPERTOIRES }))
    renderPlay()
    await board(/seen as White/)
    const side = (name: string) => screen.getByRole('radio', { name })
    expect(side('White')).toBeChecked()
    fireEvent.click(screen.getByRole('checkbox', { name: 'All repertoires' }))
    expect(side('Black')).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox', { name: 'All repertoires' }))
    fireEvent.click(side('Black'))
    expect(await board(/seen as Black/)).toBeInTheDocument()
    // Flipping the board is the same choice.
    fireEvent.click(screen.getByRole('button', { name: 'Flip board' }))
    expect(side('White')).toBeChecked()
    fireEvent.click(side('Black'))
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    await waitFor(() => expect(requests).toContain(
      `POST ${BASE} {"rating":1500,"minutes":10,"timed":false,"side":"black","openings":[],"casual":false}`))
  })

  it('offers a draw once in each position, and ends the game when Stockfish agrees', async () => {
    const later = afterE5({ ply: 4, moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6'] })
    const answers = [json({ error: 'bot_game_draw_refused' }, 409), json(finished({ ending: 'agreement', result: 'draw' }))]
    const requests = stub((method, url) => url === `${BASE}/7/draw` ? answers.shift()
      : url === `${BASE}/7/moves/2` ? json({ ...later, ply: 3, phase: 'bot_to_move', moves: later.moves.slice(0, 3) })
        : url === `${BASE}/7/replies/3` ? json(later) : undefined, home({ game: afterE5() }))
    renderPlay()
    fireEvent.click(await screen.findByRole('button', { name: 'Draw' }))
    expect(screen.getByText('A draw ends your winning streak.')).toBeInTheDocument()
    expect(requests).toHaveLength(1)
    fireEvent.click(answer('Draw'))
    expect(await screen.findByText('Stockfish stands better and plays on.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Draw' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Resign' })).toBeEnabled()

    play('g1', 'white knight', 'f3')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Draw' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Draw' }))
    fireEvent.click(answer('Draw'))
    expect(await screen.findByText('Draw by agreement.')).toBeInTheDocument()
    expect(requests.filter((request) => request.endsWith('/draw'))).toHaveLength(2)
  })

  it('takes no other choice while the game is starting', async () => {
    let answer: (response: Response) => void = () => {}
    const requests = stub((method, url) => method === 'POST' && url === BASE
      ? new Promise<Response>((resolve) => { answer = resolve }) : undefined)
    renderPlay()
    fireEvent.click(await screen.findByRole('button', { name: 'Play' }))
    for (const name of ['Play', 'Flip board', 'Repertoires']) expect(screen.getByRole('button', { name })).toBeDisabled()
    expect(rating()).toBeDisabled()
    expect(screen.getByRole('switch', { name: 'Timer' })).toBeDisabled()
    await waitFor(() => expect(requests).toHaveLength(2))
    await act(async () => { answer(json(game(), 201)); await Promise.resolve() })
    expect(await board(/It is your move/)).toBeInTheDocument()
    expect(requests).toHaveLength(2)
  })

  it('chooses repertoires together and leaves out one that was deleted', async () => {
    const requests = stub((method, url, body) => method === 'POST' && url === BASE ? json(setUp(body), 201)
      : url.includes('/replies/') ? new Promise<Response>(() => {}) : undefined, home({
      game: finished({ rating: 800, minutes: 3, ending: 'resignation', result: 'loss',
        openings: [{ repertoireId: 9, name: null, botSide: null }, { repertoireId: null, name: 'London System', botSide: 'white' }] }),
      repertoires: REPERTOIRES,
    }))
    renderPlay()

    // The last settings start the next game, without the repertoire that is gone.
    expect(await screen.findByRole('combobox', { name: 'Stockfish' })).toHaveTextContent('800')
    expect(within(screen.getByRole('list', { name: 'Chosen openings' })).getAllByRole('listitem')).toHaveLength(1)
    expect(await board(/seen as Black/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Repertoires' }))
    const all = screen.getByRole('checkbox', { name: 'All repertoires' })
    const london = screen.getByRole('checkbox', { name: 'All repertoires of London System' })
    fireEvent.click(london)
    expect(london).toBeChecked()
    // Only some of all the repertoires.
    expect(all).toBePartiallyChecked()
    fireEvent.click(all)
    expect(all).toBeChecked()
    fireEvent.click(all)
    expect(london).not.toBeChecked()
    expect(within(screen.getByRole('list', { name: 'Chosen openings' })).getAllByRole('listitem')).toHaveLength(1)
    fireEvent.click(all)
    // Openings of both sides: which it is shows once the game has started.
    expect(await board(/seen as White/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    await waitFor(() => expect(requests).toContain(
      `POST ${BASE} {"rating":800,"minutes":3,"timed":false,"side":"white","openings":[{"name":"London System"},{"repertoireId":3},{"repertoireId":4},{"repertoireId":5}],"casual":false}`))
  })

  it('takes no more repertoires than fit', async () => {
    const answer = home({ repertoires: REPERTOIRES })
    stub(() => undefined, { ...answer, choices: { ...answer.choices, maxOpenings: 2 } })
    renderPlay()
    fireEvent.click(await screen.findByRole('button', { name: 'Repertoires' }))
    const all = screen.getByRole('checkbox', { name: 'All repertoires' })
    fireEvent.click(all)
    expect(all).toBePartiallyChecked()
    expect(screen.getByRole('checkbox', { name: 'All repertoires of London System' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'All repertoires of Caro-Kann Defense' })).toBeDisabled()
    expect(screen.getByText('No more openings can be added.')).toBeInTheDocument()
    // With no room left, the checkbox takes them off again.
    fireEvent.click(all)
    expect(all).not.toBePartiallyChecked()
    expect(screen.queryByRole('list', { name: 'Chosen openings' })).not.toBeInTheDocument()
  })

  it('shows each rating as beaten or not, chosen from the list, the arrows or the keys', async () => {
    stub(() => undefined)
    renderPlay()
    await board(/seen as White/)
    expect(rating()).toHaveTextContent('1500, not beaten')
    const score = () => screen.getByRole('region', { name: 'Score' }).textContent
    expect(score()).toBe('ScoreWins2Losses0Current streak2/5')
    fireEvent.click(rating())
    const list = screen.getByRole('listbox', { name: 'Stockfish' })
    expect(within(list).getAllByRole('option')).toHaveLength(57)
    expect(within(list).getAllByRole('option')[0]).toHaveTextContent('Max')
    expect(within(list).getByRole('option', { selected: true })).toHaveTextContent('1500')
    expect(within(list).getByRole('option', { name: '1200 (estimated), beaten' })).toHaveAttribute('data-beaten', 'true')
    expect(within(list).getByRole('option', { name: '1250 (estimated), not beaten' })).toHaveAttribute('data-beaten', 'false')
    fireEvent.click(within(list).getByRole('option', { name: /^1200 / }))
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(rating()).toHaveTextContent('1200 (estimated), beaten')
    expect(score()).toBe('ScoreWins6Losses1Current streak0/5')
    fireEvent.click(screen.getByRole('button', { name: 'Stronger' }))
    expect(rating()).toHaveTextContent('1250')
    fireEvent.keyDown(rating(), { key: 'ArrowDown' })
    fireEvent.keyDown(rating(), { key: 'ArrowDown' })
    expect(rating()).toHaveTextContent('1150')

    fireEvent.click(rating())
    fireEvent.keyDown(rating(), { key: 'Escape' })
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    fireEvent.click(rating())
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    fireEvent.click(rating())
    fireEvent.click(screen.getByRole('option', { name: /^400 / }))
    expect(screen.getByRole('button', { name: 'Weaker' })).toBeDisabled()
  })

  it('says so when there are no repertoires', async () => {
    stub(() => undefined)
    renderPlay()
    fireEvent.click(await screen.findByRole('button', { name: 'Repertoires' }))
    expect(screen.getByText('You have no repertoires yet.')).toBeInTheDocument()
  })

  it('goes on from Play to the first move, and Stockfish answers each move by itself', async () => {
    const requests = stub((method, url) => {
      if (method === 'POST' && url === BASE) return json(game({ timed: true }), 201)
      if (url === `${BASE}/7/moves/0`) return json(game({ phase: 'bot_to_move', ply: 1, fen: AFTER_E4, moves: ['e2e4'], timed: true }))
      if (url === `${BASE}/7/replies/1`) return json(afterE5())
      return undefined
    })
    renderPlay()

    await start()
    // Nothing is lost yet, so the game can be left but not resigned.
    expect(screen.getByRole('button', { name: 'Abort' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Draw' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Resign' })).toBeDisabled()
    play('e2', 'white pawn', 'e4')
    expect(await screen.findByRole('button', { name: /^e5, black pawn/ })).toBeInTheDocument()
    expect(requests.filter((request) => request.startsWith('POST')).slice(1)).toEqual([
      `POST ${BASE}/7/moves/0 {"move":"e2e4"}`, `POST ${BASE}/7/replies/1`,
    ])
    const region = screen.getByRole('region', { name: 'The game' })
    expect(within(region).getByRole('img', { name: '1500, not beaten' })).toBeInTheDocument()
    for (const name of ['Abort', 'Draw', 'Resign']) expect(within(region).getByRole('button', { name })).toBeEnabled()
    // The side is settled.
    expect(within(region).queryByRole('radio')).not.toBeInTheDocument()
    expect(within(region).getByRole('timer', { name: 'Your clock' })).toHaveAttribute('data-running', 'true')
    // No help during a game, and nothing left to choose.
    expect(screen.queryByTestId('evaluation-bar')).not.toBeInTheDocument()
    expect(within(region).queryByRole('combobox')).not.toBeInTheDocument()
    expect(within(region).queryByRole('group', { name: 'Choose an opening for Stockfish' })).not.toBeInTheDocument()
    expect(within(region).queryByRole('button', { name: 'Play' })).not.toBeInTheDocument()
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
    // The box lists the moves and names the opening; a move shows its position.
    const moves = screen.getByRole('region', { name: 'Moves' })
    expect(moves).toHaveTextContent('Starting position')
    fireEvent.click(within(moves).getByRole('button', { name: 'Show 1. e4' }))
    expect(moves).toHaveTextContent("B00 King's Pawn Game")
    expect(within(moves).getByRole('button', { name: 'Show 1. e4' })).toHaveAttribute('aria-current', 'step')
    expect(await board(/An earlier position/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Last position' }))
    expect(screen.getByRole('button', { name: /^e4, white pawn/ })).toBeEnabled()
    expect(requests).toEqual([`GET ${BASE}`])
  })

  it('opens on the game as it is now after leaving the page and coming back', async () => {
    let current: unknown = home({ game: game({ timed: true }) })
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
    stub((method, url) => method === 'POST' && url === BASE ? json(game(), 201)
      : url === `${BASE}/7/moves/0` ? json({ error: 'illegal_training_move' }, 400) : undefined)
    renderPlay()
    await start()
    play('e2', 'white pawn', 'e4')
    expect(await screen.findByRole('alert')).toHaveTextContent('That move is not legal in this position.')
    expect(screen.getByRole('button', { name: /^e2, white pawn/ })).toBeEnabled()
  })

  it('shows the game as it is now when another tab played on', async () => {
    let reads = 0
    stub((method, url) => {
      if (method === 'POST' && url === BASE) return json(game(), 201)
      if (url === `${BASE}/7/moves/0`) return json({ error: 'bot_game_stale' }, 409)
      if (method === 'GET' && url === BASE) return json(home({ game: reads++ === 0 ? game() : afterE5() }))
      return undefined
    })
    renderPlay()
    await start()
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
          ratings: [{ rating: 1500, wins: 2, draws: 0, losses: 1, streak: 0, bestStreak: 0, beaten: false }] }))
      }
      if (method === 'POST' && url === BASE) return json(game({ id: 8 }), 201)
      return undefined
    }, home({ game: afterE5() }))
    renderPlay()

    fireEvent.click(await screen.findByRole('button', { name: 'Resign' }))
    // The buttons stay under the box, and each opens its own question.
    expect(screen.getByRole('dialog', { name: 'End the game?' })).toHaveTextContent('This counts as a loss.')
    fireEvent.click(screen.getByRole('button', { name: 'Abort' }))
    expect(screen.getByRole('dialog', { name: 'End the game?' })).toHaveTextContent('The game will not count.')
    for (const leave of [
      () => fireEvent.click(screen.getByRole('button', { name: 'Cancel' })),
      () => fireEvent.keyDown(document.body, { key: 'Escape' }),
      () => fireEvent.pointerDown(document.body),
    ]) {
      leave()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Resign' }))
    }
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(requests.some((request) => request.includes('/resign'))).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Resign' }))
    fireEvent.click(answer('Resign'))

    expect(await screen.findByText('You resigned.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open the game' })).toHaveAttribute('href', `#/games/bot/${STORED}`)
    for (const name of ['Abort', 'Draw', 'Resign']) expect(screen.getByRole('button', { name })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'New game' }))
    expect(await screen.findByRole('region', { name: 'New game' })).toBeInTheDocument()
    // The next game keeps the timer as it was.
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    await waitFor(() => expect(requests).toContain(`POST ${BASE} {"rating":1500,"minutes":10,"timed":true,"side":"white","openings":[],"casual":false}`))
  })

  it('aborts a game that nothing depends on, and goes back to the choices', async () => {
    const requests = stub((method, url) => url === `${BASE}/7/abort` ? new Response(null, { status: 204 }) : undefined,
      home({ game: afterE5() }))
    renderPlay()
    fireEvent.click(await screen.findByRole('button', { name: 'Abort' }))
    expect(screen.getByText('The game will not count.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(requests.some((request) => request.includes('/abort'))).toBe(false)
    // The way back to the starting position is to abort, so that button asks the same.
    fireEvent.click(screen.getByRole('button', { name: 'Starting position' }))
    fireEvent.click(answer('Abort'))
    expect(await screen.findByRole('region', { name: 'New game' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Starting position' })).toBeDisabled()
    expect(requests).toContain(`POST ${BASE}/7/abort {"endStreak":false}`)
    expect(screen.getByRole('button', { name: 'Abort' })).toBeDisabled()
    expect(requests.some((request) => request.startsWith(`POST ${BASE} `))).toBe(false)
  })

  it('takes an aborted game off the board at once, so a late reply to it changes nothing', async () => {
    let answerReply: (response: Response) => void = () => {}
    const waiting = game({ phase: 'bot_to_move', ply: 3, fen: AFTER_E5, moves: ['e2e4', 'e7e5', 'g1f3'] })
    const requests = stub((method, url) => {
      if (url === `${BASE}/7/replies/3`) return new Promise<Response>((resolve) => { answerReply = resolve })
      if (url === `${BASE}/7/abort`) return new Response(null, { status: 204 })
      if (method === 'POST' && url === BASE) return json(game({ id: 8 }), 201)
      return undefined
    }, home({ game: waiting }))
    renderPlay()
    fireEvent.click(await screen.findByRole('button', { name: 'Abort' }))
    fireEvent.click(answer('Abort'))
    await start()
    const before = requests.length
    await act(() => Promise.resolve(answerReply(json({ error: 'bot_game_not_found' }, 404))))
    expect(await board(/It is your move/)).toBeInTheDocument()
    expect(requests).toHaveLength(before)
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
    fireEvent.click(answer('Abort'))
    expect(await screen.findByText(/^Stockfish could not check whether you are losing\./)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('You are losing, so this ends your winning streak.')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'The game' })).toBeInTheDocument()
    fireEvent.click(answer('Abort'))
    expect(await screen.findByRole('region', { name: 'New game' })).toBeInTheDocument()
    expect(requests.filter((request) => request.includes('/abort'))).toEqual([
      `POST ${BASE}/7/abort {"endStreak":false}`, `POST ${BASE}/7/abort {"endStreak":false}`, `POST ${BASE}/7/abort {"endStreak":true}`,
    ])
  })

  it('chooses a casual game, without a clock or a score, and shows the most common moves in it', async () => {
    const answer = (method: string, url: string, body: string) => {
      if (url.startsWith('/api/explorer/lichess')) return json(LICHESS)
      if (method === 'POST' && url === BASE) return json(setUp(body), 201)
      if (url === `${BASE}/7/moves/0`) return json(game({ casual: true, phase: 'bot_to_move', ply: 1, fen: AFTER_E4, moves: ['g1f3'], sans: ['Nf3'] }))
      if (url === `${BASE}/7/replies/1`) return new Promise<Response>(() => {})
      return undefined
    }
    const requests = stub(answer)
    const first = renderPlay()
    await board(/seen as White/)
    fireEvent.click(screen.getByRole('switch', { name: 'Timer' }))
    expect(screen.getByRole('radio', { name: 'Rated' })).toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
    const common = () => screen.getByRole('switch', { name: 'Most common moves' })
    expect(common()).toBeDisabled()
    expect(screen.getByRole('dialog', { name: 'Settings' })).toHaveTextContent('For casual games only.')

    fireEvent.click(screen.getByRole('radio', { name: 'Casual' }))
    expect(screen.getByRole('switch', { name: 'Timer' })).toBeDisabled()
    expect(screen.getByRole('switch', { name: 'Timer' })).not.toBeChecked()
    expect(screen.queryByRole('region', { name: 'Score' })).not.toBeInTheDocument()
    fireEvent.click(common())
    await start()
    expect(requests).toContain(`POST ${BASE} {"rating":1500,"minutes":10,"timed":false,"side":"white","openings":[],"casual":true}`)
    // The mode is settled with the game.
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    expect(screen.getByText('Casual game')).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'Play Nf3' }))
    await waitFor(() => expect(requests).toContain(`POST ${BASE}/7/moves/0 {"move":"g1f3"}`))
    // The players in the group of the app's rating, 1500 here, whatever Stockfish's is.
    expect(screen.getByRole('heading', { name: 'Most played at 1400–1599' })).toBeInTheDocument()
    expect(requests.find((request) => request.includes('/explorer/lichess'))).toMatch(/speeds=rapid&ratings=1400$/)

    // The switch is remembered, but a rated game never shows them.
    first.unmount()
    stub(answer)
    renderPlay()
    await start()
    expect(await board(/It is your move/)).toBeInTheDocument()
    expect(screen.queryByText(/^Most played/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Take back' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Hint' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
    expect(common()).toBeDisabled()
  })

  it('hides the most common moves while looking back, and turns them off during a casual game', async () => {
    localStorage.setItem('chess-tweek.play-stockfish.common-moves', 'on')
    const requests = stub((_, url) => url.startsWith('/api/explorer/lichess') ? json(LICHESS) : undefined, home({ game: casualAfterE5() }))
    renderPlay()
    await screen.findByRole('button', { name: 'Play Nf3' })
    fireEvent.click(screen.getByRole('button', { name: 'Previous move' }))
    expect(screen.getByText('Go to the last move to see the most played moves.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
    fireEvent.click(screen.getByRole('switch', { name: 'Most common moves' }))
    expect(screen.queryByText(/to see the most played moves/)).not.toBeInTheDocument()
    expect(requests.some((request) => request.startsWith('POST'))).toBe(false)
  })

  it('takes a move back with the reply to it, and Stockfish answers the next one too', async () => {
    const nf3 = { casual: true, ply: 3, moves: ['e2e4', 'e7e5', 'g1f3'], sans: ['e4', 'e5', 'Nf3'], phase: 'bot_to_move' as const }
    const requests = stub((_, url) => {
      if (url === `${BASE}/7/moves/2`) return json(game(nf3))
      if (url === `${BASE}/7/replies/3`) {
        return json(game({ ...nf3, ply: 4, moves: [...nf3.moves, 'b8c6'], sans: [...nf3.sans, 'Nc6'], phase: 'owner_to_move' }))
      }
      if (url === `${BASE}/7/take-backs/4`) return json(casualAfterE5())
      if (url === `${BASE}/7/take-backs/2`) return json(game({ casual: true }))
      return undefined
    }, home({ game: casualAfterE5() }))
    renderPlay()
    await board(/It is your move/)
    const back = () => screen.getByRole('button', { name: 'Take back' })
    const moves = screen.getByRole('region', { name: 'Moves' })
    for (let turn = 1; turn <= 2; turn++) {
      play('g1', 'white knight', 'f3')
      expect(await within(moves).findByRole('button', { name: 'Show 2… Nc6' })).toBeInTheDocument()
      expect(requests.filter((request) => request.endsWith('/replies/3'))).toHaveLength(turn)
      // Also from an earlier position, which the board then leaves.
      fireEvent.click(screen.getByRole('button', { name: 'First position' }))
      fireEvent.click(back())
      await waitFor(() => expect(within(moves).queryByRole('button', { name: 'Show 2. Nf3' })).not.toBeInTheDocument())
      expect(await board(/It is your move/)).toBeInTheDocument()
    }
    fireEvent.click(back())
    await waitFor(() => expect(back()).toBeDisabled())
    expect(moves).toHaveTextContent('Starting position')
    expect(screen.getByRole('region', { name: 'The game' })).toBeInTheDocument()
  })

  it('says why a move could not be taken back', async () => {
    stub((_, url) => url.includes('/take-backs/') ? json({ error: 'internal_error' }, 500) : undefined, home({ game: casualAfterE5() }))
    renderPlay()
    fireEvent.click(await screen.findByRole('button', { name: 'Take back' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The move could not be taken back. Try again.')
  })

  it('does not say that no clock is running when Stockfish cannot answer a draw offer', async () => {
    stub((_, url) => url === `${BASE}/7/draw` ? json({ error: 'engine_busy' }, 503) : undefined, home({ game: afterE5() }))
    renderPlay()
    fireEvent.click(await screen.findByRole('button', { name: 'Draw' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Draw' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('The draw could not be offered. Stockfish is busy')
    expect(alert).not.toHaveTextContent('no clock')
  })

  it('hints the piece first and then the move, and forgets both with the next move', async () => {
    let answers = [json({ error: 'engine_busy' }, 503), json({ move: 'g1f3' }), json({ move: 'f1c4' })]
    const nf3 = { casual: true, ply: 3, moves: ['e2e4', 'e7e5', 'g1f3'], sans: ['e4', 'e5', 'Nf3'], phase: 'bot_to_move' as const }
    const requests = stub((_, url) => {
      if (url.includes('/hints/')) {
        const [next, ...rest] = answers
        answers = rest
        return next
      }
      if (url === `${BASE}/7/moves/2`) return json(game(nf3))
      if (url === `${BASE}/7/replies/3`) return json(game({ ...nf3, ply: 4, moves: [...nf3.moves, 'b8c6'], sans: [...nf3.sans, 'Nc6'], phase: 'owner_to_move' }))
      return undefined
    }, home({ game: casualAfterE5() }))
    renderPlay()
    fireEvent.click(await screen.findByRole('button', { name: 'Hint' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The hint could not be given. Stockfish is busy')

    // Asked from an earlier position, the board goes to the one the hint is for.
    fireEvent.click(screen.getByRole('button', { name: 'First position' }))
    fireEvent.click(screen.getByRole('button', { name: 'Hint' }))
    const showMove = await screen.findByRole('button', { name: 'Show move' })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(await board(/It is your move/)).toBeInTheDocument()
    const marked = () => [...document.querySelectorAll('[data-hint="true"]')].map((square) => square.getAttribute('data-square'))
    expect(marked()).toEqual(['g1'])
    expect(document.querySelector('[data-testid="best-move-arrow"]')).toBeNull()
    fireEvent.click(showMove)
    expect(document.querySelector('[data-testid="best-move-arrow"]')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Show move' })).toBeDisabled()
    expect(requests.filter((request) => request.includes('/hints/'))).toEqual([`POST ${BASE}/7/hints/2`, `POST ${BASE}/7/hints/2`])

    play('g1', 'white knight', 'f3')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Hint' })).toBeEnabled())
    expect(marked()).toEqual([])
    expect(document.querySelector('[data-testid="best-move-arrow"]')).toBeNull()
  })

  it('says that a casual game leaves the score as it is', async () => {
    stub(() => undefined, home({ game: casualAfterE5() }))
    renderPlay()
    for (const [name, text] of [['Resign', 'Your score stays as it is.'], ['Draw', 'Your score stays as it is.'], ['Abort', 'The game will not be saved.']]) {
      fireEvent.click(await screen.findByRole('button', { name }))
      expect(screen.getByRole('dialog', { name: 'End the game?' })).toHaveTextContent(text)
    }
  })

  it('goes on with a game that another tab began', async () => {
    let reads = 0
    stub((method, url) => {
      if (method === 'POST' && url === BASE) return json({ error: 'bot_game_in_progress' }, 409)
      if (method === 'GET' && url === BASE && reads++ > 0) return json(home({ game: afterE5({ rating: 900 }) }))
      return undefined
    })
    renderPlay()
    await start()
    expect(screen.getByRole('img', { name: '900 (estimated), not beaten' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('says why no game could be started, tries again, and hands over a lost session', async () => {
    let reads = 0
    let benchmarked = false
    stub((method, url) => {
      if (method === 'POST' && url === BASE) return benchmarked ? json(game(), 201) : json({ error: 'engine_profile_missing' }, 409)
      if (method === 'GET' && url === BASE && reads++ === 0) return json({ error: 'internal_error' }, 500)
      return undefined
    })
    const first = renderPlay()
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Play' }))
    expect(await screen.findByText(/Run the benchmark in Settings first\./)).toBeInTheDocument()
    benchmarked = true
    await start()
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
    ['agreement', 'draw', 'Draw by agreement.'],
    ['insufficient_material', 'draw', 'Draw: neither side has enough material to mate.'],
    ['threefold_repetition', 'draw', 'Draw by threefold repetition.'],
    ['fifty_move_rule', 'draw', 'Draw by the fifty-move rule.'],
    ['move_limit', 'draw', 'Draw: the game reached the longest game kept here.'],
  ] as const)('says how a game ended: %s, %s', (ending, result, text) => {
    expect(resultText({ ending, result })).toBe(text)
  })

  it('writes ratings', () => {
    const entry = { rating: 1500, wins: 1, draws: 0, losses: 0, streak: 1, bestStreak: 1, beaten: false }
    expect(highestBeatenText([entry])).toBe('No rating beaten yet')
    expect(highestBeatenText([{ ...entry, beaten: true }, { ...entry, rating: 3200, beaten: true }]))
      .toBe('Highest rating beaten: Full strength')
    expect(stockfishName(3200)).toBe('Stockfish at full strength')
    // A game kept from before the steps.
    expect([nearestRating(1523), nearestRating(3190), nearestRating(100)]).toEqual([1500, 3200, 400])
  })
})

const OPENINGS = [{ ply: 1, eco: 'B00', name: "King's Pawn Game" }]

const REPERTOIRES = [
  { id: 3, name: 'London System', opening: 'London System', subname: '', botSide: 'white' },
  { id: 4, name: 'London System (for blitz)', opening: 'London System', subname: 'for blitz', botSide: 'white' },
  { id: 5, name: 'Caro-Kann Defense', opening: 'Caro-Kann Defense', subname: '', botSide: 'black' },
]

function noFailure() {}

/** The button that ends the game, in the box that asks first. */
function answer(name: string) {
  return within(screen.getByRole('dialog', { name: 'End the game?' })).getByRole('button', { name })
}

/** Stockfish's rating, before a game. */
function rating() {
  return screen.getByRole('combobox', { name: 'Stockfish' })
}

/** Presses Play and waits for the game. */
async function start() {
  fireEvent.click(await screen.findByRole('button', { name: 'Play' }))
  await screen.findByRole('region', { name: 'The game' })
}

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

/** The game the server starts for a request; the London System is White's. */
function setUp(body: string) {
  const { rating, minutes, timed, side, openings, casual } = JSON.parse(body) as Pick<BotGame, 'rating' | 'minutes' | 'timed' | 'openings' | 'casual'> & { side: 'white' | 'black' }
  const ownerSide = openings.length > 0 ? 'black' : side
  return game({ rating, minutes, timed, ownerSide, casual, phase: ownerSide === 'white' ? 'owner_to_move' : 'bot_to_move', ownerMs: minutes * 60_000,
    openings: openings.map(({ repertoireId, name }) => ({ repertoireId: repertoireId ?? null, name: name ?? null, botSide: name === undefined ? null : 'white' })) })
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
    id: 7, ownerSide: 'white', rating: 1500, minutes: 10, timed: false, openings: [], phase: 'owner_to_move', ply: 0, fen: START,
    moves: [], sans: [], namedOpenings: [], ownerMs: 600_000, clockRunning: false, casual: false, ending: null, result: null, storedGameId: null,
    ...overrides,
  }
}

function afterE5(overrides: Partial<BotGame> = {}) {
  return game({ ply: 2, fen: AFTER_E5, moves: ['e2e4', 'e7e5'], sans: ['e4', 'e5'], namedOpenings: OPENINGS, timed: true, clockRunning: true, ...overrides })
}

function casualAfterE5() {
  return afterE5({ casual: true, timed: false, clockRunning: false })
}

function finished(overrides: Partial<BotGame>) {
  return afterE5({ phase: 'finished', clockRunning: false, storedGameId: STORED, ...overrides })
}

function home(overrides: object = {}) {
  return {
    game: null,
    ratings: [
      { rating: 1200, wins: 6, draws: 0, losses: 1, streak: 0, bestStreak: 5, beaten: true },
      { rating: 1500, wins: 2, draws: 0, losses: 0, streak: 2, bestStreak: 2, beaten: false },
    ],
    repertoires: [],
    choices: {
      lowestRating: 400, fullStrength: 3200, ratingStep: 50, lowestMeasuredRating: 1350, standardRating: 1500,
      standardMinutes: 10, maxMinutes: 180, winsToBeat: 5, maxOpenings: 50,
    },
    ...overrides,
  }
}

function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })
}
