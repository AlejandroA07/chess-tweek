import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '../../test/render'
import { App } from '../../app/App'
import { requestUrl, settle } from '../../test/fetchStub'

type Job = {
  gameId: string
  source: 'lichess' | 'chesscom'
  perspective: 'my_moves' | 'opponent_moves' | 'both'
  state: 'running' | 'completed' | 'failed' | 'canceled'
  pass: 'starting' | 'quick' | 'deep' | 'saving'
  judged: number
  total: number
  failure: string | null
  startedAt: string
  finishedAt: string | null
  versionIds: number[]
}

const GAME_ID = 'game0001'
const STARTED_AT = '2026-11-14T12:00:00Z'

function running(overrides: Partial<Job> = {}): Job {
  return {
    gameId: GAME_ID,
    source: 'lichess',
    perspective: 'my_moves',
    state: 'running',
    pass: 'quick',
    judged: 3,
    total: 40,
    failure: null,
    startedAt: STARTED_AT,
    finishedAt: null,
    versionIds: [],
    ...overrides,
  }
}

function finished(state: Job['state'], overrides: Partial<Job> = {}): Job {
  return running({ state, finishedAt: '2026-11-14T12:02:00Z', ...overrides })
}

describe('Game analysis', () => {
  let currentJob: Job | null
  let polls: Job[]
  let analyzed: boolean
  let startResponse: { status: number; body: unknown }
  let requests: { url: string; init?: RequestInit }[]
  let catalog: (url: string) => unknown
  let reviewBody: () => unknown

  beforeEach(() => {
    window.history.replaceState(null, '', '/')
    currentJob = null
    polls = []
    analyzed = false
    startResponse = { status: 202, body: { job: running({ pass: 'starting', judged: 0, total: 0 }) } }
    requests = []
    reviewBody = () => review(analyzed)
    catalog = (url) => url === '/api/games?offset=0&limit=50'
      ? {
          total: 2,
          offset: 0,
          limit: 50,
          games: [card(GAME_ID, 'Rival', analyzed), catalogOnlyCard()],
        }
      : undefined
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
      const url = requestUrl(input)
      requests.push({ url, init })
      if (url === '/api/health') return json(200, { status: 'ok' })
      if (url === '/api/lichess/session') return json(200, connectedSession())
      if (url === '/api/playthroughs') return json(200, { playthroughs: [] })
      if (url.startsWith('/api/games?')) {
        const page = catalog(url)
        if (page !== undefined) return json(200, page)
      }
      if (url.startsWith(`/api/games/lichess/${GAME_ID}/review`)) return json(200, reviewBody())
      if (url === '/api/analysis') {
        if (polls.length > 0) currentJob = polls.shift() ?? null
        return json(200, { job: currentJob })
      }
      if (url === `/api/games/lichess/${GAME_ID}/analyses`) {
        if (startResponse.status === 202) {
          currentJob = (startResponse.body as { job: Job }).job
        }
        return json(startResponse.status, startResponse.body)
      }
      if (url === '/api/analysis/cancel') {
        currentJob = running({ judged: 5 })
        return json(200, { job: currentJob })
      }
      if (url === `/api/games/lichess/${GAME_ID}` && init?.method === 'DELETE') return json(204, {})
      if (url.endsWith('/notes')) return json(200, { notes: [] })
      if (url.endsWith('/repertoire-check')) return json(200, { departure: null })
      if (url.startsWith('/api/training/games/')) return json(200, { puzzles: [] })
      throw new Error(`Unexpected request: ${url}`)
    })))
  })

  afterEach(() => vi.unstubAllGlobals())

  it('analyzes the missing side from the game view, shows progress, and shows the saved result', async () => {
    reviewBody = () => ({ ...review(analyzed), opponentMoves: VERSION })
    await openGame()
    expect(screen.getByRole('heading', { name: 'Not analyzed yet' })).toBeInTheDocument()

    polls = [running(), finished('completed', { versionIds: [12] })]
    fireEvent.click(screen.getByRole('button', { name: 'Analyze My Moves' }))
    analyzed = true

    const start = requests.find((request) => request.url === `/api/games/lichess/${GAME_ID}/analyses`)
    expect(start?.init).toMatchObject({
      method: 'POST',
      credentials: 'same-origin',
      body: JSON.stringify({ perspective: 'my_moves' }),
    })
    const panel = await screen.findByRole('region', { name: 'Game analysis' })
    expect(within(panel).getByRole('heading', { name: 'Analyzing your moves against Rival' }))
      .toBeInTheDocument()
    expect(await within(panel).findByText('First pass · 3 of 40 moves', {}, { timeout: 3_000 }))
      .toBeInTheDocument()
    expect(within(panel).getByRole('progressbar', { name: 'First pass' }))
      .toHaveAttribute('value', String(3 / 40))
    expect(within(panel).getByRole('progressbar', { name: 'Second pass' }))
      .toHaveAttribute('value', '0')
    expect(screen.getByRole('button', { name: 'Analyze My Moves' })).toBeDisabled()
    expect(screen.getByText('Analyze and Test mode are available when the current analysis finishes.')).toBeInTheDocument()

    expect(await screen.findByRole('heading', { name: 'Analysis saved' }, { timeout: 3_000 }))
      .toBeInTheDocument()
    // A completed side is never analyzed again, and both sides are complete now.
    await waitFor(() => expect(screen.queryByRole('button', { name: /^(Analyze|Reanalyze)/ }))
      .not.toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByRole('region', { name: 'Game analysis' })).not.toBeInTheDocument()
  })

  it('shows a running analysis on its card and refreshes the card when saved', async () => {
    currentJob = running()
    await openGames()
    const gameCard = screen.getByRole('article', { name: 'Win against Rival' })
    expect(await within(gameCard).findByText('My moves · Analyzing…')).toBeInTheDocument()
    expect(within(gameCard).getByText('Opponent moves · Not analyzed')).toBeInTheDocument()

    polls = [finished('completed', { versionIds: [12] })]
    analyzed = true
    const refreshed = await screen.findByText(
      '2 Blunders · 1 Mistake · 3 Inaccuracies', {}, { timeout: 3_000 },
    )
    expect(refreshed.closest('p')).toHaveTextContent('My moves · Analyzed')
  })

  it('offers no analysis and no selection on a card, only the game, its star, and Delete', async () => {
    await openGames()
    const gameCard = screen.getByRole('article', { name: 'Win against Rival' })

    expect(within(gameCard).queryByRole('button', { name: /Analy/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(within(gameCard).getByRole('link', { name: 'Open game against Rival' }))
      .toHaveAttribute('href', `#/games/lichess/${GAME_ID}`)
  })

  it('deletes a game from its card after a confirmation and keeps the rest of the list', async () => {
    await openGames()
    const gameCard = screen.getByRole('article', { name: 'Win against Rival' })
    fireEvent.click(within(gameCard).getByRole('button', { name: 'Delete game against Rival' }))
    fireEvent.click(within(gameCard).getByRole('button', { name: 'Delete game' }))

    expect(await screen.findByText('The game against Rival was deleted. Settings can restore it.')).toBeInTheDocument()
    expect(screen.queryByRole('article', { name: 'Win against Rival' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('article')).toHaveLength(1)
    expect(requests.filter((request) => request.init?.method === 'DELETE').map((request) => request.url))
      .toEqual([`/api/games/lichess/${GAME_ID}`])
  })

  it('analyzes both sides from the game view and marks both on the card', async () => {
    const { unmount } = await openGame()
    startResponse = { status: 202, body: { job: running({ perspective: 'both' }) } }
    fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

    expect(await screen.findByRole('heading', { name: 'Analyzing both sides against Rival' }))
      .toBeInTheDocument()
    const start = requests.find((request) => request.url === `/api/games/lichess/${GAME_ID}/analyses`)
    expect(start?.init?.body).toBe(JSON.stringify({ perspective: 'both' }))
    unmount()

    await openGames()
    const gameCard = screen.getByRole('article', { name: 'Win against Rival' })
    expect(await within(gameCard).findByText('My moves · Analyzing…')).toBeInTheDocument()
    expect(within(gameCard).getByText('Opponent moves · Analyzing…')).toBeInTheDocument()
  })

  it('explains a recoverable engine failure and retries the same analysis', async () => {
    await openGame()
    polls = [finished('failed', { failure: 'engine_unavailable' })]
    fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

    const alert = await screen.findByRole('alert', {}, { timeout: 3_000 })
    expect(alert).toHaveTextContent('Analysis failed')
    expect(alert).toHaveTextContent('Stockfish could not be started. Nothing was saved.')
    expect(screen.getByRole('link', { name: 'Open Settings' })).toHaveAttribute('href', '#/settings')

    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }))
    await waitFor(() => expect(requests.filter(
      (request) => request.url === `/api/games/lichess/${GAME_ID}/analyses`,
    )).toHaveLength(2))
    expect(await screen.findByRole('heading', { name: 'Analyzing your moves against Rival' }))
      .toBeInTheDocument()
  })

  it('offers only my moves when the opponent side is already analyzed', async () => {
    reviewBody = () => ({ ...review(false), opponentMoves: VERSION })
    await openGame()

    expect(screen.getByRole('button', { name: 'Analyze My Moves' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: /^Analyze( Opponent Moves)?$/ }))
      .not.toBeInTheDocument()
  })

  it('shows both sides on the card and offers no analysis once both are analyzed', async () => {
    const analysis = card(GAME_ID, 'Rival', true).analysis
    catalog = () => ({
      total: 1,
      offset: 0,
      limit: 50,
      games: [{
        ...card(GAME_ID, 'Rival', true),
        analysis: { ...analysis, opponentMoves: analysis.myMoves },
      }],
    })
    reviewBody = () => ({ ...review(true), opponentMoves: VERSION })
    const { unmount } = await openGames()
    const gameCard = screen.getByRole('article', { name: 'Win against Rival' })

    expect(within(gameCard).getByText('Opponent moves · Analyzed')).toBeInTheDocument()
    unmount()

    await openGame()
    expect(screen.queryByRole('button', { name: /^(Analyze|Reanalyze)/ })).not.toBeInTheDocument()
  })

  it('explains that an already analyzed side is not analyzed again', async () => {
    await openGame()
    startResponse = { status: 409, body: { error: 'already_analyzed' } }
    fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Analysis did not start')
    expect(alert).toHaveTextContent('This side is already analyzed. Refresh the library to see it.')
  })

  it('explains a refused start with the next step', async () => {
    await openGame()
    startResponse = { status: 409, body: { error: 'engine_profile_missing' } }
    fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Analysis did not start')
    expect(alert).toHaveTextContent('Analysis needs an engine benchmark first.')
    expect(screen.getByRole('link', { name: 'Open Settings' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Analyze' })).toBeEnabled()
  })

  it('cancels the running analysis and says nothing was saved', async () => {
    currentJob = running()
    await openGame()
    expect(await screen.findByRole('heading', { name: 'Analyzing your moves against Rival' }))
      .toBeInTheDocument()

    polls = [finished('canceled')]
    fireEvent.click(screen.getByRole('button', { name: 'Cancel Analysis' }))
    expect(await screen.findByRole('button', { name: 'Stopping…' })).toBeDisabled()
    expect(requests.find((request) => request.url === '/api/analysis/cancel')?.init)
      .toMatchObject({ method: 'POST', credentials: 'same-origin' })

    expect(await screen.findByRole('heading', { name: 'Analysis canceled' }, { timeout: 3_000 }))
      .toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Game analysis' }))
      .getByText(/Nothing was saved\./)).toBeInTheDocument()
  })

  it('can analyze again after a cancel without a stuck Stopping button', async () => {
    currentJob = running()
    await openGame()
    await screen.findByRole('heading', { name: 'Analyzing your moves against Rival' })

    polls = [finished('canceled')]
    fireEvent.click(screen.getByRole('button', { name: 'Cancel Analysis' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Analyze Again' }, { timeout: 3_000 }))

    expect(await screen.findByRole('button', { name: 'Cancel Analysis' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'Stopping…' })).not.toBeInTheDocument()
  })

  it('shows the running analysis when another start is refused as busy', async () => {
    await openGame()
    startResponse = { status: 409, body: { error: 'analysis_busy' } }
    currentJob = running({ perspective: 'both' })

    fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Another analysis is already running.')
    expect(await screen.findByRole('heading', { name: 'Analyzing both sides against Rival' }))
      .toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel Analysis' })).toBeEnabled()
  })

  it('marks a failed analysis on the card it belongs to', async () => {
    currentJob = running()
    await openGames()
    const gameCard = screen.getByRole('article', { name: 'Win against Rival' })
    await within(gameCard).findByText('My moves · Analyzing…')

    polls = [finished('failed', { failure: 'engine_failed' })]
    expect(await within(gameCard).findByText(
      'Last analysis failed. Nothing was saved.', {}, { timeout: 3_000 },
    )).toBeInTheDocument()
    expect(within(gameCard).getByText(/Opponent moves · Not analyzed/)).not.toHaveTextContent('failed')
  })

  it('updates a card loaded from an older page in place when its analysis is saved', async () => {
    const newer = Array.from({ length: 50 }, (_, index) =>
      card(`newer${String(index).padStart(3, '0')}`, `Newer${index}`, false))
    let olderAnalyzed = false
    catalog = (url) => {
      if (url === '/api/games?offset=0&limit=50') {
        return { total: 51, offset: 0, limit: 50, games: newer }
      }
      if (url === '/api/games?offset=50&limit=50') {
        return { total: 51, offset: 50, limit: 50, games: [card(GAME_ID, 'OlderRival', olderAnalyzed)] }
      }
      return undefined
    }
    currentJob = running()
    render(<App />)
    window.history.replaceState(null, '', '/#/games/all')
    fireEvent(window, new PopStateEvent('popstate'))
    fireEvent.click(await screen.findByRole('button', { name: 'Load older games' }))
    const olderCard = await screen.findByRole('article', { name: 'Win against OlderRival' })

    expect(await within(olderCard).findByText('My moves · Analyzing…')).toBeInTheDocument()
    polls = [finished('completed', { versionIds: [12] })]
    olderAnalyzed = true

    expect(await within(olderCard).findByText(
      '2 Blunders · 1 Mistake · 3 Inaccuracies', {}, { timeout: 3_000 },
    )).toBeInTheDocument()
    expect(screen.getAllByRole('article')).toHaveLength(51)
  })

  it('marks results from an earlier engine profile', async () => {
    catalog = () => ({
      total: 1,
      offset: 0,
      limit: 50,
      games: [{
        ...card(GAME_ID, 'Rival', true),
        analysis: {
          ...card(GAME_ID, 'Rival', true).analysis,
          myMoves: { ...card(GAME_ID, 'Rival', true).analysis.myMoves!, currentProfile: false },
        },
      }],
    })
    await openGames()

    expect(screen.getByText('Earlier engine profile')).toBeInTheDocument()
    expect(screen.queryByText(/reanalyze/i)).not.toBeInTheDocument()
  })

  it('keeps following the analysis when one progress check is temporarily unavailable', async () => {
    currentJob = running()
    await openGame()
    await screen.findByRole('heading', { name: 'Analyzing your moves against Rival' })

    let unavailableOnce = true
    const realFetch = vi.mocked(fetch).getMockImplementation()!
    vi.mocked(fetch).mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (requestUrl(input) === '/api/analysis' && unavailableOnce) {
        unavailableOnce = false
        return json(503, { error: 'session_unavailable' })
      }
      return realFetch(input, init)
    })
    polls = [running({ judged: 9 })]

    expect(await screen.findByText('First pass · 9 of 40 moves', {}, { timeout: 4_000 }))
      .toBeInTheDocument()
    expect(screen.queryByText('Lichess connection is unavailable')).not.toBeInTheDocument()
  })

  it('does not show a finished analysis from before the view opened', async () => {
    currentJob = finished('completed', { versionIds: [3] })
    await openGame()

    await waitFor(() => expect(requests.some((request) => request.url === '/api/analysis')).toBe(true))
    expect(screen.queryByRole('region', { name: 'Game analysis' })).not.toBeInTheDocument()
  })

  it('never offers analysis for catalog-only games', async () => {
    const { unmount } = await openGames()
    const catalogOnly = screen.getByRole('article', { name: 'Loss against VariantFan' })

    expect(within(catalogOnly).getByText('Catalog only — analysis unavailable')).toBeInTheDocument()
    unmount()

    reviewBody = () => ({ ...review(false), game: { ...catalogOnlyCard(), id: GAME_ID } })
    await openGame()
    expect(screen.queryByRole('button', { name: /Analyze/ })).not.toBeInTheDocument()
  })
})

async function openGame() {
  window.history.replaceState(null, '', `/#/games/lichess/${GAME_ID}`)
  const view = render(<App />)
  await screen.findByRole('region', { name: 'Analysis' })
  return view
}

async function openGames() {
  const view = render(<App />)
  window.history.replaceState(null, '', '/#/games/all')
  fireEvent(window, new PopStateEvent('popstate'))
  await screen.findByRole('article', { name: 'Win against Rival' })
  return view
}

const VERSION = { id: 12, completedAt: '2026-11-14T12:02:00Z', currentProfile: true }

/** The game's review: one move, and My Moves without findings once it is analyzed. */
function review(analyzed: boolean) {
  const numbers = { moves: 1, inaccuracies: 0, mistakes: 0, blunders: 0, averageLoss: 0, averageCentipawnLoss: 0 }
  return {
    game: card(GAME_ID, 'Rival', analyzed),
    initialFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    plies: [{ ply: 1, color: 'white', san: 'e4', uci: 'e2e4', fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1' }],
    openings: [],
    phases: { source: 'inferred', middlegameStart: null, endgameStart: null },
    lowClocks: [],
    myMoves: analyzed ? VERSION : null,
    opponentMoves: null as typeof VERSION | null,
    selected: analyzed
      ? {
          side: 'my_moves',
          versionId: 12,
          analyzedColor: 'white',
          engineName: 'Stockfish 18',
          quickNodes: 800000,
          deepNodes: 4000000,
          completedAt: VERSION.completedAt,
          currentProfile: true,
          statistics: { ...numbers, byPhase: { opening: numbers, middlegame: numbers, endgame: numbers } },
          evaluations: [],
          moves: [],
        }
      : null,
  }
}

function json(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) } as Response
}

function connectedSession() {
  return {
    connected: true,
    account: {
      id: 'owner-id',
      username: 'ChessOwner',
      ratings: { bullet: 1801, blitz: 1765, rapid: 1902, classical: null, correspondence: 2020 },
      ratingsCheckedAt: '2026-12-17T12:00:00Z',
    },
  }
}

function card(id: string, opponentName: string, analyzed: boolean) {
  return {
    id,
    source: 'lichess',
    playedAt: '2026-11-13T10:00:00Z',
    result: 'win',
    ownerColor: 'white',
    ownerRating: 1800,
    ownerRatingChange: null,
    opponent: { type: 'human', name: opponentName, rating: 1750, title: null, aiLevel: null },
    speed: 'blitz',
    rated: true,
    variant: 'standard',
    timeControl: { initialSeconds: 300, incrementSeconds: 3, daysPerTurn: null, label: '5+3' },
    opening: { eco: 'C20', name: "King's Pawn Game" },
    moves: 34,
    analysis: analyzed
      ? {
          eligible: true,
          status: 'analyzed',
          myMoves: {
            id: 12,
            completedAt: '2026-11-14T12:02:00Z',
            currentProfile: true,
            moves: 40,
            inaccuracies: 3,
            mistakes: 1,
            blunders: 2,
          },
          opponentMoves: null,
        }
      : { eligible: true, status: 'not_analyzed', myMoves: null, opponentMoves: null },
  }
}

function catalogOnlyCard() {
  return {
    ...card('game0002', 'VariantFan', false),
    result: 'loss',
    variant: 'chess960',
    analysis: { eligible: false, status: 'unsupported_variant', myMoves: null, opponentMoves: null },
  }
}
