import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { requestReview, type GameReview } from './reviewData'
import { ThinkingPractice, thinkingRoute } from './ThinkingPractice'

vi.mock('./reviewData', async (original) => ({
  ...await original<typeof import('./reviewData')>(),
  requestReview: vi.fn(),
}))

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

  it('lists the last analyzed games and favorites, opens one before the first mistake, and starts anywhere', async () => {
    const reviewed = vi.mocked(requestReview).mockResolvedValue(review())
    const requests = stub((method, url) => {
      if (method === 'POST' && url === GAMES) {
        return json(game({ openingPlies: 2, ply: 2, fen: AFTER_E5, previousFen: AFTER_E4, lastMove: 'e7e5', lastMoveSan: 'e5',
          moves: [move(0, 'e2e4', 'e4', false, []), move(1, 'e7e5', 'e5', false, [])] }), 201)
      }
      if (method === 'PUT' || method === 'DELETE') return new Response(null, { status: 204 })
      return undefined
    }, [], { recent: [start(card('game0001', 'Rival'), true), start(card('game0002', 'Other'), false)],
      favorites: [start(card('game0001', 'Rival'), true)] })
    renderGame()

    // The board opens ready to play from the standard position; the owner's games are a choice.
    expect(await screen.findByLabelText('The standard starting position')).toBeChecked()
    // The owner's games are listed under the board straight away.
    const recent = await screen.findByRole('region', { name: 'Your last 10 analyzed games' })
    await waitFor(() => expect(screen.getByLabelText('One of your games')).toBeEnabled())
    fireEvent.click(screen.getByLabelText('One of your games'))
    expect(screen.getByText('Choose one of your games under the board. It opens just before your first mistake.')).toBeInTheDocument()
    const favorites = screen.getByRole('region', { name: 'Favorites' })
    expect(within(recent).getAllByText('White · 1 Dec 2026 · C50 · Italian Game · Blitz')).toHaveLength(2)
    expect(within(favorites).getAllByRole('button', { name: 'Win against Rival (1480)' })).toHaveLength(1)
    // The side is the owner's own colour in the game, so it is not asked.
    expect(screen.queryByLabelText('White')).not.toBeInTheDocument()

    // Starring from the recent list adds the game to Favorites at once.
    fireEvent.click(within(recent).getByRole('button', { name: 'Favorite: game against Other' }))
    expect(within(recent).getByRole('button', { name: 'Favorite: game against Other' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(favorites).getByRole('button', { name: 'Win against Other (1480)' })).toBeInTheDocument()
    await waitFor(() => expect(requests).toContain('PUT /api/games/lichess/game0002/favorite'))

    // A chosen game opens just before the owner's first mistake, 3. Bc4 (ply 5).
    fireEvent.click(within(recent).getByRole('button', { name: 'Win against Rival (1480)' }))
    expect(await screen.findByText(/After 2… Nc6\. Just before your first mistake, 3\. Bc4 \(mistake\)\./)).toBeInTheDocument()
    expect(reviewed).toHaveBeenCalledWith({ ...card('game0001', 'Rival') }, null, expect.anything())
    // Back with the arrows and the keys, to any move.
    fireEvent.click(screen.getByRole('button', { name: 'Previous move' }))
    expect(screen.getByText('After 2. Nf3.')).toBeInTheDocument()
    fireEvent.keyDown(screen.getByLabelText(/^Board navigation/), { key: 'ArrowLeft' })
    expect(screen.getByText('After 1… e5.')).toBeInTheDocument()
    fireEvent.keyDown(screen.getByLabelText(/^Board navigation/), { key: 'Home' })
    expect(screen.getByText('The starting position.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Next move' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next move' }))
    fireEvent.click(screen.getByRole('button', { name: 'Start from this position' }))
    await waitFor(() => expect(requests).toContain(
      `POST ${GAMES} {"rating":1500,"game":{"source":"lichess","id":"game0001"},"ply":2,"opponent":{"kind":"common_replies","from":1,"to":1}}`))
    expect(await screen.findByText('Black played in your game')).toBeInTheDocument()
    expect(screen.getAllByText('from your game')).toHaveLength(2)
  })

  it('opens a game chosen under the board without choosing "One of your games" first', async () => {
    vi.mocked(requestReview).mockResolvedValue(review())
    stub(() => undefined, [], { recent: [start(card('game0001', 'Rival'), false)], favorites: [] })
    renderGame()

    fireEvent.click(await screen.findByRole('button', { name: 'Win against Rival (1480)' }))
    expect(screen.getByLabelText('One of your games')).toBeChecked()
    expect(await screen.findByText(/Just before your first mistake, 3\. Bc4 \(mistake\)\./)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Win against Rival (1480)' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('counts a missed mate as the first mistake, and undoes a star that cannot be saved', async () => {
    const missed = review()
    missed.selected!.moves = [
      { ply: 1, label: 'none', mateEvent: 'none' }, { ply: 3, label: 'none', mateEvent: 'missed_mate' },
    ] as NonNullable<typeof missed.selected>['moves']
    vi.mocked(requestReview).mockResolvedValue(missed)
    stub((method) => method === 'PUT' ? json({ error: 'too_many_favorite_games' }, 409) : undefined,
      [], { recent: [start(card('game0001', 'Rival'), false)], favorites: [] })
    renderGame()

    await waitFor(() => expect(screen.getByLabelText('One of your games')).toBeEnabled())
    fireEvent.click(screen.getByLabelText('One of your games'))
    const recent = await screen.findByRole('region', { name: 'Your last 10 analyzed games' })
    const star = within(recent).getByRole('button', { name: 'Favorite: game against Rival' })
    fireEvent.click(star)
    expect(await screen.findByRole('alert')).toHaveTextContent('You already keep the most favorite games allowed (200)')
    expect(star).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText('No favorites yet. Star a game here or under Games to keep it here.')).toBeInTheDocument()

    fireEvent.click(within(recent).getByRole('button', { name: 'Win against Rival (1480)' }))
    expect(await screen.findByText(/After 1… e5\. Just before your first mistake, 2\. Nf3 \(missed mate\)\./)).toBeInTheDocument()
  })

  it('starts from the standard position instead, and says when there are no games yet', async () => {
    vi.mocked(requestReview).mockResolvedValue(review())
    stub((method, url) => method === 'POST' && url === GAMES ? json({ error: 'game_not_found' }, 404) : undefined,
      [], { recent: [start(card('game0001', 'Rival'), false)], favorites: [] })
    const first = renderGame()
    await waitFor(() => expect(screen.getByLabelText('One of your games')).toBeEnabled())
    fireEvent.click(screen.getByLabelText('One of your games'))
    expect(await screen.findByText('No favorites yet. Star a game here or under Games to keep it here.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Win against Rival (1480)' }))
    const startHere = await screen.findByRole('button', { name: 'Start from this position' })
    await waitFor(() => expect(startHere).toBeEnabled())
    fireEvent.click(startHere)
    expect(await screen.findByRole('alert')).toHaveTextContent('A game cannot start there')
    fireEvent.click(screen.getByLabelText('The standard starting position'))
    expect(screen.getByLabelText('White')).toBeChecked()
    // The lists stay under the board, with no game chosen.
    expect(screen.getByRole('region', { name: 'Favorites' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Win against Rival (1480)' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText('Play your first move on the board to start the game.')).toBeInTheDocument()
    first.unmount()

    vi.unstubAllGlobals()
    stub(() => undefined)
    renderGame()
    expect(await screen.findByText(/No games to start from yet/)).toBeInTheDocument()
    expect(screen.getByLabelText('One of your games')).toBeDisabled()
    expect(screen.getByLabelText('The standard starting position')).toBeChecked()
  })

  it('opens on a board ready to play: the first move starts the game and is judged', async () => {
    const requests = stub((method, url) => {
      if (method === 'POST' && url === GAMES) return json(game(), 201)
      if (url === `${GAMES}/1/moves/0`) {
        return json(game({ phase: 'engine_to_move', fen: AFTER_E4, ply: 1, previousFen: START, lastMove: 'e2e4',
          lastMoveSan: 'e4', moves: [move(0, 'e2e4', 'e4', true, [attempt('kept')])], finding: finding() }))
      }
      if (url === `${GAMES}/1/replies/1`) return json({ error: 'engine_busy' }, 503)
      return undefined
    })
    renderGame()

    expect(await screen.findByText('Play your first move on the board to start the game.')).toBeInTheDocument()
    // The choices sit beside the board; the board waits until the rating range has loaded.
    expect(screen.getByRole('heading', { name: 'New game' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Start game' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'e2, white pawn' }))
    fireEvent.click(screen.getByRole('button', { name: 'e4, empty' }))

    await waitFor(() => expect(requests).toContain(`POST ${GAMES}/1/replies/1`))
    expect(requests.filter((request) => request.startsWith('POST'))).toEqual([
      `POST ${GAMES} {"side":"white","rating":1500,"opponent":{"kind":"common_replies","from":1,"to":1}}`,
      `POST ${GAMES}/1/moves/0 {"helpLevel":"cues","answers":{"read":{"text":"","notSure":true},"choose":{"text":"","notSure":true},"test":{"text":"","notSure":true},"verify":{"text":"","notSure":true}},"move":"e2e4"}`,
      `POST ${GAMES}/1/replies/1`,
    ])
    expect(await screen.findByRole('heading', { name: 'Your last move: 1. e4' })).toBeInTheDocument()
    expect(screen.getByText('e4 is an inaccuracy: your expected score fell by 8.0 percentage points.')).toBeInTheDocument()
  })

  it('waits for Start when the opponent moves first', async () => {
    stub(() => undefined)
    renderGame()

    await waitFor(() => expect(screen.getByRole('button', { name: 'Start game' })).toBeEnabled())
    fireEvent.click(screen.getByLabelText('Black'))
    expect(screen.getByText('Your opponent moves first here. Press Start to begin.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'e7, black pawn' })).toBeDisabled()
  })

  it('starts a game with the chosen side and a checked rating, and lists saved games', async () => {
    const requests = stub((method, url) => method === 'POST' && url === GAMES ? json(game(), 201) : undefined, [saved()])
    renderGame()

    // The page title names the mode; the page itself has no introduction.
    expect(await screen.findByRole('link', { name: 'Back to Training dashboard' })).toHaveAttribute('href', '#/training/thinking')
    expect(screen.queryByText('Thinking Practice')).not.toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Italian try' })).toHaveAttribute('href', '#/training/thinking/game/4')
    expect(screen.getByText('White against Stockfish 1700; 12 moves, in progress; 1 inaccuracies, 0 mistakes, 0 blunders; 1 retry'))
      .toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Stockfish'))
    const rating = screen.getByLabelText('Stockfish rating')
    expect(rating).toHaveValue(1500)
    fireEvent.change(rating, { target: { value: '1000' } })
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a rating from 1320 to 3190.')
    expect(screen.getByRole('button', { name: 'Start game' })).toBeDisabled()
    fireEvent.change(rating, { target: { value: '1650' } })
    fireEvent.click(screen.getByLabelText('Black'))
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }))

    await waitFor(() => expect(requests).toContain(`POST ${GAMES} {"side":"black","rating":1650,"opponent":{"kind":"stockfish"}}`))
  })

  it('offers the most played reply, 1500, and White again for every new game', async () => {
    stub(() => undefined)
    renderGame()

    await waitFor(() => expect(screen.getByLabelText('Stockfish rating where no games are left')).toHaveValue(1500))
    expect(screen.getByLabelText('The most played replies at 1400–1999 (Lichess Rapid)')).toBeChecked()
    expect(screen.getByLabelText('Always the same rank')).toBeChecked()
    expect(screen.getByLabelText('Rank')).toHaveValue('1')
    expect(screen.getByLabelText('White')).toBeChecked()
    expect(window.localStorage.length).toBe(0)
  })

  it('plays against a random reply within a range of ranks, and names how each reply was chosen', async () => {
    let state = game()
    const requests = stub((method, url) => {
      if (method === 'POST' && url === GAMES) {
        state = game({ ownerSide: 'black', phase: 'engine_to_move', opponent: { kind: 'common_replies', from: 2, to: 4 } })
        return json(state, 201)
      }
      if (url === `${GAMES}/1/replies/0`) {
        if (requests.filter((request) => request === `POST ${GAMES}/1/replies/0`).length === 1) {
          return json({ error: 'lichess_rate_limited' }, 503)
        }
        state = game({ ownerSide: 'black', opponent: { kind: 'common_replies', from: 2, to: 4 }, fen: AFTER_E4, ply: 1,
          previousFen: START, lastMove: 'e2e4', lastMoveSan: 'e4',
          moves: [move(0, 'e2e4', 'e4', false, [], { rank: 2, listed: 5, games: 1200 })] })
        return json(state)
      }
      return undefined
    })
    renderGame()

    await waitFor(() => expect(screen.getByLabelText('Stockfish rating where no games are left')).toHaveValue(1500))
    fireEvent.click(screen.getByLabelText('At random between'))
    expect(screen.getByLabelText('Rank')).toBeDisabled()
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '4' } })
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '3' } })
    expect(screen.getByRole('alert')).toHaveTextContent('The first rank cannot come after the last.')
    expect(screen.getByRole('button', { name: 'Start game' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '4' } })
    fireEvent.click(screen.getByLabelText('Black'))
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }))
    await waitFor(() => expect(requests).toContain(
      `POST ${GAMES} {"side":"black","rating":1500,"opponent":{"kind":"common_replies","from":2,"to":4}}`))

    expect(await screen.findByRole('heading', { name: 'You play Black against replies ranked 2nd to 4th most played' }))
      .toBeInTheDocument()
    // A pause asked by Lichess is explained, and the reply is asked again on request.
    expect(await screen.findByRole('alert')).toHaveTextContent('Lichess asked for a short pause')
    fireEvent.click(screen.getByRole('button', { name: 'Ask again' }))
    expect(await screen.findByRole('heading', { name: 'Your move' })).toBeInTheDocument()
    expect(screen.getByText('replies ranked 2nd to 4th most played', { selector: 'dd' })).toBeInTheDocument()
    expect(screen.getByText('Stockfish 1500', { selector: 'dd' })).toBeInTheDocument()
    expect(screen.getByText('2nd most played of 5, 1,200 games')).toBeInTheDocument()
    // What players at 1400-1999 played before the reply, with the reply marked; never for the owner's own turn.
    const common = screen.getByRole('region', { name: 'What players at 1400–1999 played' })
    const table = await within(common).findByRole('table', { name: /Before your opponent’s 1\. e4/ })
    expect(within(table).getAllByRole('row').map((row) => row.textContent)).toEqual([
      'RankMoveGamesShare', '1d42,00056%', '2e4 played1,20033%', '3c440011%',
    ])
    expect(requests).toContain(`GET /api/explorer/lichess?fen=${encodeURIComponent(START).replace(/%20/g, '+')}&speeds=rapid&ratings=1400%2C1600%2C1800`)
    expect(requests.filter((request) => request.startsWith('GET /api/explorer/lichess'))).toHaveLength(1)
  })

  it('plays a move with the checklist, judges it at once, and goes on to Stockfish without stopping', async () => {
    let state = game()
    const requests = stub((method, url) => {
      if (method === 'POST' && url === GAMES) return json(state, 201)
      if (url === `${GAMES}/1/moves/0`) {
        state = game({ phase: 'engine_to_move', fen: AFTER_E4, ply: 1, previousFen: START, lastMove: 'e2e4',
          lastMoveSan: 'e4', moves: [move(0, 'e2e4', 'e4', true, [attempt('kept')])], finding: finding() })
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

    await clickStart(true)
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

    // Stockfish's reply is asked for at once; the review stays beside the board.
    await waitFor(() => expect(requests).toContain(`POST ${GAMES}/1/replies/1`))
    expect(await screen.findByRole('heading', { name: 'Your last move: 1. e4' })).toBeInTheDocument()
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
    // The Game Review's coach card says why, and stays after the opponent's reply.
    const coach = screen.getByRole('region', { name: 'Coach' })
    expect(within(coach).getByText(/1\. e4 lowered your expected score/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Keep my move' })).not.toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Your move' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Coach' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Your last move: 1. e4' })).toBeInTheDocument()
    // From the second move on, Read asks about the opponent's move, and the checklist starts empty.
    expect(screen.getByText('What changed?')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /^Read:/ })).not.toBeChecked()
    expect(requests.filter((request) => request === `POST ${GAMES}/1/replies/1`)).toHaveLength(1)
    expect(screen.getByText('1... e5')).toBeInTheDocument()
    expect(screen.getByText('1. e4', { selector: 'li > span' })).toBeInTheDocument()
  })

  it('says when Stockfish found no error', async () => {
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

    await clickStart(true)
    await screen.findByRole('heading', { name: 'Your move' })
    fireEvent.click(screen.getByRole('button', { name: 'e2, white pawn' }))
    fireEvent.click(screen.getByRole('button', { name: 'e4, empty' }))

    await waitFor(() => expect(requests).toContain(`POST ${GAMES}/1/replies/1`))
    expect(await screen.findByText('1... e5', { selector: 'dd' })).toBeInTheDocument()
    expect(screen.getByText('Stockfish found no error in e4.')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Coach' })).not.toBeInTheDocument()
  })

  it('keeps the checklist and takes the move back when it cannot be checked', async () => {
    stub((method, url) => {
      if (method === 'POST' && url === GAMES) return json(game(), 201)
      if (url === `${GAMES}/1/moves/0`) return json({ error: 'engine_busy' }, 503)
      return undefined
    })
    renderGame()

    await clickStart(true)
    await screen.findByRole('heading', { name: 'Your move' })
    fireEvent.click(screen.getByRole('checkbox', { name: /^Test:/ }))
    fireEvent.click(screen.getByRole('button', { name: 'e2, white pawn' }))
    fireEvent.click(screen.getByRole('button', { name: 'e4, empty' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Stockfish is busy with another task')
    expect(screen.getByRole('checkbox', { name: /^Test:/ })).toBeChecked()
    expect(screen.getByRole('button', { name: 'e2, white pawn' })).toBeInTheDocument()
  })

  it('takes back a move, from its review or the record, and hides that review until the next move', async () => {
    const retried = { ...attempt('retried'), review: null }
    const played = game({ fen: AFTER_E5, ply: 2, previousFen: AFTER_E4, lastMove: 'e7e5', lastMoveSan: 'e5',
      moves: [move(0, 'e2e4', 'e4', true, [attempt('kept')]), move(1, 'e7e5', 'e5', false, [])] })
    const requests = stub((method, url) => {
      if (method === 'POST' && url === GAMES) return json(played, 201)
      if (url === `${GAMES}/1/moves/0/take-back`) return json(game({ retriedHere: [retried] }))
      return undefined
    })
    renderGame()

    await clickStart(true)
    expect(await screen.findByRole('heading', { name: 'Your last move: 1. e4' })).toBeInTheDocument()
    // The record offers the same take-back for every move of the owner's.
    expect(screen.getByRole('button', { name: 'Take back 1. e4 and play again from before it' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Take back 1… e5/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Take back e4' }))

    await waitFor(() => expect(requests).toContain(`POST ${GAMES}/1/moves/0/take-back`))
    expect(await screen.findByText(/You took back a move here\. Before, you played/)).toBeInTheDocument()
    expect(screen.getByText(/review of it appears again after your next move here/)).toBeInTheDocument()
    expect(screen.queryByText(/inaccuracy/)).not.toBeInTheDocument()
    expect(screen.queryByText('1. d4 d5')).not.toBeInTheDocument()
    expect(screen.getByText('Starting position')).toBeInTheDocument()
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

    await clickStart(true)
    expect(await screen.findByRole('alert')).toHaveTextContent('Stockfish is busy with another task')
    busy = false
    fireEvent.click(screen.getByRole('button', { name: 'Ask again' }))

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
    // Leaving with an unsaved, unfinished game asks for confirmation first, once the page is listening.
    await waitFor(() => {
      const leaving = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(leaving)
      expect(leaving.defaultPrevented).toBe(true)
    })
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
async function clickStart(stockfish = false) {
  const start = await screen.findByRole('button', { name: 'Start game' })
  await waitFor(() => expect(start).toBeEnabled())
  if (stockfish) fireEvent.click(screen.getByLabelText('Stockfish'))
  fireEvent.click(start)
}

function renderGame(gameId: number | null = null) {
  return render(<ThinkingPractice connectionState="connected" route={{ kind: 'game', gameId }} onSessionFailure={vi.fn()} />)
}

function stub(handler: Handler, savedGames: unknown[] = [], startGames: unknown = { recent: [], favorites: [] }) {
  const requests: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input.toString()
    const method = init?.method ?? 'GET'
    requests.push(`${method} ${url} ${init?.body ?? ''}`.trim())
    const handled = handler(method, url, init?.body === undefined ? undefined : JSON.parse(String(init.body)))
    if (handled !== undefined) return handled
    if (url === PRACTICE) return json(catalog())
    if (url === `${PRACTICE}/progress`) return json({ contentVersion: 1, positions: {} })
    if (method === 'GET' && url === '/api/training/guided-game/start-games') return json(startGames)
    if (method === 'GET' && url.startsWith('/api/explorer/lichess?')) return json(explorer())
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
    opponent: { kind: 'stockfish', from: null, to: null },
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
    finding: null,
    ...overrides,
  }
}

function move(ply: number, uci: string, san: string, byOwner: boolean, attempts: unknown[], reply: unknown = null) {
  return { ply, move: uci, san, byOwner, attempts, reply }
}

/** What Lichess Rapid players rated 1400-1999 played: listed out of order, with an unplayed move. */
function explorer() {
  const move = (uci: string, san: string, white: number) => ({ uci, san, averageRating: 1700, results: { white, draws: 0, black: 0 } })
  return {
    opening: null,
    results: { white: 3600, draws: 0, black: 0 },
    moves: [move('e2e4', 'e4', 1200), move('d2d4', 'd4', 2000), move('g1f3', 'Nf3', 0), move('c2c4', 'c4', 400)],
    topGames: [],
    fetchedAt: '2026-12-09T10:00:00Z',
    stale: false,
  }
}

function attempt(state: 'kept' | 'retried') {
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

/** The Game Review's finding for 1. e4, as the server sends it with the move it judges. */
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

/** One of the owner's games as a Games card: a win as White against `opponent`, analyzed. */
function card(id: string, opponent: string) {
  return {
    id, source: 'lichess', playedAt: '2026-12-01T18:00:00Z', result: 'win', ownerColor: 'white',
    ownerRating: 1500, ownerRatingChange: 6,
    opponent: { type: 'human', name: opponent, rating: 1480, title: null, aiLevel: null },
    speed: 'blitz', rated: true, variant: 'standard',
    timeControl: { initialSeconds: 300, incrementSeconds: 0, daysPerTurn: null, label: '5+0' },
    opening: { eco: 'C50', name: 'Italian Game' },
    moves: 34,
    analysis: {
      eligible: true, status: 'analyzed', opponentMoves: null,
      myMoves: { id: 3, completedAt: '2026-12-02T10:00:00Z', currentProfile: true, moves: 3, inaccuracies: 0, mistakes: 1, blunders: 0 },
    },
  }
}

function start(game: unknown, favorite: boolean) {
  return { game, favorite }
}

/** 1. e4 e5 2. Nf3 Nc6 3. Bc4, played as White, with the owner's first mistake at 3. Bc4. */
function review(): GameReview {
  const sans = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']
  const ucis = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4']
  const fens = [AFTER_E4, AFTER_E5, AFTER_NF3,
    'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
    'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3']
  return {
    initialFen: START,
    plies: sans.map((san, index) => ({
      ply: index + 1, color: index % 2 === 0 ? 'white' : 'black', san, uci: ucis[index], fen: fens[index],
    })),
    selected: {
      side: 'my_moves',
      moves: [
        { ply: 1, label: 'none', mateEvent: 'none' }, { ply: 3, label: 'none', mateEvent: 'none' },
        { ply: 5, label: 'mistake', mateEvent: 'none' },
      ],
    },
  } as unknown as GameReview
}

function saved() {
  return {
    id: 4, title: 'Italian try', ownerSide: 'white', rating: 1700, opponent: { kind: 'stockfish', from: null, to: null },
    plies: 12, phase: 'owner_to_move',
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
