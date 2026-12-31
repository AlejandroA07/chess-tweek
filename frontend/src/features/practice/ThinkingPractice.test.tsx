import { screen, within, renderWithRouter } from '../../test/render'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ThinkingPractice, thinkingRoute, trainingRedirect } from './ThinkingPractice'
import { requestUrl, settle } from '../../test/fetchStub'

describe('ThinkingPractice', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.sessionStorage.clear()
  })
  afterEach(() => vi.unstubAllGlobals())

  it('parses only its own routes', () => {
    expect(thinkingRoute('#/training/thinking')).toEqual({ kind: 'home' })
    // Guided Reasoning is gone, with the curated positions it once had: its address opens a page of Puzzles.
    expect(trainingRedirect('#/training/thinking/guided')).toBe('#/puzzles/own/repetition/hard-to-solve')
    expect(thinkingRoute('#/training/thinking/guided')).toBeNull()
    expect(thinkingRoute('#/training/thinking/guided/threat-full-routine')).toBeNull()
    // The Thinking Guide was removed (issue #231): its addresses, and the old course's that led to
    // it, are no Practice screen now.
    expect(thinkingRoute('#/training/thinking-guide')).toBeNull()
    expect(thinkingRoute('#/training/thinking-guide/opening-readiness')).toBeNull()
    expect(thinkingRoute('#/training')).toBeNull()
    expect(thinkingRoute('#/training/lessons/read-the-last-move')).toBeNull()
    // Openings Puzzles and Puzzle Loop were removed: their addresses open the Practice Dashboard.
    expect(thinkingRoute('#/training/openings-puzzles')).toEqual({ kind: 'home' })
    expect(thinkingRoute('#/training/openings-puzzles/London_System/London_System/middlegame')).toEqual({ kind: 'home' })
    expect(thinkingRoute('#/training/thinking/loop')).toEqual({ kind: 'home' })
    expect(thinkingRoute('#/training/openings-puzzlesx')).toBeNull()
    // Tactical recognition is one page; its addresses from when it was Tactic patterns and Fork families open it.
    for (const address of ['tactical-recognition', 'tactic-patterns', 'tactic-patterns/rook-holds/1500-1700', 'fork-families/pawn']) {
      expect(thinkingRoute(`#/training/${address}`)).toEqual({ kind: 'tactics' })
    }
    expect(thinkingRoute('#/training/tactical-recognition/knight')).toBeNull()
    expect(thinkingRoute('#/training/fork-familiesx')).toBeNull()
    expect(thinkingRoute('#/training/woodpecker')).toEqual({ kind: 'woodpecker', set: null })
    expect(thinkingRoute('#/training/woodpecker/middlegame')).toEqual({ kind: 'woodpecker', set: 'middlegame' })
    expect(thinkingRoute('#/training/woodpecker/endgame')).toBeNull()
    expect(thinkingRoute('#/training/woodpecker/')).toBeNull()
  })

  it('shows saved progress on each dashboard card', async () => {
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)
      if (url === '/api/training/guided-game/games') {
        return response({ ratings: { lowest: 400, highest: 3200, standard: 1500 }, games: [] })
      }
      if (url === '/api/training/bot-games') return response(botHome())
      if (url === '/api/training/puzzles/tactics') {
        const size = (tactic: string, first: string, puzzles: number) =>
          ({ tactic, first, second: null, band: '1500-1700', low: 1500, high: 1700, puzzles })
        return response({ sizes: [size('fork', 'knight', 6), size('fork', 'queen', 6), size('pin', 'rook', 40), size('skewer', 'rook', 9)] })
      }
      if (url === '/api/training/woodpecker') {
        return response({
          low: 1400, high: 1450, library: 'ready', kinds: ['mixed', 'middlegame', 'opening']
            .map((kind) => ({ kind, current: null, earlier: [] })),
        })
      }
      throw new Error(`Unexpected request: ${url}`)
    })))
    renderWithRouter(<ThinkingPractice connectionState="connected" route={{ kind: 'home' }} onSessionFailure={vi.fn()} />)

    const card = (title: string) => screen.getByRole('heading', { name: title }).closest('li')!
    expect(await within(card('Explorer')).findByText('No saved games yet')).toBeInTheDocument()
    expect(await within(card('Play against Stockfish')).findByText('Highest rating beaten: 1200 (estimated)')).toBeInTheDocument()
    expect(await within(card('Tactical recognition')).findByText('2 tactics to practise')).toBeInTheDocument()
    expect(await within(card('Woodpecker')).findByText('No set started yet')).toBeInTheDocument()
  })

  it('loads no progress while the account cannot be read, without asking for Lichess', async () => {
    const requests: string[] = []
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => {
      requests.push(requestUrl(input))
      return response({})
    })))
    renderWithRouter(<ThinkingPractice connectionState="unavailable" route={{ kind: 'home' }} onSessionFailure={vi.fn()} />)

    expect(screen.getAllByText('Could not be loaded')).toHaveLength(4)
    expect(screen.queryByText(/Connect Lichess/)).not.toBeInTheDocument()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(requests).toEqual([])
  })

  it('waits while the account opens', () => {
    vi.stubGlobal('fetch', vi.fn(() => settle(() => response({}))))
    renderWithRouter(<ThinkingPractice connectionState="checking" route={{ kind: 'home' }} onSessionFailure={vi.fn()} />)

    expect(screen.queryByText('Could not be loaded')).not.toBeInTheDocument()
    expect(screen.getAllByText('Loading…')).toHaveLength(4)
  })

  it('reports a lost session from a dashboard card and says the progress could not be loaded', async () => {
    const onSessionFailure = vi.fn()
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)
      if (url === '/api/training/woodpecker') {
        return response({ code: 'not_connected' }, 401)
      }
      return response({}, 500)
    })))
    renderWithRouter(<ThinkingPractice connectionState="connected" route={{ kind: 'home' }} onSessionFailure={onSessionFailure} />)

    const woodpecker = screen.getByRole('heading', { name: 'Woodpecker' }).closest('li')!
    expect(await within(woodpecker).findByText('Could not be loaded')).toBeInTheDocument()
    expect(onSessionFailure).toHaveBeenCalledWith('not_connected')
  })

  it('is the Practice dashboard: one card per destination, with no heading or introduction', () => {
    vi.stubGlobal('fetch', vi.fn(() => settle(() => response({}))))
    renderWithRouter(<ThinkingPractice connectionState="connected" route={{ kind: 'home' }} onSessionFailure={vi.fn()} />)

    // The page title, "Practice Dashboard", is the only visible heading above the cards; the one
    // second-level heading is hidden, for screen readers, so the outline does not skip a level.
    expect(screen.getByRole('heading', { level: 2 })).toHaveClass(/visuallyHidden/)
    expect(screen.queryByRole('heading', { name: 'Thinking Practice' })).not.toBeInTheDocument()
    expect(screen.queryByText(/Nothing here is timed/)).not.toBeInTheDocument()
    // The cards sit two by two.
    expect(screen.getByRole('list', { name: 'Practice destinations' })).toHaveAttribute('data-columns', '2')
    const cards = within(screen.getByRole('list', { name: 'Practice destinations' })).getAllByRole('listitem')
    expect(cards.map((card) => within(card).getByRole('heading').textContent))
      .toEqual(['Explorer', 'Play against Stockfish', 'Tactical recognition', 'Woodpecker'])
    // Every card ends in the same action.
    for (const card of cards) expect(within(card).getByRole('link')).toHaveTextContent(/^Open$/)
    expect(screen.getByRole('link', { name: 'Open Tactical recognition' }))
      .toHaveAttribute('href', '#/training/tactical-recognition')
    expect(screen.getByRole('link', { name: 'Open Woodpecker' }))
      .toHaveAttribute('href', '#/training/woodpecker')
    expect(screen.getByRole('link', { name: 'Open Explorer' }))
      .toHaveAttribute('href', '#/training/explorer')
    expect(screen.getByRole('link', { name: 'Open Play against Stockfish' }))
      .toHaveAttribute('href', '#/training/thinking/play')
    expect(screen.queryByText('Planned')).not.toBeInTheDocument()
  })
})

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function botHome() {
  return {
    game: null,
    ratings: [
      { rating: 1200, wins: 6, draws: 0, losses: 1, streak: 0, beaten: true },
      { rating: 1500, wins: 1, draws: 0, losses: 0, streak: 1, beaten: false },
    ],
    repertoires: [],
    choices: {
      lowestRating: 400, fullStrength: 3200, ratingStep: 50, lowestMeasuredRating: 1350, standardRating: 1500,
      minutes: [3, 5, 10, 15, 30, 60], standardMinutes: 10, winsToBeat: 5, maxOpenings: 50,
    },
  }
}
