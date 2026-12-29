import { act, fireEvent, screen, waitFor, within, renderWithRouter } from '../../test/render'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { requestReview, type GameReview } from '../games/reviewData'
import { PracticeGamesPanel } from './PracticeGames'
import { boardLineHref } from './explorerRoute'
import { ThinkingPractice, thinkingRoute, trainingRedirect } from './ThinkingPractice'
import { requestBody, requestUrl, settle } from '../../test/fetchStub'

vi.mock('../games/reviewData', async (original) => ({
  ...await original<typeof import('../games/reviewData')>(),
  requestReview: vi.fn(),
}))

const GAMES = '/api/training/guided-game/games'
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
const AFTER_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
const AFTER_NF3 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2'
const COMMON_1 = '{"kind":"common_replies","from":1,"to":1}'

type Handler = (method: string, url: string, body: unknown) => Response | undefined

/** After 1. e4 by the owner, with Stockfish's review. */
function afterOwnerE4(overrides: object = {}) {
  return game({ phase: 'engine_to_move', fen: AFTER_E4, ply: 1, previousFen: START, lastMove: 'e2e4', lastMoveSan: 'e4',
    moves: [move(0, 'e2e4', 'e4', true, [attempt('kept')])], ...overrides })
}

/** After 1. e4 e5, the owner to move. */
function afterE5(overrides: object = {}, reply: unknown = { rank: 2, listed: 3, games: 2000 }) {
  return game({ fen: AFTER_E5, ply: 2, previousFen: AFTER_E4, lastMove: 'e7e5', lastMoveSan: 'e5',
    opponent: { kind: 'common_replies', from: 1, to: 1 },
    moves: [move(0, 'e2e4', 'e4', true, [attempt('kept')]), move(1, 'e7e5', 'e5', false, [], reply)], ...overrides })
}

function play(from: string, piece: string, to: string) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${from}, ${piece}`) }))
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${to},`) }))
}

/** The board is ready once the rating range has loaded, which the settings box shows. */
async function ready() {
  fireEvent.click(await screen.findByRole('button', { name: 'Settings' }))
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Opponent’s strength where no games are left' })).toBeEnabled())
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
}

/** The page as it was left with these switches; without them it is a first visit. */
function turned(switches: { autoreplay?: 'on' | 'off'; 'stockfish-replies'?: 'on' | 'off'; 'stockfish-verdicts'?: 'on' | 'off' }) {
  for (const [name, value] of Object.entries(switches)) window.localStorage.setItem(`chess-tweek.explorer.${name}`, value)
}

/** Opens the box behind the settings button. */
async function openSettings() {
  fireEvent.click(await screen.findByRole('button', { name: 'Settings' }))
}

/** Opens the box behind the Save button, where a game is saved or stopped. */
async function openSave() {
  fireEvent.click(await screen.findByRole('button', { name: 'Save' }))
}

describe('GuidedGame', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.sessionStorage.clear()
    turned({ autoreplay: 'on', 'stockfish-verdicts': 'on' })
  })
  afterEach(async () => {
    vi.useRealTimers()
    // An unsaved game is discarded 100 ms after its page is left: here, not in the next test.
    cleanup()
    await new Promise((resolve) => setTimeout(resolve, 120))
    vi.unstubAllGlobals()
  })

  it('has its own routes', () => {
    expect(thinkingRoute('#/training/explorer')).toEqual({ kind: 'game', gameId: null })
    expect(thinkingRoute('#/training/explorer/game/12')).toEqual({ kind: 'game', gameId: 12 })
    expect(thinkingRoute('#/training/explorer/line/e2e4,c7c6'))
      .toEqual({ kind: 'game', gameId: null, line: { from: null, moves: ['e2e4', 'c7c6'] } })
    const from = boardLineHref({ from: AFTER_E4, moves: ['e7e5'] })
    expect(thinkingRoute(from)).toEqual({ kind: 'game', gameId: null, line: { from: AFTER_E4, moves: ['e7e5'] } })
    expect(boardLineHref({ from: START, moves: [] })).toBe('#/training/explorer')
    for (const wrong of ['game/0', 'game/x', 'line/', 'line/e2e9', 'line/e2e4,,c7c6', 'from/bad', 'from/%E0%A4%A', 'games']) {
      expect(thinkingRoute(`#/training/explorer/${wrong}`)).toBeNull()
    }
    expect(thinkingRoute('#/training/explorers')).toBeNull()
    // The addresses it had as Practice positions.
    expect(trainingRedirect('#/training/thinking/game')).toBe('#/training/explorer')
    expect(trainingRedirect('#/training/thinking/game/12')).toBe('#/training/explorer/game/12')
    // The openings Explorer and Study this variation open the same line here.
    for (const old of ['explore', 'study']) {
      expect(trainingRedirect(`#/openings/${old}`)).toBe('#/training/explorer')
      expect(trainingRedirect(`#/openings/${old}/line/e2e4,c7c6`)).toBe('#/training/explorer/line/e2e4,c7c6')
      expect(trainingRedirect(`#/openings/${old}/from/${encodeURIComponent(AFTER_E4)}/line/e7e5`)).toBe(from)
      expect(trainingRedirect(`#/openings/${old}/line/e2e9`)).toBeNull()
      expect(trainingRedirect(`#/openings/${old}s`)).toBeNull()
    }
    expect(trainingRedirect('#/openings/study/line/e2e4,c7c6/puzzles/opening')).toBe('#/training/explorer/line/e2e4,c7c6')
    expect(trainingRedirect('#/openings/study/puzzles/middlegame')).toBe('#/training/explorer')
  })

  it('opens on a board ready to play, with the choices beside it and the owner’s games under it', async () => {
    stub(() => undefined, [saved()], { recent: [start(card('game0001', 'Rival'), true), start(card('game0002', 'Other'), false)],
      favorites: [start(card('game0001', 'Rival'), true)] })
    renderGame()

    await ready()
    expect(screen.getByText('Play your first move on the board to start.')).toBeInTheDocument()
    // No evaluation bar before a move has been judged.
    expect(screen.queryByTestId('evaluation-bar')).not.toBeInTheDocument()
    // No turn panel and no checklist beside the board (owner request, 2026-12-09).
    expect(screen.queryByRole('heading', { name: 'Your move' })).not.toBeInTheDocument()
    expect(screen.queryByText('Before you move')).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Starting position' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Flip board' })).toBeInTheDocument()
    // The page title names the mode; a hidden second-level heading keeps the headings in order.
    expect(screen.getByRole('heading', { level: 2, name: 'The board' })).toHaveClass(/visuallyHidden/)
    // The two buttons take the place of Draw arrow beside the board's step buttons.
    expect(screen.queryByRole('button', { name: 'Draw arrow' })).not.toBeInTheDocument()
    // No start screen: no choice of where to start, of the opponent, or of a side.
    expect(screen.queryByText('Start from')).not.toBeInTheDocument()
    expect(screen.queryByText('Your opponent', { selector: 'legend' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Black')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Start game/ })).not.toBeInTheDocument()
    // The settings open from a button beside the board's own (owner request, 2026-12-27).
    expect(screen.queryByLabelText('Rank')).not.toBeInTheDocument()
    const settings = screen.getByRole('button', { name: 'Settings' })
    expect(settings).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(settings)
    expect(settings).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('dialog', { name: 'Settings' })).toHaveFocus()
    expect(screen.getByRole('switch', { name: 'Autoreplay' })).toBeChecked()
    expect(screen.getByLabelText('Rank')).toHaveValue('1')
    expect(screen.getByRole('combobox', { name: 'Opponent’s strength where no games are left' })).toHaveValue('1500')
    const ratings = within(screen.getByRole('combobox', { name: 'Opponent’s strength where no games are left' }))
      .getAllByRole('option').map((option) => option.textContent)
    // Steps of 50 from 400, then full strength (docs/specs/bot-games.md, decisions 7 and 8).
    expect(ratings).toHaveLength(57)
    expect(ratings.slice(0, 2)).toEqual(['400 (estimated)', '450 (estimated)'])
    expect(ratings.slice(18, 20)).toEqual(['1300 (estimated)', '1350'])
    expect(ratings.slice(-2)).toEqual(['3150', 'Full strength'])
    // Escape closes them and goes back to the button; a press elsewhere closes them too.
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.queryByLabelText('Rank')).not.toBeInTheDocument()
    expect(settings).toHaveFocus()
    fireEvent.click(settings)
    fireEvent.pointerDown(screen.getByLabelText('Rank'))
    expect(screen.getByLabelText('Rank')).toBeInTheDocument()
    fireEvent.pointerDown(document.body)
    expect(screen.queryByLabelText('Rank')).not.toBeInTheDocument()
    // What players chose in the position on the board is always listed.
    expect(await screen.findByRole('table', { name: /^Most played in Lichess/ })).toBeInTheDocument()
    const recent = screen.getByRole('region', { name: 'Your last 10 analyzed games' })
    expect(within(recent).getAllByRole('listitem')).toHaveLength(2)
    expect(within(recent).getAllByText('White · 1 Dec 2026 · C50 · Italian Game · Blitz')).toHaveLength(2)
    // Saved games have their own page under Games (docs/specs/bot-games.md, decision 14).
    expect(screen.queryByRole('link', { name: 'Italian try' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open your saved games in Games, under Practice Games (1)' }))
      .toHaveAttribute('href', '#/games/practice')
    // Opening the page stores nothing beyond the two switches set before.
    expect(window.localStorage.length).toBe(2)
  })

  it('starts the game with the first move, judges it at once, and the opponent replies (Auto)', async () => {
    const requests = stub((method, url) => {
      if (method === 'POST' && url === GAMES) return json(game({ opponent: { kind: 'common_replies', from: 1, to: 1 } }), 201)
      if (url === `${GAMES}/1/moves/0`) return json(afterOwnerE4())
      if (url === `${GAMES}/1/replies/1`) return json(afterE5())
      return undefined
    })
    renderGame()
    await ready()

    play('e2', 'white pawn', 'e4')

    await waitFor(() => expect(requests).toContain(`POST ${GAMES}/1/replies/1 {"opponent":${COMMON_1},"rating":1500}`))
    expect(requests.filter((request) => request.startsWith('POST'))).toEqual([
      `POST ${GAMES} {"side":"white","rating":1500,"opponent":${COMMON_1}}`,
      `POST ${GAMES}/1/moves/0 {"helpLevel":"cues","answers":{"read":{"text":"","notSure":true},"choose":{"text":"","notSure":true},"test":{"text":"","notSure":true},"verify":{"text":"","notSure":true}},"move":"e2e4"}`,
      `POST ${GAMES}/1/replies/1 {"opponent":${COMMON_1},"rating":1500}`,
    ])
    // Only the verdict is named, with no "Your last move" title (owner request, 2026-12-09).
    expect(await screen.findByRole('heading', { name: '1. e4 is an inaccuracy' })).toBeInTheDocument()
    expect(screen.queryByText(/Your last move/)).not.toBeInTheDocument()
    expect(screen.getByText('Your expected score fell by 8.0 percentage points.')).toBeInTheDocument()
    expect(screen.getByText('1. d4')).toBeInTheDocument()
    expect(screen.getByText('1. d4 d5')).toBeInTheDocument()
    // The evaluation bar beside the board reads Stockfish's evaluation after the owner's move.
    expect(screen.getByTestId('evaluation-bar')).toHaveAccessibleName('Evaluation bar: −0.4 for White, White\'s expected score 42 percent.')
    // No coach card: no "Why?", threat, or training advice (owner request, 2026-12-09).
    expect(screen.queryByRole('region', { name: 'Coach' })).not.toBeInTheDocument()
    expect(screen.queryByText('Why?')).not.toBeInTheDocument()
    // The reply itself is listed beside the move, with no line about how it was chosen.
    expect(await screen.findByRole('button', { name: 'Show 1… e5' })).toBeInTheDocument()
    expect(screen.queryByText(/most played of/)).not.toBeInTheDocument()
    // One step back, the list is the one the reply came from, with the reply marked.
    fireEvent.click(screen.getByRole('button', { name: 'Previous move' }))
    await screen.findByText('played')
    expect(within(screen.getByRole('table')).getAllByRole('row').map((row) => row.textContent)).toEqual([
      'RankMoveGamesShare', '1e5 played2,00063%', '2c590028%', '3e63009%',
    ])
    // Lichess is asked about the exact positions the server sent, castling rights included: a
    // position rebuilt without them is a different one to Lichess, with no games.
    const lookup = (fen: string) => `GET /api/explorer/lichess?${new URLSearchParams({ fen, speeds: 'rapid', ratings: '1400,1600,1800' })}`
    await waitFor(() => expect(requests).toContain(lookup(AFTER_E4)))
    expect(requests.filter((request) => request.startsWith('GET /api/explorer/lichess') && request.includes('+-+-+'))).toEqual([])
    // No list of best moves and no take-back: the arrows go back (owner request, 2026-12-27).
    expect(screen.queryByRole('button', { name: /Stockfish’s best|Take back/ })).not.toBeInTheDocument()
  })

  it('with autoreplay off, the owner chooses the opponent’s reply from the Lichess list', async () => {
    const requests = stub((method, url) => {
      if (method === 'POST' && url === GAMES) return json(game({ opponent: { kind: 'common_replies', from: 1, to: 1 } }), 201)
      if (url === `${GAMES}/1/moves/0`) return json(afterOwnerE4())
      if (url === `${GAMES}/1/replies/1`) {
        return json(afterE5({}, null))
      }
      return undefined
    })
    renderGame()
    await ready()
    await openSettings()
    fireEvent.click(screen.getByRole('switch', { name: 'Autoreplay' }))
    expect(screen.getByRole('switch', { name: 'Autoreplay' })).not.toBeChecked()
    fireEvent.click(screen.getByRole('switch', { name: 'Stockfish verdicts' }))
    play('e2', 'white pawn', 'e4')

    // The opponent waits: the most played replies are listed to choose from.
    await screen.findByRole('button', { name: 'Play e5' })
    const list = screen.getByRole('table', { name: /^Most played in Lichess/ })
    expect(requests.some((request) => request.startsWith(`POST ${GAMES}/1/replies/1`))).toBe(false)
    expect(within(list).getAllByRole('button').map((button) => button.textContent)).toEqual(['e5', 'c5', 'e6'])
    fireEvent.click(within(list).getByRole('button', { name: 'Play c5' }))
    await waitFor(() => expect(requests).toContain(`POST ${GAMES}/1/replies/1 {"move":"c7c5"}`))
  })

  it('flipping the board before a game hands White to the opponent, who moves first in Auto', async () => {
    const requests = stub((method, url) => {
      if (method === 'POST' && url === GAMES) {
        return json(game({ ownerSide: 'black', phase: 'engine_to_move', opponent: { kind: 'common_replies', from: 1, to: 1 } }), 201)
      }
      if (url === `${GAMES}/1/replies/0`) {
        return json(game({ ownerSide: 'black', fen: AFTER_E4, ply: 1, previousFen: START, lastMove: 'e2e4', lastMoveSan: 'e4',
          opponent: { kind: 'common_replies', from: 1, to: 1 }, moves: [move(0, 'e2e4', 'e4', false, [], { rank: 1, listed: 3, games: 2000 })] }))
      }
      return undefined
    })
    renderGame()
    await ready()
    fireEvent.click(screen.getByRole('button', { name: 'Flip board' }))

    await waitFor(() => expect(requests).toContain(`POST ${GAMES}/1/replies/0 {"opponent":${COMMON_1},"rating":1500}`))
    expect(requests).toContain(`POST ${GAMES} {"side":"black","rating":1500,"opponent":${COMMON_1}}`)
    expect(await screen.findByText('Your move: play it on the board.')).toBeInTheDocument()
    expect(screen.getByLabelText(/^Explorer: you play black/)).toBeInTheDocument()
  })

  it('plays on with Stockfish’s own reply when the server had no Lichess connection', async () => {
    const requests = stub((method, url) => {
      if (method === 'POST' && url === GAMES) return json(game({ opponent: { kind: 'common_replies', from: 1, to: 1 } }), 201)
      if (url === `${GAMES}/1/moves/0`) return json(afterOwnerE4())
      // A move without a rank is Stockfish's.
      if (url === `${GAMES}/1/replies/1`) return json(afterE5({}, null))
      return undefined
    })
    renderGame()
    await ready()

    play('e2', 'white pawn', 'e4')

    await waitFor(() => expect(requests).toContain(`POST ${GAMES}/1/replies/1 {"opponent":${COMMON_1},"rating":1500}`))
    expect(await screen.findByRole('button', { name: 'Show 1… e5' })).toBeInTheDocument()
    expect(screen.queryByText('Stockfish', { selector: 'p span' })).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('flipping the board during a game switches sides', async () => {
    const requests = stub((method, url) => {
      if (url === `${GAMES}/4`) return json(afterE5({ id: 4, saved: true }))
      if (url === `${GAMES}/4/side/2`) return json(afterE5({ id: 4, saved: true, ownerSide: 'black', phase: 'engine_to_move' }))
      if (url === `${GAMES}/4/replies/2`) return json({ error: 'engine_busy' }, 503)
      return undefined
    })
    renderGame(4)
    await ready()
    fireEvent.click(screen.getByRole('button', { name: 'Flip board' }))

    await waitFor(() => expect(requests).toContain(`POST ${GAMES}/4/side/2`))
    // In Auto, the opponent, now White, replies at once; a busy Stockfish can be asked again.
    expect(await screen.findByRole('alert')).toHaveTextContent('Stockfish is busy with another task')
    expect(screen.getByRole('button', { name: 'Ask again' })).toBeInTheDocument()
    expect(screen.getByLabelText(/^Explorer: you play black/)).toBeInTheDocument()
  })

  it('opens one of the owner’s games under the board just before the first mistake, and plays on from there', async () => {
    const reviewed = vi.mocked(requestReview).mockResolvedValue(review())
    const requests = stub((method, url) => {
      if (method === 'POST' && url === GAMES) {
        return json(game({ openingPlies: 4, ply: 4, fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
          opponent: { kind: 'common_replies', from: 1, to: 1 },
          moves: [move(0, 'e2e4', 'e4', false, []), move(1, 'e7e5', 'e5', false, []), move(2, 'g1f3', 'Nf3', false, []), move(3, 'b8c6', 'Nc6', false, [])] }), 201)
      }
      if (url === `${GAMES}/1/moves/4`) return json({ error: 'engine_busy' }, 503)
      if (method === 'PUT') return new Response(null, { status: 204 })
      return undefined
    }, [], { recent: [start(card('game0001', 'Rival'), false)], favorites: [] })
    renderGame()
    await ready()

    const recent = screen.getByRole('region', { name: 'Your last 10 analyzed games' })
    fireEvent.click(within(recent).getByRole('button', { name: 'Favorite: game against Rival' }))
    await waitFor(() => expect(requests).toContain('PUT /api/games/lichess/game0001/favorite'))
    fireEvent.click(within(recent).getByRole('button', { name: 'Win against Rival (1480)' }))
    expect(await screen.findByText(/After 2… Nc6\. Just before your first mistake, 3\. Bc4 \(mistake\)\./)).toBeInTheDocument()
    expect(reviewed).toHaveBeenCalledWith({ ...card('game0001', 'Rival') }, null, expect.anything())
    fireEvent.click(screen.getByRole('button', { name: 'Previous move' }))
    expect(screen.getByText(/After 2\. Nf3\./)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Next move' }))

    play('f1', 'white bishop', 'b5')
    await waitFor(() => expect(requests).toContain(
      `POST ${GAMES} {"rating":1500,"game":{"source":"lichess","id":"game0001"},"ply":4,"opponent":${COMMON_1}}`))
    // The move could not be judged: it is taken back off the board, and the game waits for it.
    expect(await screen.findByRole('alert')).toHaveTextContent('Stockfish is busy with another task')
    expect(screen.getByRole('button', { name: /^f1, white bishop/ })).toBeInTheDocument()
    // The moves of the owner's own game are listed too; play goes on only from where the game began.
    expect(screen.getAllByRole('button', { name: /^Show [12]/ })).toHaveLength(4)
    fireEvent.click(screen.getByRole('button', { name: 'Previous move' }))
    expect(screen.getByText('Go to a later move to play on.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'b8, black knight' })).toBeDisabled()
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

    const recent = await screen.findByRole('region', { name: 'Your last 10 analyzed games' })
    const star = within(recent).getByRole('button', { name: 'Favorite: game against Rival' })
    fireEvent.click(star)
    expect(await screen.findByRole('alert')).toHaveTextContent('You already keep the most favorite games allowed (200)')
    expect(star).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(within(recent).getByRole('button', { name: 'Win against Rival (1480)' }))
    expect(await screen.findByText(/After 1… e5\. Just before your first mistake, 2\. Nf3 \(missed mate\)\./)).toBeInTheDocument()
    // Starting position goes back to a new game from the start.
    fireEvent.click(screen.getByRole('button', { name: 'Starting position' }))
    expect(screen.getByText('Play your first move on the board to start.')).toBeInTheDocument()
    expect(within(recent).getByRole('button', { name: 'Win against Rival (1480)' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('plays a random reply within a range of ranks and asks again after a Lichess pause', async () => {
    let paused = true
    const requests = stub((method, url) => {
      if (method === 'POST' && url === GAMES) return json(game({ opponent: { kind: 'common_replies', from: 2, to: 4 } }), 201)
      if (url === `${GAMES}/1/moves/0`) return json(afterOwnerE4())
      if (url === `${GAMES}/1/replies/1`) {
        if (paused) return json({ error: 'lichess_rate_limited' }, 503)
        return json(afterE5({ opponent: { kind: 'common_replies', from: 2, to: 4 } }, { rank: 2, listed: 5, games: 1200 }))
      }
      return undefined
    })
    renderGame()
    await ready()
    await openSettings()
    fireEvent.click(screen.getByLabelText('Random'))
    expect(screen.getByLabelText('Rank')).toBeDisabled()
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '4' } })
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '3' } })
    expect(screen.getByRole('alert')).toHaveTextContent('The first rank cannot come after the last.')
    expect(screen.getByRole('button', { name: /^e2, white pawn/ })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '4' } })
    play('e2', 'white pawn', 'e4')

    const range = '{"kind":"common_replies","from":2,"to":4}'
    await waitFor(() => expect(requests).toContain(`POST ${GAMES}/1/replies/1 {"opponent":${range},"rating":1500}`))
    expect(await screen.findByText(/Lichess asked for a short pause/)).toBeInTheDocument()
    paused = false
    fireEvent.click(screen.getByRole('button', { name: 'Ask again' }))
    expect(await screen.findByRole('button', { name: 'Show 1… e5' })).toBeInTheDocument()
  })

  it('replaces the later moves of a saved game only once the owner says so', async () => {
    const retried = { ...attempt('retried'), review: null }
    const requests = stub((method, url) => {
      if (url === `${GAMES}/4`) return json(afterE5({ id: 4, saved: true }))
      if (url === `${GAMES}/4/moves/0/take-back`) return json(game({ id: 4, saved: true, retriedHere: [retried], opponent: { kind: 'common_replies', from: 1, to: 1 } }))
      if (url === `${GAMES}/4/moves/0`) return json({ error: 'engine_busy' }, 503)
      return undefined
    })
    renderGame(4)
    await ready()
    expect(await screen.findByRole('heading', { name: '1. e4 is an inaccuracy' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'First position' }))
    expect(screen.getByRole('button', { name: 'd2, white pawn' })).toBeDisabled()
    expect(requests.filter((request) => request.startsWith('POST'))).toEqual([])

    fireEvent.click(screen.getByRole('button', { name: 'Play on from here' }))
    play('d2', 'white pawn', 'd4')
    await waitFor(() => expect(requests).toContain(`POST ${GAMES}/4/moves/0/take-back`))
    // Stockfish could not check the new move: the game waits for it, without the old move's verdict.
    expect(await screen.findByRole('alert')).toHaveTextContent('Stockfish is busy with another task')
    expect(screen.getByText(/You took back a move here\. Before, you played/)).toBeInTheDocument()
    expect(screen.queryByText(/inaccuracy/)).not.toBeInTheDocument()
  })

  it('steps back and forward through a saved game without changing it, and keeps its moves', async () => {
    const requests = stub((method, url) => url === `${GAMES}/4` ? json(afterE5({ id: 4, saved: true })) : undefined)
    renderGame(4)
    await ready()
    const moves = await screen.findByRole('region', { name: 'Moves' })
    expect(within(moves).getByRole('button', { name: 'Show 1… e5' })).toHaveAttribute('aria-current', 'step')

    fireEvent.click(screen.getByRole('button', { name: 'Previous move' }))
    expect(within(moves).getByRole('button', { name: 'Show 1. e4' })).toHaveAttribute('aria-current', 'step')
    expect(within(moves).getByText('This game is saved. Playing on from here replaces its later moves.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'e7, black pawn' })).toBeDisabled()

    // Before the first move there is nothing to comment on, and no evaluation.
    fireEvent.click(screen.getByRole('button', { name: 'First position' }))
    expect(within(moves).queryByRole('heading', { name: /^1\. e4 is/ })).not.toBeInTheDocument()
    expect(screen.queryByTestId('evaluation-bar')).not.toBeInTheDocument()

    fireEvent.click(within(moves).getByRole('button', { name: 'Show 1… e5' }))
    expect(screen.getByRole('button', { name: 'Last position' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'g1, white knight' })).toBeEnabled()
    expect(requests.filter((request) => !request.startsWith('GET'))).toEqual([])
  })

  it('goes on from an earlier position with another move, and only steps on for the move already played', async () => {
    const afterD4 = game({ phase: 'finished', result: 'stopped', ending: 'stopped', fen: 'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1',
      ply: 1, previousFen: START, lastMove: 'd2d4', lastMoveSan: 'd4', moves: [move(0, 'd2d4', 'd4', true, [attempt('kept')])] })
    let first = true
    const requests = stub((method, url) => {
      if (method === 'POST' && url === GAMES) return json(game(), 201)
      if (url === `${GAMES}/1/moves/0`) {
        const answer = first ? afterE5() : afterD4
        first = false
        return json(answer)
      }
      if (url === `${GAMES}/1/moves/0/take-back`) return json(game({ retriedHere: [{ ...attempt('retried'), review: null }] }))
      return undefined
    })
    renderGame()
    await ready()
    play('e2', 'white pawn', 'e4')
    await screen.findByRole('button', { name: 'Show 1… e5' })
    // The notes and studies of a position are looked up as the board shows it.
    const played = () => requests.filter((request) => !/^GET \/api\/(explorer\/notes|study\/sources\/at)\?/.test(request))
    const before = played()
    const sent = requests.length

    // The same move again changes nothing: the board steps on to the reply that followed it.
    fireEvent.click(screen.getByRole('button', { name: 'First position' }))
    expect(screen.getByRole('button', { name: 'Show 1. e4' })).toHaveAttribute('data-later', 'true')
    play('e2', 'white pawn', 'e4')
    expect(screen.getByRole('button', { name: 'Show 1… e5' })).toHaveAttribute('aria-current', 'step')
    expect(played()).toEqual(before)

    fireEvent.click(screen.getByRole('button', { name: 'First position' }))
    play('d2', 'white pawn', 'd4')
    expect(await screen.findByRole('button', { name: 'Show 1. d4' })).toHaveAttribute('aria-current', 'step')
    expect(screen.queryByRole('button', { name: 'Show 1. e4' })).not.toBeInTheDocument()
    expect(requests.slice(sent).filter((request) => request.startsWith('POST')).map((request) => request.split(' {')[0]))
      .toEqual([`POST ${GAMES}/1/moves/0/take-back`, `POST ${GAMES}/1/moves/0`])
  })

  it('on the first visit plays both sides at once, with nothing judged and nothing replying', async () => {
    window.localStorage.clear()
    const unjudged = [move(0, 'e2e4', 'e4', true, []), { ...move(1, 'e7e5', 'e5', false, []), manual: true }]
    const requests = stub((method, url) => {
      if (method === 'POST' && url === GAMES) return json(game(), 201)
      if (url === `${GAMES}/1/moves/0`) return json(afterOwnerE4({ moves: unjudged.slice(0, 1) }))
      if (url === `${GAMES}/1/replies/1`) return json(afterE5({ moves: unjudged }))
      return undefined
    })
    renderGame()
    await ready()
    await openSettings()
    expect(screen.getByRole('switch', { name: 'Autoreplay' })).not.toBeChecked()
    expect(screen.getByRole('switch', { name: 'Stockfish verdicts' })).not.toBeChecked()
    // It says who replies, so it waits for Autoreplay.
    expect(screen.getByRole('switch', { name: 'Stockfish replies' })).toBeChecked()
    expect(screen.getByRole('switch', { name: 'Stockfish replies' })).toBeDisabled()
    expect(screen.getByText('Autoreplay is off: you move both sides.')).toBeInTheDocument()

    play('e2', 'white pawn', 'e4')
    await screen.findByRole('button', { name: 'Show 1. e4' })
    play('e7', 'black pawn', 'e5')
    await screen.findByRole('button', { name: 'Show 1… e5' })
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)) })
    expect(requests.filter((request) => request.startsWith('POST')).slice(1)).toEqual([
      `POST ${GAMES}/1/moves/0 {"move":"e2e4","verdict":false}`,
      `POST ${GAMES}/1/replies/1 {"move":"e7e5"}`,
    ])
    expect(screen.queryByTestId('evaluation-bar')).not.toBeInTheDocument()
  })

  it('judges both sides’ moves with autoreplay off, without giving the next move away', async () => {
    turned({ autoreplay: 'off' })
    const first = move(0, 'e2e4', 'e4', true, [])
    const second = move(1, 'e7e5', 'e5', false, [])
    const requests = stub((method, url) => {
      if (method === 'POST' && url === GAMES) return json(game(), 201)
      if (url === `${GAMES}/1/moves/0`) return json(afterOwnerE4({ moves: [first] }))
      if (url === `${GAMES}/1/moves/0/verdict`) return json(afterOwnerE4())
      if (url === `${GAMES}/1/replies/1`) return json(afterE5({ moves: [move(0, 'e2e4', 'e4', true, [attempt('kept')]), second] }))
      if (url === `${GAMES}/1/moves/1/verdict`) {
        const reply = { ...attempt('kept'), move: 'e7e5', moveSan: 'e5' }
        reply.review = { ...reply.review, label: 'mistake', bestLine: ['c7c5', 'g1f3'], bestLineSan: ['c5', 'Nf3'], answerLineSan: ['Nf3'] }
        return json(afterE5({ moves: [move(0, 'e2e4', 'e4', true, [attempt('kept')]), move(1, 'e7e5', 'e5', false, [reply])] }))
      }
      return undefined
    })
    renderGame()
    await ready()
    play('e2', 'white pawn', 'e4')
    expect(await screen.findByRole('heading', { name: '1. e4 is an inaccuracy' })).toBeInTheDocument()
    expect(screen.getByText('White’s expected score fell by 8.0 percentage points.')).toBeInTheDocument()
    expect(screen.getByText('Better was')).toBeInTheDocument()
    // Stockfish's answer would be the owner's own next move here.
    expect(screen.queryByText(/Stockfish’s answer/)).not.toBeInTheDocument()

    play('e7', 'black pawn', 'e5')
    expect(await screen.findByRole('heading', { name: '1… e5 is a mistake' })).toBeInTheDocument()
    expect(screen.getByText('Black’s expected score fell by 8.0 percentage points.')).toBeInTheDocument()
    expect(requests.filter((request) => request.endsWith('/verdict'))).toEqual([
      `POST ${GAMES}/1/moves/0/verdict`, `POST ${GAMES}/1/moves/1/verdict`,
    ])
  })

  it('judges a move when the verdicts are turned on, hides them when off, and keeps the move when Stockfish fails', async () => {
    turned({ autoreplay: 'off', 'stockfish-verdicts': 'off' })
    const plain = [move(0, 'e2e4', 'e4', true, []), move(1, 'e7e5', 'e5', false, [])]
    let working = false
    const requests = stub((method, url) => {
      if (url === `${GAMES}/4`) return json(afterE5({ id: 4, saved: true, moves: plain }))
      if (url === `${GAMES}/4/moves/1/verdict`) {
        return working ? json(afterE5({ id: 4, saved: true, moves: [plain[0], move(1, 'e7e5', 'e5', false, [attempt('kept')])] }))
          : json({ error: 'engine_unavailable' }, 503)
      }
      if (url === `${GAMES}/4/moves/0/verdict`) return json(afterE5({ id: 4, saved: true, moves: [move(0, 'e2e4', 'e4', true, [attempt('kept')]), plain[1]] }))
      return undefined
    })
    const verdicts = () => requests.filter((request) => request.endsWith('/verdict'))
    renderGame(4)
    await ready()
    expect(verdicts()).toEqual([])
    await openSettings()
    fireEvent.click(screen.getByRole('switch', { name: 'Stockfish verdicts' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Stockfish could not be started')
    // Said once, not asked over and over; the move stays, and the board can be played on.
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)) })
    expect(verdicts()).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'g1, white knight' })).toBeEnabled()

    working = true
    fireEvent.click(screen.getByRole('button', { name: 'Judge the move again' }))
    expect(await screen.findByRole('heading', { name: '1… e5 is an inaccuracy' })).toBeInTheDocument()
    // An earlier move is judged when the owner goes back to it, and the board stays there.
    fireEvent.click(screen.getByRole('button', { name: 'Previous move' }))
    expect(await screen.findByRole('heading', { name: '1. e4 is an inaccuracy' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show 1. e4' })).toHaveAttribute('aria-current', 'step')

    fireEvent.click(screen.getByRole('switch', { name: 'Stockfish verdicts' }))
    expect(screen.queryByRole('heading', { name: '1. e4 is an inaccuracy' })).not.toBeInTheDocument()
    expect(screen.queryByTestId('evaluation-bar')).not.toBeInTheDocument()
    expect(window.localStorage.getItem('chess-tweek.explorer.stockfish-verdicts')).toBe('off')
  })

  it('with Stockfish’s replies off, hands both sides to the owner where Lichess has no games', async () => {
    turned({ 'stockfish-replies': 'off', 'stockfish-verdicts': 'off' })
    const plain = [move(0, 'e2e4', 'e4', true, []), move(1, 'e7e5', 'e5', false, []), move(2, 'g1f3', 'Nf3', true, [])]
    const requests = stub((method, url, body) => {
      if (method === 'POST' && url === GAMES) return json(game(), 201)
      if (url === `${GAMES}/1/moves/0`) return json(afterOwnerE4({ moves: plain.slice(0, 1) }))
      if (url === `${GAMES}/1/replies/1`) {
        return (body as { move?: string }).move === undefined ? json({ error: 'no_replies_left' }, 409) : json(afterE5({ moves: plain.slice(0, 2) }))
      }
      if (url === `${GAMES}/1/moves/2`) {
        return json(afterE5({ phase: 'engine_to_move', fen: AFTER_NF3, ply: 3, lastMove: 'g1f3', lastMoveSan: 'Nf3', moves: plain }))
      }
      if (url === `${GAMES}/1/replies/3`) return json({ error: 'engine_busy' }, 503)
      return undefined
    })
    const replies = () => requests.filter((request) => request.includes('/replies/'))
    renderGame()
    await ready()
    play('e2', 'white pawn', 'e4')
    expect(await screen.findByText(/^Lichess has no more games here, so you move both sides\./)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    play('e7', 'black pawn', 'e5')
    await screen.findByRole('button', { name: 'Show 1… e5' })
    play('g1', 'white knight', 'f3')
    await screen.findByRole('button', { name: 'Show 2. Nf3' })
    // From there on nothing is asked for: one request without Stockfish, then the owner's own reply.
    expect(replies()).toEqual([
      `POST ${GAMES}/1/replies/1 {"opponent":${COMMON_1},"rating":1500,"stockfish":false}`,
      `POST ${GAMES}/1/replies/1 {"move":"e7e5"}`,
    ])
    // Turning Stockfish's replies on goes on against it.
    await openSettings()
    fireEvent.click(screen.getByRole('switch', { name: 'Stockfish replies' }))
    await waitFor(() => expect(replies().at(-1)).toBe(`POST ${GAMES}/1/replies/3 {"opponent":${COMMON_1},"rating":1500}`))
    expect(screen.queryByText(/so you move both sides\./)).not.toBeInTheDocument()
  })

  it('gives the opponent another reply at an earlier position', async () => {
    const afterC5 = afterE5({ fen: 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', lastMove: 'c7c5', lastMoveSan: 'c5',
      moves: [move(0, 'e2e4', 'e4', true, [attempt('kept')]), move(1, 'c7c5', 'c5', false, [])] })
    const requests = stub((method, url) => {
      if (method === 'POST' && url === GAMES) return json(game(), 201)
      if (url === `${GAMES}/1/moves/0`) return json(afterE5())
      if (url === `${GAMES}/1/moves/1/take-back`) return json(afterOwnerE4())
      if (url === `${GAMES}/1/replies/1`) return json(afterC5)
      return undefined
    })
    renderGame()
    await ready()
    play('e2', 'white pawn', 'e4')
    await screen.findByRole('button', { name: 'Show 1… e5' })
    const sent = requests.length
    fireEvent.click(screen.getByRole('button', { name: 'Previous move' }))
    play('c7', 'black pawn', 'c5')
    expect(await screen.findByRole('button', { name: 'Show 1… c5' })).toHaveAttribute('aria-current', 'step')
    // Only the reply is taken back, and the chosen one played; none is asked for.
    const posts = requests.slice(sent).filter((request) => request.startsWith('POST'))
    expect(posts.map((request) => request.split(' {')[0])).toEqual([
      `POST ${GAMES}/1/moves/1/take-back`, `POST ${GAMES}/1/replies/1`,
    ])
    expect(posts[1]).toContain('{"move":"c7c5"}')
  })

  it('names only errors and OK moves that were not the best, never a move with no error', async () => {
    const clean = (bestLine: string[], bestLineSan: string[]) => ({
      ...attempt('kept'),
      review: { ...attempt('kept').review, label: 'none', lossPercentagePoints: 0.5, bestLine, bestLineSan, secondLine: [], secondLineSan: [],
        ...(bestLine[0] === 'e2e4' ? {} : { whiteCpAfter: null }) },
    })
    const withOwnMove = (kept: unknown) => afterE5({ id: 4, saved: true, moves: [move(0, 'e2e4', 'e4', true, [kept]), afterE5().moves[1]] })
    let shown = withOwnMove(clean(['e2e4', 'e7e5'], ['e4', 'e5']))
    stub((method, url) => url === `${GAMES}/4` ? json(shown) : undefined)

    // Stockfish's own first choice: nothing is said.
    const first = renderGame(4)
    expect(await screen.findByRole('button', { name: 'Show 1. e4' })).toBeInTheDocument()
    expect(screen.getByTestId('evaluation-bar')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '1. e4' })).toHaveClass(/visuallyHidden/)
    expect(screen.queryByText(/no error/)).not.toBeInTheDocument()
    expect(screen.queryByText('Better was')).not.toBeInTheDocument()
    first.unmount()

    // An OK move that was not the best names the better move, without the error's line or answer.
    shown = withOwnMove(clean(['d2d4', 'd7d5'], ['d4', 'd5']))
    const second = renderGame(4)
    expect(await screen.findByRole('heading', { name: '1. e4 is OK' })).toBeInTheDocument()
    expect(screen.getByText('Better was')).toBeInTheDocument()
    expect(screen.getByText('1. d4')).toBeInTheDocument()
    expect(screen.queryByText('Its line')).not.toBeInTheDocument()
    expect(screen.queryByText(/Stockfish’s answer/)).not.toBeInTheDocument()
    expect(screen.queryByText(/expected score/)).not.toBeInTheDocument()
    // A move kept before scores were stored has no evaluation bar.
    expect(screen.queryByTestId('evaluation-bar')).not.toBeInTheDocument()
    second.unmount()

    // A missed mate with no other label is named in the verdict.
    const missed = clean(['d2d4', 'd7d5'], ['d4', 'd5'])
    shown = withOwnMove({ ...missed, review: { ...missed.review, mateEvent: 'missed_mate' } })
    renderGame(4)
    expect(await screen.findByRole('heading', { name: '1. e4 missed a forced mate' })).toBeInTheDocument()
  })

  it('asks for the opponent’s reply again after another move is played at the same place', async () => {
    const afterNf3 = afterE5({ id: 4, saved: true, phase: 'engine_to_move', fen: AFTER_NF3, ply: 3, previousFen: AFTER_E5,
      lastMove: 'g1f3', lastMoveSan: 'Nf3', moves: [...afterE5().moves, move(2, 'g1f3', 'Nf3', true, [attempt('kept')])] })
    let replies = 0
    const requests = stub((method, url) => {
      if (url === `${GAMES}/4`) return json(afterE5({ id: 4, saved: true }))
      if (url === `${GAMES}/4/moves/2`) return json(afterNf3)
      if (url === `${GAMES}/4/replies/3`) {
        replies += 1
        return json({ error: 'engine_busy' }, 503)
      }
      if (url === `${GAMES}/4/moves/2/take-back`) return json(afterE5({ id: 4, saved: true }))
      return undefined
    })
    renderGame(4)
    await ready()
    play('g1', 'white knight', 'f3')
    await waitFor(() => expect(replies).toBe(1))
    // Back to before the move, and another one played there.
    await screen.findByRole('alert')
    fireEvent.click(screen.getByRole('button', { name: 'Previous move' }))
    fireEvent.click(screen.getByRole('button', { name: 'Play on from here' }))
    play('d2', 'white pawn', 'd4')
    await waitFor(() => expect(requests).toContain(`POST ${GAMES}/4/moves/2/take-back`))
    await waitFor(() => expect(replies).toBe(2))
  })

  it('discards an unsaved game when the page is left or on Starting position, and keeps a saved one', async () => {
    let saved = false
    const requests = stub((method, url) => {
      if (method === 'POST' && url === GAMES) return json(game(), 201)
      if (url === `${GAMES}/1/moves/0`) return json(afterE5({ phase: 'owner_to_move', ply: 2 }))
      if (url === `${GAMES}/1/save`) {
        saved = true
        return json(afterE5({ saved: true, title: 'Morning game' }))
      }
      if (method === 'DELETE') return new Response(null, { status: 204 })
      return undefined
    })
    const first = renderGame()
    await ready()
    play('e2', 'white pawn', 'e4')
    // Playing a move brings up no record and no warning about the game (owner request, 2026-12-27).
    await screen.findByRole('button', { name: 'Show 1. e4' })
    expect(screen.queryByText(/discarded/)).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Title (optional)')).not.toBeInTheDocument()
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
    await ready()
    play('e2', 'white pawn', 'e4')
    await screen.findByRole('button', { name: 'Show 1… e5' })
    await openSave()
    fireEvent.change(screen.getByLabelText('Title (optional)'), { target: { value: ' Morning game ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save this game' }))
    expect(await screen.findByText(/It stays in Games, under Practice Games, until you delete it\./)).toBeInTheDocument()
    expect(requests).toContain(`POST ${GAMES}/1/save {"title":"Morning game"}`)
    expect(saved).toBe(true)
    // A saved game is kept on Starting position.
    fireEvent.click(screen.getByRole('button', { name: 'Starting position' }))
    expect(screen.getByText('Play your first move on the board to start.')).toBeInTheDocument()
    second.unmount()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200))
    })
    expect(requests.some((request) => request.startsWith('DELETE'))).toBe(false)
  })

  it('keeps a saved game when the next game starts at once, and discards that unsaved one on leaving', async () => {
    let started = 0
    const requests = stub((method, url) => {
      if (method === 'POST' && url === GAMES) {
        started += 1
        return json(started === 1 ? game() : game({ id: 2, ownerSide: 'black', phase: 'engine_to_move' }), 201)
      }
      if (url === `${GAMES}/1/moves/0`) return json(afterE5({ phase: 'owner_to_move', ply: 2 }))
      if (url === `${GAMES}/1/save`) return json(afterE5({ saved: true, title: null }))
      if (url === `${GAMES}/2/replies/0`) {
        return json(game({ id: 2, ownerSide: 'black', fen: AFTER_E4, ply: 1, previousFen: START, lastMove: 'e2e4', lastMoveSan: 'e4',
          moves: [move(0, 'e2e4', 'e4', false, [], { rank: 1, listed: 3, games: 2000 })] }))
      }
      if (method === 'DELETE') return new Response(null, { status: 204 })
      return undefined
    })
    const page = renderGame()
    await ready()
    play('e2', 'white pawn', 'e4')
    await screen.findByRole('button', { name: 'Show 1… e5' })
    await openSave()
    fireEvent.click(screen.getByRole('button', { name: 'Save this game' }))
    await screen.findByText(/It stays in Games, under Practice Games, until you delete it\./)

    // Black's game starts within the moment that a discard waits.
    fireEvent.click(screen.getByRole('button', { name: 'Starting position' }))
    fireEvent.click(screen.getByRole('button', { name: 'Flip board' }))
    await waitFor(() => expect(requests.some((request) => request.startsWith(`POST ${GAMES}/2/replies/0`))).toBe(true))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200))
    })
    expect(requests.filter((request) => request.startsWith('DELETE'))).toEqual([])

    page.unmount()
    await waitFor(() => expect(requests.filter((request) => request.startsWith('DELETE'))).toEqual([`DELETE ${GAMES}/2`]))
  })

  it('counts a game on the link to Practice Games as soon as it is saved', async () => {
    let isSaved = false
    stub((method, url) => {
      if (method === 'POST' && url === GAMES) return json(game(), 201)
      if (url === `${GAMES}/1/moves/0`) return json(afterE5({ phase: 'owner_to_move', ply: 2 }))
      if (url === `${GAMES}/1/save`) {
        isSaved = true
        return json(afterE5({ saved: true, title: 'Morning game' }))
      }
      if (method === 'GET' && url === GAMES) {
        const list = isSaved ? [{ ...saved(), id: 1, title: 'Morning game' }] : []
        return json({ ratings: { lowest: 400, highest: 3200, standard: 1500 }, games: list })
      }
      return undefined
    })
    renderGame()
    await ready()
    expect(await screen.findByRole('link', { name: 'Saved games are kept in Games, under Practice Games' })).toBeInTheDocument()
    play('e2', 'white pawn', 'e4')
    await screen.findByRole('button', { name: 'Show 1… e5' })
    await openSave()
    fireEvent.change(screen.getByLabelText('Title (optional)'), { target: { value: 'Morning game' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save this game' }))
    expect(await screen.findByRole('link', { name: 'Open your saved games in Games, under Practice Games (1)' })).toBeInTheDocument()
  })

  it('stops a game and states the result', async () => {
    stub((method, url) => {
      if (url === `${GAMES}/4`) return json(afterE5({ id: 4, saved: true }))
      if (url === `${GAMES}/4/stop`) return json(afterE5({ id: 4, saved: true, phase: 'finished', result: 'stopped', ending: 'stopped' }))
      return undefined
    })
    renderGame(4)

    await openSave()
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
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
    expect(await screen.findByRole('heading', { name: 'Game over: Italian try' })).toBeInTheDocument()
    expect(screen.getByText('Stockfish won by checkmate.')).toBeInTheDocument()
    await openSave()
    expect(screen.getByText(/This game is saved\./)).toBeInTheDocument()
    first.unmount()

    renderGame(5)
    expect(await screen.findByRole('heading', { name: 'That game is not available' })).toBeInTheDocument()
  })

  it('reads the owner’s games again on Try again after a failed read', async () => {
    let reads = 0
    stub((method, url) => {
      if (method !== 'GET' || url !== '/api/training/guided-game/start-games') return undefined
      reads += 1
      return reads === 1 ? json({ error: 'internal_error' }, 500) : undefined
    }, [], { recent: [start(card('game0001', 'Rival'), false)], favorites: [] })
    renderGame()

    const failure = await screen.findByText('Your games could not be loaded.')
    fireEvent.click(within(failure.parentElement!).getByRole('button', { name: 'Try again' }))

    const recent = await screen.findByRole('region', { name: 'Your last 10 analyzed games' })
    expect(within(recent).getAllByRole('listitem')).toHaveLength(1)
    expect(screen.queryByText('Your games could not be loaded.')).not.toBeInTheDocument()
  })

  it('lists the saved games on their own page, each opening on the board', async () => {
    stub(() => undefined, [saved()])
    renderWithRouter(<PracticeGamesPanel onSessionFailure={vi.fn()} />)

    expect(await screen.findByRole('link', { name: 'Italian try' })).toHaveAttribute('href', '#/training/explorer/game/4')
    expect(screen.getByText('White against Stockfish 1700; 6 moves, in progress; 1 inaccuracy, 0 mistakes, 0 blunders; 1 retry'))
      .toBeInTheDocument()
  })

  it('says how to save a game while there is none, and hands a lost session to the shell', async () => {
    stub(() => undefined)
    const first = renderWithRouter(<PracticeGamesPanel onSessionFailure={vi.fn()} />)
    expect(await screen.findByText(/^No saved games yet\./)).toBeInTheDocument()
    first.unmount()

    stub((method, url) => url === GAMES ? json({ error: 'not_connected' }, 401) : undefined)
    const onSessionFailure = vi.fn()
    renderWithRouter(<PracticeGamesPanel onSessionFailure={onSessionFailure} />)
    await waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
  })

  it('deletes a saved game once, however often Delete this game is pressed', async () => {
    let deletes = 0
    const requests = stub((method, url) => {
      if (method !== 'DELETE' || url !== `${GAMES}/4`) return undefined
      deletes += 1
      return new Response(null, { status: 204 })
    }, [saved()])
    renderWithRouter(<PracticeGamesPanel onSessionFailure={vi.fn()} />)
    await screen.findByRole('link', { name: 'Italian try' })

    const savedGames = screen.getByRole('region', { name: 'Saved games' })
    fireEvent.click(within(savedGames).getByRole('button', { name: 'Delete' }))
    const confirm = within(savedGames).getByRole('button', { name: 'Delete this game' })
    fireEvent.click(confirm)
    expect(confirm).toBeDisabled()
    expect(confirm).toHaveTextContent('Deleting…')
    fireEvent.click(confirm)

    await waitFor(() => expect(requests.filter((request) => request.startsWith(`GET ${GAMES}`)).length).toBe(2))
    expect(deletes).toBe(1)
  })

  it('opens a line from its address with the opening named, and goes on from any of its moves', async () => {
    turned({ autoreplay: 'off', 'stockfish-verdicts': 'off' })
    const requests = stub((method, url, body) => {
      if (url.startsWith('/api/explorer/line?')) return json(LINE)
      if (method === 'POST' && url === GAMES) {
        expect(body).toMatchObject({ side: 'white', moves: ['e2e4'] })
        return json(game({ ...afterOwnerE4(), openings: LINE.openings.slice(0, 1) }), 201)
      }
      if (method === 'POST' && url === `${GAMES}/1/replies/1`) return json(afterE5({ openings: LINE.openings.slice(0, 1) }))
      if (method === 'DELETE') return new Response(null, { status: 204 })
      return undefined
    })
    renderLine(['e2e4', 'e7e5', 'g1f3'])
    expect(await screen.findByText('Loading the moves…')).toBeInTheDocument()
    await ready()
    expect(requests).toContain('GET /api/explorer/line?moves=e2e4%2Ce7e5%2Cg1f3')
    expect(screen.getByRole('button', { name: 'Show 2. Nf3' })).toHaveAttribute('aria-current', 'step')
    expect(screen.getByText('King\'s Knight Opening')).toBeInTheDocument()

    // The name goes with the position on the board.
    fireEvent.click(screen.getByRole('button', { name: 'Show 1… e5' }))
    expect(screen.getByText('King\'s Pawn Game')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'First position' }))
    expect(screen.getByText('Starting position')).toBeInTheDocument()
    // The line's own move steps on through it, and nothing is stored for looking.
    play('e2', 'white pawn', 'e4')
    expect(screen.getByRole('button', { name: 'Show 1. e4' })).toHaveAttribute('aria-current', 'step')
    expect(screen.getByRole('button', { name: 'Show 2. Nf3' })).toBeInTheDocument()
    expect(requests.filter((request) => request.startsWith('POST'))).toEqual([])

    // Another move there begins the game, without the line's later moves.
    play('c7', 'black pawn', 'c5')
    await waitFor(() => expect(requests).toContain(`POST ${GAMES}/1/replies/1 {"move":"c7c5"}`))
    expect(screen.queryByRole('button', { name: 'Show 2. Nf3' })).not.toBeInTheDocument()
  })

  it('keeps the board when its line cannot be read again', async () => {
    turned({ autoreplay: 'off', 'stockfish-verdicts': 'off' })
    let reads = 0
    stub((_method, url) => {
      if (!url.startsWith('/api/explorer/line?')) return undefined
      reads += 1
      return reads === 1 ? json(LINE) : json({ error: 'unavailable' }, 500)
    })
    const page = (key: string) => <ThinkingPractice key={key} connectionState="connected"
      route={{ kind: 'game', gameId: null, line: { from: null, moves: ['e2e4', 'e7e5', 'g1f3'] } }} onSessionFailure={vi.fn()} />
    const { rerender } = renderWithRouter(page('first'))
    await ready()
    // Coming back to the line shows it at once and reads it again, which fails here.
    rerender(page('again'))
    await waitFor(() => expect(reads).toBe(2))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50))
    })
    expect(screen.getByRole('button', { name: 'Show 2. Nf3' })).toHaveAttribute('aria-current', 'step')
    expect(screen.queryByRole('heading', { name: 'These moves could not be opened' })).not.toBeInTheDocument()
  })

  it('opens a line from an exact position, and says when one cannot be opened', async () => {
    turned({ autoreplay: 'off', 'stockfish-verdicts': 'off' })
    const requests = stub((method, url) => {
      if (url.startsWith('/api/explorer/line?')) {
        return json({ start: AFTER_E4, fen: AFTER_E5, opening: null, openings: [], moves: [{ uci: 'e7e5', san: 'e5', fen: AFTER_E5 }] })
      }
      if (method === 'POST' && url === GAMES) return json(game({ startFen: AFTER_E4, fen: AFTER_E5 }), 201)
      if (method === 'POST' && url === `${GAMES}/1/save`) return json(game({ startFen: AFTER_E4, fen: AFTER_E5, saved: true }))
      return undefined
    })
    const first = renderLine(['e7e5'], AFTER_E4)
    await ready()
    expect(screen.getByText('No named opening')).toBeInTheDocument()
    await openSave()
    // A repertoire is only for moves from the normal start.
    expect(screen.getByText('A repertoire needs moves from the normal starting position.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save this game' }))
    expect(await screen.findByText(/It stays in Games/)).toBeInTheDocument()
    expect(requests.find((request) => request.startsWith(`POST ${GAMES} `))).toContain(`"from":"${AFTER_E4}","moves":["e7e5"]`)
    first.unmount()

    stub((_method, url) => url.startsWith('/api/explorer/line?') ? json({ error: 'invalid_explorer_request' }, 400) : undefined)
    renderLine(['e2e5'])
    expect(await screen.findByRole('heading', { name: 'These moves could not be opened' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Start from the beginning' })).toHaveAttribute('href', '#/training/explorer')
  })

  it('saves a line that was only looked at, whole, as a game or as a repertoire', async () => {
    turned({ autoreplay: 'off', 'stockfish-verdicts': 'off' })
    let refused = true
    const lineGame = { fen: AFTER_NF3, ply: 3, phase: 'engine_to_move', openings: LINE.openings,
      moves: [move(0, 'e2e4', 'e4', true, []), move(1, 'e7e5', 'e5', false, []), move(2, 'g1f3', 'Nf3', true, [])] }
    const requests = stub((method, url) => {
      if (url.startsWith('/api/explorer/line?')) return json(LINE)
      if (method === 'POST' && url === GAMES) return json(game(lineGame), 201)
      if (method === 'POST' && url === `${GAMES}/1/save`) {
        if (refused) return json({ error: 'too_many_guided_games' }, 409)
        return json(game({ ...lineGame, saved: true, title: 'Main line' }))
      }
      return undefined
    })
    renderLine(['e2e4', 'e7e5', 'g1f3'])
    await ready()
    fireEvent.click(screen.getByRole('button', { name: 'Show 1… e5' }))
    await openSave()
    expect(screen.getByRole('dialog', { name: 'Save' })).toHaveFocus()
    // The repertoire begins at the position on the board.
    expect(screen.getByRole('link', { name: 'New repertoire' }))
      .toHaveAttribute('href', '#/openings/repertoires/new/line/e2e4,e7e5')
    fireEvent.change(screen.getByLabelText('Title (optional)'), { target: { value: 'Main line' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save this game' }))
    // A refused save says why and keeps the game, so trying again does not start another one.
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    refused = false
    fireEvent.click(screen.getByRole('button', { name: 'Save this game' }))
    expect(await screen.findByText(/It stays in Games, under Practice Games/)).toBeInTheDocument()
    const starts = requests.filter((request) => request.startsWith(`POST ${GAMES} `))
    expect(starts).toHaveLength(1)
    expect(starts[0]).toContain('"moves":["e2e4","e7e5","g1f3"]')
    expect(requests).toContain(`POST ${GAMES}/1/save {"title":"Main line"}`)
    // Escape closes the box and goes back to its own button.
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus()
  })

  it('shows one box at a time, and has nothing to save before a move', async () => {
    stub((method, url) => url === `${GAMES}/4` ? json(afterE5({ id: 4, saved: true })) : undefined)
    const first = renderGame()
    await ready()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    first.unmount()
    renderGame(4)
    await openSettings()
    await openSave()
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(screen.getByRole('dialog', { name: 'Save' })).toBeInTheDocument()
    await openSettings()
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(screen.getByRole('dialog', { name: 'Settings' })).toBeInTheDocument()
  })

  it('says without Lichess who replies, and that the list needs it, while the board stays playable', async () => {
    stub((method, url) => url.startsWith('/api/explorer/lichess') ? json({ error: 'not_connected' }, 401)
      : method === 'POST' && url === GAMES ? json(game({}), 201)
        : method === 'POST' && url === `${GAMES}/1/moves/0` ? json(afterOwnerE4()) : undefined)
    renderWithRouter(<ThinkingPractice connectionState="connected" lichessMissing route={{ kind: 'game', gameId: null }} onSessionFailure={vi.fn()} />)

    expect(await screen.findByText(/^Needs Lichess\. Connect it in/)).toBeInTheDocument()
    await openSettings()
    expect(screen.getByText('Stockfish plays every reply until Lichess is connected.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('switch', { name: 'Autoreplay' }))
    play('e2', 'white pawn', 'e4')
    expect(await screen.findByRole('button', { name: 'Show 1. e4' })).toBeInTheDocument()
    expect(await screen.findByText(/^Needs Lichess\. Connect it in/)).toBeInTheDocument()
    expect(screen.queryByText(/could not be loaded from Lichess/)).not.toBeInTheDocument()
  })

  it('says when the account cannot be read and hands a lost session to the shell', async () => {
    stub(() => undefined)
    renderWithRouter(<ThinkingPractice connectionState="unavailable" route={{ kind: 'game', gameId: null }} onSessionFailure={vi.fn()} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Your data could not be opened')
    expect(screen.queryByText(/Lichess/)).not.toBeInTheDocument()

    vi.unstubAllGlobals()
    stub((method, url) => url === GAMES ? json({ error: 'not_connected' }, 401) : undefined)
    const onSessionFailure = vi.fn()
    renderWithRouter(<ThinkingPractice connectionState="connected" route={{ kind: 'game', gameId: null }} onSessionFailure={onSessionFailure} />)
    await waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
  })
})

/** The board opened at a line's address. */
function renderLine(moves: string[], from: string | null = null) {
  return renderWithRouter(<ThinkingPractice connectionState="connected"
    route={{ kind: 'game', gameId: null, line: { from, moves } }} onSessionFailure={vi.fn()} />)
}

/** 1. e4 e5 2. Nf3 as the server plays it for an address. */
const LINE = {
  start: START, fen: AFTER_NF3, opening: 'King\'s Knight Opening',
  moves: [{ uci: 'e2e4', san: 'e4', fen: AFTER_E4 }, { uci: 'e7e5', san: 'e5', fen: AFTER_E5 }, { uci: 'g1f3', san: 'Nf3', fen: AFTER_NF3 }],
  openings: [{ ply: 1, eco: 'B00', name: 'King\'s Pawn Game' }, { ply: 3, eco: 'C40', name: 'King\'s Knight Opening' }],
}

function renderGame(gameId: number | null = null) {
  return renderWithRouter(<ThinkingPractice connectionState="connected" route={{ kind: 'game', gameId }} onSessionFailure={vi.fn()} />)
}

function stub(handler: Handler, savedGames: unknown[] = [], startGames: unknown = { recent: [], favorites: [] }) {
  const requests: string[] = []
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
    const url = requestUrl(input)
    const method = init?.method ?? 'GET'
    requests.push(`${method} ${url} ${requestBody(init)}`.trim())
    const handled = handler(method, url, init?.body === undefined ? undefined : JSON.parse(requestBody(init)))
    if (handled !== undefined) return handled
    if (method === 'GET' && url === '/api/training/guided-game/start-games') return json(startGames)
    if (method === 'GET' && url.startsWith('/api/explorer/lichess?')) {
      return json(explorer(decodeURIComponent(url.slice(url.indexOf('fen=') + 4).split('&')[0]).replace(/\+/g, ' ')))
    }
    if (method === 'GET' && url.startsWith('/api/explorer/notes?')) return json({ note: null })
    if (method === 'GET' && url === '/api/explorer/notes/list') return json({ notes: [] })
    if (method === 'GET' && url.startsWith('/api/study/sources/at?')) return json({ matches: [], chapterCount: 0 })
    if (method === 'GET' && url === GAMES) {
      return json({ ratings: { lowest: 400, highest: 3200, standard: 1500 }, games: savedGames })
    }
    throw new Error(`Unexpected request: ${method} ${url}`)
  })))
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
    openings: [],
    ...overrides,
  }
}

/** The exact positions after the moves the tests play, as the server sends them. */
const POSITIONS: Record<string, string> = {
  '0 e2e4': AFTER_E4,
  '1 e7e5': AFTER_E5,
  '2 g1f3': AFTER_NF3,
  '3 b8c6': 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
}

function move(ply: number, uci: string, san: string, byOwner: boolean, attempts: unknown[], reply: unknown = null) {
  return { ply, move: uci, san, byOwner, attempts, reply, manual: false, fen: POSITIONS[`${ply} ${uci}`] ?? START }
}

/** What Lichess Rapid players rated 1400-1999 played: listed out of order, with an unplayed move. */
function explorer(fen: string) {
  const move = (uci: string, san: string, white: number) => ({ uci, san, averageRating: 1700, results: { white, draws: 0, black: 0 } })
  const moves = fen.split(' ')[1] === 'b'
    ? [move('c7c5', 'c5', 900), move('e7e5', 'e5', 2000), move('g8f6', 'Nf6', 0), move('e7e6', 'e6', 300)]
    : [move('e2e4', 'e4', 1200), move('d2d4', 'd4', 2000), move('g1f3', 'Nf3', 0), move('c2c4', 'c4', 400)]
  return { opening: null, results: { white: 3600, draws: 0, black: 0 }, moves, topGames: [], fetchedAt: '2026-12-09T10:00:00Z', stale: false }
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
      whiteExpectedAfter: 840,
      whiteCpAfter: -40,
      whiteMateAfter: null,
      bestLine: ['d2d4', 'd7d5'],
      bestLineSan: ['d4', 'd5'],
      answerLine: ['e7e5', 'g1f3'],
      answerLineSan: ['e5', 'Nf3'],
      secondLine: ['c2c4'],
      secondLineSan: ['c4'],
    },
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
    openings: [{ ply: 1, eco: 'B00', name: 'King\'s Pawn Game' }],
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
    result: null, judged: 6, inaccuracies: 1, mistakes: 0, blunders: 0, retries: 1, savedAtMs: 1_765_000_000_000,
  }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
