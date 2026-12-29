import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '../../test/render'
import { App } from '../../app/App'
import { formatVariation, moveLabel } from './reviewText'
import { openingAt, type NamedOpening } from './reviewData'
import { requestBody, requestUrl, settle } from '../../test/fetchStub'

const GAME_ID = 'game0001'
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const PLIES = [
  ['white', 'e4', 'e2e4', 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'],
  ['black', 'e5', 'e7e5', 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'],
  ['white', 'Bc4', 'f1c4', 'rnbqkbnr/pppp1ppp/8/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR b KQkq - 1 2'],
  ['black', 'Nc6', 'b8c6', 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR w KQkq - 2 3'],
  ['white', 'Qh5', 'd1h5', 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3'],
  ['black', 'Nf6', 'g8f6', 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4'],
  ['white', 'Qxf7#', 'h5f7', 'r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4'],
] as const

type Review = ReturnType<typeof review>

const OPENINGS: NamedOpening[] = [
  { ply: 1, eco: 'C20', name: "King's Pawn Game" },
  { ply: 3, eco: 'C23', name: "Bishop's Opening" },
]

async function openingPanel() {
  const heading = await screen.findByRole('heading', { level: 3, name: 'Opening' })
  return heading.parentElement as HTMLElement
}

function card(analyzed: { my: boolean; opponent: boolean }, overrides: Record<string, unknown> = {}) {
  const version = (id: number) => ({
    id,
    completedAt: '2026-11-14T12:02:00Z',
    currentProfile: true,
    moves: 3,
    inaccuracies: 0,
    mistakes: 0,
    blunders: 1,
  })
  return {
    id: GAME_ID,
    source: 'lichess',
    playedAt: '2026-11-13T10:00:00Z',
    result: 'loss',
    ownerColor: 'black',
    ownerRating: 1300,
    ownerRatingChange: -6,
    opponent: { type: 'human', name: 'LondonSystemEnthusiastWithAVeryLongName', rating: 1340, title: null, aiLevel: null },
    speed: 'rapid',
    rated: true,
    variant: 'standard',
    timeControl: { initialSeconds: 600, incrementSeconds: 0, daysPerTurn: null, label: '10+0' },
    opening: { eco: 'C23', name: "Bishop's Opening" },
    moves: 34,
    analysis: {
      eligible: true,
      status: analyzed.my || analyzed.opponent ? 'analyzed' : 'not_analyzed',
      myMoves: analyzed.my ? version(12) : null,
      opponentMoves: analyzed.opponent ? version(13) : null,
      puzzlesSolved: false,
    },
    ...overrides,
  }
}

function line(move: string, moveSan: string, score: { cp?: number; mate?: number }, pv: string[], pvSan: string[]) {
  return {
    move,
    moveSan,
    cp: score.cp ?? null,
    mate: score.mate ?? null,
    win: 100,
    draw: 600,
    loss: 300,
    pv,
    pvSan,
  }
}

function judged(ply: number, label: string, overrides: Record<string, unknown> = {}) {
  const [, san, uci] = PLIES[ply - 1]
  return {
    ply,
    san,
    uci,
    fenBefore: ply === 1 ? START : PLIES[ply - 2][3],
    phase: 'opening',
    pass: 'quick',
    label,
    mateEvent: 'none',
    playedBest: label === 'none',
    bestMove: uci,
    bestMoveSan: san,
    expectedBefore: 1000,
    expectedAfter: 1000,
    loss: 0,
    afterTerminal: 'none',
    before: [line(uci, san, { cp: 20 }, [uci], [san])],
    after: [line('g1f3', 'Nf3', { cp: -20 }, ['g1f3'], ['Nf3'])],
    tactics: [],
    ...overrides,
  }
}

function phaseStatistics(moves: number, blunders: number) {
  return { moves, inaccuracies: 0, mistakes: 0, blunders, averageLoss: blunders * 40, averageCentipawnLoss: blunders * 1000 / Math.max(moves, 1) }
}

function review(options: { my?: boolean; opponent?: boolean } = {}) {
  const my = options.my ?? true
  const opponent = options.opponent ?? false
  return {
    game: card({ my, opponent }),
    initialFen: START,
    plies: PLIES.map(([color, san, uci, fen], index) => ({ ply: index + 1, color, san, uci, fen })),
    openings: [] as { ply: number; eco: string; name: string }[],
    phases: { source: 'inferred', middlegameStart: 20, endgameStart: null },
    lowClocks: [] as { ply: number; secondsLeft: number }[],
    myMoves: my ? { id: 12, completedAt: '2026-11-14T12:02:00Z', currentProfile: true } : null,
    opponentMoves: opponent ? { id: 13, completedAt: '2026-11-14T12:03:00Z', currentProfile: true } : null,
    selected: my
      ? {
          side: 'my_moves',
          versionId: 12,
          analyzedColor: 'black',
          engineName: 'Stockfish 18',
          quickNodes: 800000,
          deepNodes: 4000000,
          completedAt: '2026-11-14T12:02:00Z',
          currentProfile: true,
          statistics: {
            ...phaseStatistics(3, 1),
            averageLoss: 13.3,
            averageCentipawnLoss: 333.3,
            byPhase: {
              opening: { ...phaseStatistics(3, 1), averageLoss: 13.3, averageCentipawnLoss: 333.3 },
              middlegame: phaseStatistics(0, 0),
              endgame: phaseStatistics(0, 0),
            },
          },
          evaluations: [1, 2, 3, 4, 5, 6, 7].map((index) => ({
            index,
            whiteExpected: index >= 6 ? 2000 : 1000,
            whiteCp: index === 7 ? null : index === 6 ? null : 20,
            whiteMate: index === 6 ? 1 : null,
          })),
          moves: [
            judged(2, 'none'),
            judged(4, 'none'),
            judged(6, 'blunder', {
              pass: 'deep',
              mateEvent: 'allowed_mate',
              playedBest: false,
              bestMove: 'd8e7',
              bestMoveSan: 'Qe7',
              expectedBefore: 900,
              expectedAfter: 0,
              loss: 900,
              before: [line('d8e7', 'Qe7', { cp: -40 }, ['d8e7', 'g1f3', 'g8f6'], ['Qe7', 'Nf3', 'Nf6'])],
              after: [line('h5f7', 'Qxf7#', { mate: 1 }, ['h5f7'], ['Qxf7#'])],
              tactics: [{ theme: 'allowed_mate', kind: 'allowed', piece: null, square: null, targets: [], lineIndex: null }],
            }),
          ],
        }
      : null,
  }
}

describe('Game review', () => {
  let reviews: Record<string, { status: number; body: unknown }>
  let requests: { url: string; init?: RequestInit }[]
  let startResponse: { status: number; body: unknown }
  let leftTheory: Response[]
  let extras: Record<string, unknown>
  let noteStatus: number
  let holdNotes: Promise<void> | null
  let deleteStatus: number

  beforeEach(() => {
    leftTheory = []
    extras = { '/notes': { notes: [] }, '/repertoire-check': { departure: null }, '/puzzles': { puzzles: [] } }
    noteStatus = 204
    holdNotes = null
    deleteStatus = 204
    window.history.replaceState(null, '', `/#/games/lichess/${GAME_ID}`)
    requests = []
    reviews = { '': { status: 200, body: review() } }
    startResponse = {
      status: 202,
      body: {
        job: {
          gameId: GAME_ID,
          source: 'lichess',
          perspective: 'opponent_moves',
          state: 'running',
          pass: 'starting',
          judged: 0,
          total: 0,
          failure: null,
          startedAt: '2026-11-14T12:00:00Z',
          finishedAt: null,
          versionIds: [],
        },
      },
    }
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
      const url = requestUrl(input)
      requests.push({ url, init })
      if (url === '/api/health') return json(200, { status: 'ok' })
      if (url === '/api/lichess/session') return json(200, connectedSession())
      if (url === '/api/analysis') return json(200, { job: null })
      if (url === `/api/games/lichess/${GAME_ID}/analyses`) return json(startResponse.status, startResponse.body)
      if (url === `/api/games/lichess/${GAME_ID}/left-theory`) {
        const next = leftTheory.shift()
        if (next) return next
      }
      const prefix = `/api/games/lichess/${GAME_ID}/review`
      if (url.startsWith(prefix)) {
        const response = reviews[url.slice(prefix.length)]
        if (response) return json(response.status, response.body)
      }
      if (url.startsWith('/api/games?')) {
        return json(200, { total: 1, offset: 0, limit: 50, games: [card({ my: true, opponent: false })] })
      }
      if (url.startsWith(`/api/games/lichess/${GAME_ID}/notes/`)) {
        const answer = () => json(noteStatus, {})
        return holdNotes === null ? answer() : holdNotes.then(answer)
      }
      if (url === `/api/games/lichess/${GAME_ID}` && init?.method === 'DELETE') {
        return json(deleteStatus, deleteStatus === 409 ? { error: 'analysis_busy' } : {})
      }
      // The view's side reads: notes, the repertoire comparison, and the game's puzzles.
      const extra = Object.entries(extras).find(([suffix]) => url.endsWith(suffix))
      if (extra !== undefined) return json(200, extra[1])
      throw new Error(`Unexpected request: ${url}`)
    })))
  })

  afterEach(() => vi.unstubAllGlobals())

  it('opens a chess.com game by its site and ID', async () => {
    const chessComReview = { ...review(), game: card({ my: true, opponent: false }, { id: '145200000001', source: 'chesscom' }) }
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
      const url = requestUrl(input)
      requests.push({ url, init })
      if (url === '/api/health') return json(200, { status: 'ok' })
      if (url === '/api/lichess/session') return json(200, connectedSession())
      if (url === '/api/analysis') return json(200, { job: null })
      if (url === '/api/games/chesscom/145200000001/review') return json(200, chessComReview)
      throw new Error(`Unexpected request: ${url}`)
    })))
    window.history.replaceState(null, '', '/#/games/chesscom/145200000001')
    render(<App />)

    expect(await screen.findByRole('heading', { level: 1, name: 'Game Review' })).toBeInTheDocument()
    expect(await screen.findByText('LondonSystemEnthusiastWithAVeryLongName', { exact: false }))
      .toBeInTheDocument()
    expect(requests.some((request) => request.url === '/api/games/chesscom/145200000001/review')).toBe(true)
    expect(requests.some((request) => request.url.includes('/lichess/145200000001'))).toBe(false)
  })

  it('shows an imported game by its players and colors, under Imported', async () => {
    const id = 'a1b2c3d4e5f6g7h8'
    const base = review()
    const imported = {
      ...base,
      openings: OPENINGS,
      game: card({ my: true, opponent: false }, { id, source: 'import', ownerColor: 'white', opening: null }),
      selected: base.selected === null ? null : { ...base.selected, analyzedColor: 'white' },
    }
    let gone = false
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
      const url = requestUrl(input)
      requests.push({ url, init })
      if (url === '/api/health') return json(200, { status: 'ok' })
      if (url === '/api/lichess/session') return json(200, connectedSession())
      if (url === '/api/analysis') return json(200, { job: null })
      if (url === `/api/games/import/${id}/review`) return json(200, imported)
      if (url === `/api/imports/games/${id}`) {
        return json(200, { importId: 7, importTitle: 'My book', game: {
          gameId: id, white: 'Morphy', black: 'Duke', whiteRating: 2600, blackRating: null, event: 'Opera',
          playedOn: '1858', result: '0-1', moves: 4 } })
      }
      if (url === `/api/games/import/${id}` && init?.method === 'DELETE') {
        gone = true
        return new Response(null, { status: 204 })
      }
      if (url === '/api/imports/7') return json(gone ? 404 : 200, { error: 'import_not_found' })
      if (url === '/api/imports') return json(200, { imports: [] })
      if (url.endsWith('/puzzles')) return json(200, { puzzles: [] })
      throw new Error(`Unexpected request: ${url}`)
    })))
    window.history.replaceState(null, '', `/#/games/import/${id}`)
    render(<App />)

    expect(await screen.findByRole('link', { name: 'Back to My book' })).toHaveAttribute('href', '#/imported/7')
    expect(screen.getByRole('link', { name: 'Imported' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByText('Morphy (2600)')).toBeInTheDocument()
    expect(screen.getByText('0-1')).toBeInTheDocument()
    expect(screen.getByText('1858 · Opera')).toBeInTheDocument()
    expect(screen.getByText('C23 · Bishop\'s Opening')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'White' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: 'Analyze Black' })).toBeInTheDocument()
    expect(screen.queryByText(/^You \(|Your opponent|My Moves|Opponent Moves|Your repertoire/)).not.toBeInTheDocument()
    // Notes and repertoires are the owner's own; this game has no side of theirs.
    expect(requests.some(({ url }) => url.endsWith('/notes') || url.endsWith('/repertoire-check'))).toBe(false)

    // Its last game takes the import with it, so the way back is the page itself.
    fireEvent.click(screen.getByRole('button', { name: 'Delete this game' }))
    expect(screen.getByText(/It cannot be restored/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Delete game' }))
    await waitFor(() => expect(window.location.hash).toBe('#/imported'))
  })

  it('opens from its card in Games and shows the game, statistics, and findings', async () => {
    window.history.replaceState(null, '', '/#/games/all')
    render(<App />)
    const link = await screen.findByRole('link', {
      name: 'Open game against LondonSystemEnthusiastWithAVeryLongName',
    })
    expect(link).toHaveAttribute('href', `#/games/lichess/${GAME_ID}`)
    window.history.replaceState(null, '', `/#/games/lichess/${GAME_ID}`)
    fireEvent(window, new PopStateEvent('popstate'))

    expect(await screen.findByRole('heading', { level: 1, name: 'Game Review' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Games' })).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('link', { name: 'Back to Games' })).toHaveAttribute('href', '#/games')
    expect(await screen.findByText('C23 · Bishop\'s Opening')).toBeInTheDocument()
    expect(screen.getByText('Loss', { selector: 'p' })).toBeInTheDocument()

    const analysisRegion = screen.getByRole('region', { name: 'Analysis' })
    expect(within(analysisRegion).getByRole('tab', { name: 'My Moves' })).toHaveAttribute('aria-selected', 'true')
    expect(within(analysisRegion).getByText('Blunders', { selector: 'dt' }).nextSibling).toHaveTextContent('1')
    expect(within(analysisRegion).getByText('13.3 pts')).toBeInTheDocument()
    expect(within(analysisRegion).getByText('Average centipawn loss', { selector: 'dt' }).nextSibling)
      .toHaveTextContent('333.3')
    expect(within(analysisRegion).getByRole('table', { name: 'By phase (inferred)' })).toBeInTheDocument()

    const views = within(analysisRegion).getAllByRole('button', { name: /^View mistake/ })
    expect(views).toHaveLength(1)
    const findings = views.map((view) => view.closest('li') as HTMLElement)
    expect(findings[0]).toHaveTextContent('Blunder')
    expect(findings[0]).toHaveTextContent('3… Nf6')
    expect(findings[0]).toHaveTextContent('Allowed a forced mate.')
    expect(findings[0]).toHaveTextContent('45% → 0%')
    expect(findings[0]).toHaveTextContent('45.0 pts')
    expect(findings[0]).toHaveTextContent('+0.4 → #1')

    expect(screen.getByRole('button', { name: '3… Nf6, Blunder' })).toBeInTheDocument()
  })

  it('leads back to the list the game was opened from, with its filters', async () => {
    window.history.replaceState(null, '', '/#/games/lichess')
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: 'Filter' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Result' }), { target: { value: 'loss' } })
    await screen.findByText('1 matching game')
    fireEvent.click(screen.getByRole('link', { name: /^Open game against/ }))

    fireEvent.click(await screen.findByRole('link', { name: 'Back to Lichess Games' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Lichess Games' })).toBeInTheDocument()
    expect(await screen.findByText('1 matching game')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Filter 1 on' })).toBeInTheDocument()
    expect(requests.filter((request) => request.url.startsWith('/api/games?')).at(-1)?.url)
      .toBe('/api/games?offset=0&limit=50&source=lichess&result=loss')
  })

  it('opens an Own Puzzle source link at its move in My Moves with the finding in view', async () => {
    reviews['?side=my_moves'] = { status: 200, body: review() }
    window.history.replaceState(null, '', `/#/games/lichess/${GAME_ID}/ply/6`)
    render(<App />)

    expect(await screen.findByRole('img', {
      name: /Position after your blunder 3… Nf6\. Best was 3… Qe7\./,
    })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'View mistake 3… Nf6' })).toHaveAttribute('aria-pressed', 'true')
    expect(requests.some((request) => request.url === `/api/games/lichess/${GAME_ID}/review?side=my_moves`))
      .toBe(true)
    expect(screen.getByRole('link', { name: 'Games' })).toHaveAttribute('aria-current', 'true')
  })

  it('opens a ply link without a finding at that position, and refuses a ply past the limit', async () => {
    reviews['?side=my_moves'] = { status: 200, body: review() }
    window.history.replaceState(null, '', `/#/games/lichess/${GAME_ID}/ply/3`)
    const { unmount } = render(<App />)
    expect(await screen.findByRole('img', { name: /Position after 2\. Bc4\./ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'View mistake 3… Nf6' })).toHaveAttribute('aria-pressed', 'false')
    unmount()

    window.history.replaceState(null, '', `/#/games/lichess/${GAME_ID}/ply/1201`)
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument()
  })

  it('shows the mistake first, then the best move and the reply as playable engine lines', async () => {
    const { container } = render(<App />)
    const view = await screen.findByRole('button', { name: 'View mistake 3… Nf6' })
    fireEvent.click(view)

    // The board shows the mistake itself: the position after it, with the played move marked.
    expect(view).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('img', {
      name: /Position after your blunder 3… Nf6\. Best was 3… Qe7\. Black at the bottom\./,
    })).toBeInTheDocument()
    expect(container.querySelector('[data-square="g8"]')).toHaveAttribute('data-marked', 'true')
    expect(container.querySelector('[data-square="f6"]')).toHaveAttribute('data-marked', 'true')
    expect(container.querySelector('[data-testid="best-move-arrow"]')).toBeNull()
    expect(screen.getByText(/You played/)).toHaveTextContent('You played 3… Nf6 · Blunder · 45.0 pts lost')

    // The best move is a button that plays it on the board.
    fireEvent.click(screen.getByRole('button', { name: 'Show Best Move: 3… Qe7' }))
    expect(screen.getByText('Best line', { selector: 'strong' }).closest('[role="status"]'))
      .toHaveTextContent('Best line · engine line, not played in the game')
    expect(screen.getByRole('img', { name: /Engine line, not played in the game: 3… Qe7\./ })).toBeInTheDocument()
    expect(container.querySelector('[data-square="d8"]')).toHaveAttribute('data-marked', 'true')
    expect(container.querySelector('[data-square="e7"] span')).toHaveTextContent('\u265B')
    // The bar shows the line's evaluation: +0.4 for White, 60% for White from WDL 100/600/300 for Black.
    expect(screen.getByTestId('evaluation-bar')).toHaveAccessibleName(
      'Evaluation bar: +0.4 for White, White\'s expected score 60 percent.',
    )

    // The line can be stepped through with the buttons, its moves, and the keyboard.
    fireEvent.click(screen.getByRole('button', { name: 'Next line move' }))
    expect(screen.getByRole('img', { name: /Engine line, not played in the game: 3… Qe7 4\. Nf3\./ })).toBeInTheDocument()
    fireEvent.keyDown(screen.getByLabelText(/Board navigation/), { key: 'End' })
    expect(screen.getByRole('img', { name: /3… Qe7 4\. Nf3 Nf6\./ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'End of the line' })).toBeDisabled()
    fireEvent.click(within(screen.getByRole('list', { name: 'Best line moves' })).getByRole('button', { name: '3… Qe7' }))
    expect(screen.getByRole('img', { name: /Engine line, not played in the game: 3… Qe7\./ })).toBeInTheDocument()

    // Back to the game returns to the mistake.
    fireEvent.click(screen.getByRole('button', { name: 'Back to the Game' }))
    expect(screen.getByRole('img', { name: /Position after your blunder 3… Nf6\./ })).toBeInTheDocument()

    // The reply line shows why it was a blunder.
    fireEvent.click(screen.getByRole('button', { name: 'Show Their Best Reply' }))
    expect(screen.getByRole('img', { name: /Engine line, not played in the game: 4\. Qxf7#\./ })).toBeInTheDocument()
    expect(container.querySelector('[data-square="f7"] span')).toHaveTextContent('\u265B')

    // Moving in the game leaves the line.
    fireEvent.click(screen.getByRole('button', { name: '1. e4' }))
    expect(screen.queryByText('Back to the Game')).not.toBeInTheDocument()
    expect(screen.getByRole('img', { name: /Position after 1\. e4\./ })).toBeInTheDocument()
  })

  it('plays both lines of a mistake with Show me why, and leaves them for a move of the game', async () => {
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: 'View mistake 3… Nf6' }))
    fireEvent.click(screen.getByRole('button', { name: 'Show me why' }))
    const why = screen.getByRole('region', { name: 'Show me why' })
    expect(within(why).getByRole('heading', { name: 'After the move played' })).toHaveFocus()
    expect(why).toHaveTextContent('You played 3… Nf6.')
    expect(within(why).getByRole('link', { name: 'Read about checkmate on Wikipedia' }))
      .toHaveAttribute('href', 'https://en.wikipedia.org/wiki/Checkmate')
    fireEvent.click(within(why).getByRole('button', { name: 'Next move' }))
    fireEvent.click(within(why).getByRole('button', { name: 'Next move' }))
    expect(within(why).getByRole('img', { name: '4. Qxf7#. Forced checkmate' })).toBeInTheDocument()
    fireEvent.click(within(why).getByRole('button', { name: 'Back to the game' }))
    expect(screen.getByRole('img', { name: /Position after your blunder 3… Nf6\./ })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Show me why' }))
    fireEvent.click(screen.getByRole('button', { name: '1. e4' }))
    expect(screen.queryByRole('region', { name: 'Show me why' })).not.toBeInTheDocument()
    expect(screen.getByRole('img', { name: /Position after 1\. e4\./ })).toBeInTheDocument()
  })

  it('labels proven tactics and answers the three coach questions for the shown mistake', async () => {
    render(<App />)
    const card = (await screen.findByRole('button', { name: 'View mistake 3… Nf6' })).closest('li') as HTMLElement
    expect(within(within(card).getByRole('list', { name: 'Tactic labels' })).getByText('Allowed mate'))
      .toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Coach' })).not.toBeInTheDocument()

    fireEvent.click(within(card).getByRole('button', { name: 'View mistake 3… Nf6' }))
    const coach = screen.getByRole('region', { name: 'Coach' })
    expect(within(coach).getByRole('button', { name: 'Why?' })).toHaveAttribute('aria-pressed', 'true')
    expect(coach).toHaveTextContent(
      '3… Nf6 lowered your expected score from 45% to 0% (45.0 points). The engine preferred 3… Qe7, which keeps it near 45%. It allows a forced mate: 4. Qxf7#.',
    )

    fireEvent.click(within(coach).getByRole('button', { name: 'What was the threat?' }))
    expect(coach).toHaveTextContent('After 3… Nf6, your opponent’s best reply is 4. Qxf7#, a checkmate.')
    expect(coach).toHaveTextContent('Best line instead: 3… Qe7 4. Nf3 Nf6.')

    fireEvent.click(within(coach).getByRole('button', { name: 'What should I train?' }))
    expect(within(coach).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Defensive checks: before moving, list every check the opponent has.',
      'Mate-in-two puzzles (pattern theme: mateIn2).',
    ])

    // Entering an engine line hides the coach; returning shows it again.
    fireEvent.click(screen.getByRole('button', { name: 'Show Best Move: 3… Qe7' }))
    expect(screen.queryByRole('region', { name: 'Coach' })).not.toBeInTheDocument()
  })

  it('opens engine lines from the finding card', async () => {
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: 'Show best move 3… Qe7' }))
    expect(screen.getByRole('img', { name: /Engine line, not played in the game: 3… Qe7\./ })).toBeInTheDocument()
    const card = screen.getByRole('button', { name: 'View mistake 3… Nf6' }).closest('li') as HTMLElement
    const details = card.querySelector('details') as HTMLElement
    expect(details).toHaveAttribute('open')
    fireEvent.click(within(within(card).getByRole('list', { name: 'Best line for 3… Nf6' })).getByRole('button', { name: '4. Nf3' }))
    expect(screen.getByRole('img', { name: /3… Qe7 4\. Nf3\./ })).toBeInTheDocument()
    fireEvent.click(within(within(card).getByRole('list', { name: 'Reply line after 3… Nf6' })).getByRole('button', { name: '4. Qxf7#' }))
    expect(screen.getByRole('img', { name: /Engine line, not played in the game: 4\. Qxf7#\./ })).toBeInTheDocument()
  })

  it('navigates moves with buttons, the move list, and the keyboard, and flips the board', async () => {
    const { container } = render(<App />)
    const board = await screen.findByRole('img', { name: /Starting position\. Black at the bottom\./ })
    expect(container.querySelector('[data-square]')).toHaveAttribute('data-square', 'h1')
    expect(screen.getByRole('button', { name: 'Previous move' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Next move' }))
    expect(screen.getByRole('img', { name: /Position after 1\. e4\./ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '1. e4' })).toHaveAttribute('aria-current', 'step')
    expect(container.querySelector('[data-square="e4"]')).toHaveAttribute('data-marked', 'true')

    const panel = screen.getByLabelText(/Board navigation/)
    fireEvent.keyDown(panel, { key: 'End' })
    expect(screen.getByRole('img', { name: /Position after 4\. Qxf7#\./ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next move' })).toBeDisabled()
    fireEvent.keyDown(panel, { key: 'ArrowLeft' })
    expect(screen.getByRole('img', { name: /Position after your blunder 3… Nf6\. Best was 3… Qe7\./ })).toBeInTheDocument()
    fireEvent.keyDown(panel, { key: 'Home' })
    expect(screen.getByRole('img', { name: /Starting position/ })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '2. Bc4' }))
    expect(screen.getByRole('img', { name: /Position after 2\. Bc4\./ })).toBeInTheDocument()

    // The game ends on White's move, so the last row keeps Black's column with a layout-only cell.
    const lastRow = screen.getByRole('button', { name: '1. e4' }).closest('ol')?.lastElementChild
    expect(lastRow).toHaveTextContent('4.Qxf7#')
    expect(lastRow?.lastElementChild).toHaveAttribute('aria-hidden', 'true')
    expect(lastRow?.lastElementChild).toBeEmptyDOMElement()
    expect(lastRow?.lastElementChild).not.toHaveAttribute('class')

    fireEvent.click(screen.getByRole('button', { name: 'Flip Board' }))
    expect(screen.getByText('White at the bottom')).toBeInTheDocument()
    expect(container.querySelector('[data-square]')).toHaveAttribute('data-square', 'a8')
    expect(board).toBeDefined()
  })

  it('shows an evaluation bar beside the board that follows the shown position', async () => {
    render(<App />)
    const bar = await screen.findByTestId('evaluation-bar')
    // The start position has no evaluation of its own, so the first evaluated position is used.
    expect(bar).toHaveAccessibleName('Evaluation bar: +0.2 for White, White\'s expected score 50 percent.')
    expect(bar).toHaveAttribute('data-orientation', 'black')
    expect(bar.firstElementChild).toHaveStyle({ height: '50%' })

    fireEvent.click(screen.getByRole('button', { name: '3… Nf6, Blunder' }))
    expect(bar).toHaveAccessibleName('Evaluation bar: #1 for White, White\'s expected score 100 percent.')
    expect(bar.firstElementChild).toHaveStyle({ height: '100%' })
    // White is winning and sits at the top when Black is at the bottom.
    expect(within(bar).getByText('#1')).toHaveAttribute('data-position', 'top')

    fireEvent.click(screen.getByRole('button', { name: 'Last position' }))
    expect(within(bar).getByText('1-0')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Flip Board' }))
    expect(bar).toHaveAttribute('data-orientation', 'white')
    expect(within(bar).getByText('1-0')).toHaveAttribute('data-position', 'bottom')
  })

  it('hides the evaluation bar when the side has no analysis', async () => {
    reviews[''] = { status: 200, body: review({ my: false }) }
    render(<App />)
    await screen.findByRole('heading', { name: 'Not analyzed yet' })
    expect(screen.queryByTestId('evaluation-bar')).not.toBeInTheDocument()
  })

  it('disables the unanalyzed side and starts its analysis from the review', async () => {
    render(<App />)
    const opponentTab = await screen.findByRole('tab', { name: /Opponent Moves/ })
    expect(opponentTab).toHaveTextContent('Opponent Moves · Not analyzed')
    expect(opponentTab).toBeDisabled()

    reviews['?side=opponent_moves'] = { status: 200, body: review() }
    fireEvent.click(screen.getByRole('button', { name: 'Analyze Opponent Moves' }))
    await waitFor(() => {
      const start = requests.find((request) => request.url === `/api/games/lichess/${GAME_ID}/analyses`)
      expect(start?.init).toMatchObject({ method: 'POST', body: JSON.stringify({ perspective: 'opponent_moves' }) })
    })
    expect(await screen.findByRole('region', { name: 'Game analysis' })).toBeInTheDocument()
  })

  it('switches to the opponent side when both are analyzed', async () => {
    reviews[''] = { status: 200, body: review({ opponent: true }) }
    const opponentReview: Review = review({ opponent: true })
    if (opponentReview.selected) {
      opponentReview.selected = {
        ...opponentReview.selected,
        side: 'opponent_moves',
        versionId: 13,
        analyzedColor: 'white',
        moves: [],
      }
    }
    reviews['?side=opponent_moves'] = { status: 200, body: opponentReview }
    render(<App />)
    fireEvent.click(await screen.findByRole('tab', { name: 'Opponent Moves' }))
    expect(await screen.findByText('No inaccuracies, mistakes, or blunders in these moves.')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Opponent Moves' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('White at the bottom')).toBeInTheDocument()
  })

  it('names the opponent in the captions of an Opponent Moves finding', async () => {
    // The drive of 2026-12-24 found "your blunder" and "You played" on the opponent's own moves.
    reviews[''] = { status: 200, body: review({ opponent: true }) }
    const opponentReview: Review = review({ opponent: true })
    if (opponentReview.selected) {
      opponentReview.selected = {
        ...opponentReview.selected,
        side: 'opponent_moves',
        versionId: 13,
        analyzedColor: 'white',
        moves: [judged(5, 'blunder', { playedBest: false, bestMove: 'g1f3', bestMoveSan: 'Nf3', loss: 900 })],
      }
    }
    reviews['?side=opponent_moves'] = { status: 200, body: opponentReview }
    render(<App />)
    fireEvent.click(await screen.findByRole('tab', { name: 'Opponent Moves' }))
    fireEvent.click(await screen.findByRole('button', { name: 'View mistake 3. Qh5' }))

    expect(screen.getByRole('img', { name: /Position after your opponent’s blunder 3. Qh5\. Best was 3. Nf3\./ })).toBeInTheDocument()
    expect(screen.getByText(/Your opponent played/)).toHaveTextContent('Your opponent played 3. Qh5 · Blunder · 45.0 pts lost')
    expect(screen.queryByText(/^You played/)).not.toBeInTheDocument()
  })

  it('offers one Analyze button for both sides when the game has not been analyzed', async () => {
    reviews[''] = { status: 200, body: review({ my: false }) }
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Not analyzed yet' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))
    await waitFor(() => {
      const start = requests.find((request) => request.url === `/api/games/lichess/${GAME_ID}/analyses`)
      expect(start?.init).toMatchObject({ method: 'POST', body: JSON.stringify({ perspective: 'both' }) })
    })
    expect(screen.queryByRole('button', { name: /Test mode/ })).not.toBeInTheDocument()
  })

  it('names the opening at the shown move from the bundled table without asking Lichess', async () => {
    reviews[''] = { status: 200, body: { ...review(), openings: OPENINGS } }
    render(<App />)
    const opening = await openingPanel()
    expect(within(opening).getByText('Starting position.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '1. e4' }))
    expect(within(opening).getByText("King's Pawn Game")).toBeInTheDocument()
    expect(within(opening).getByText('C20')).toBeInTheDocument()
    expect(within(opening).queryByText(/Last named position/)).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '2… Nc6' }))
    expect(within(opening).getByText("Bishop's Opening")).toBeInTheDocument()
    expect(within(opening).getByText('Last named position: after 2. Bc4.')).toBeInTheDocument()
    expect(within(opening).getByRole('button', { name: 'Find where theory ended' })).toBeEnabled()
    expect(requests.some((request) => request.url.includes('left-theory') || request.url.includes('/api/explorer'))).toBe(false)
  })

  it('says when the opponent left theory, judges the reply, and shows both on the board', async () => {
    reviews[''] = { status: 200, body: { ...review(), openings: OPENINGS } }
    leftTheory = [json(200, {
      status: 'left_theory',
      database: 'masters',
      ratingGroup: null,
      checkedPlies: 3,
      stale: false,
      move: {
        ply: 3,
        color: 'white',
        byOwner: false,
        san: 'Bc4',
        uci: 'f1c4',
        fenBefore: PLIES[1][3],
        playedGames: 0,
        positionGames: 1800,
        mainMoves: [
          { uci: 'g1f3', san: 'Nf3', games: 1200 },
          { uci: 'b1c3', san: 'Nc3', games: 1 },
        ],
      },
    })]
    const { container } = render(<App />)
    const opening = await openingPanel()

    fireEvent.click(within(opening).getByRole('button', { name: 'Find where theory ended' }))
    const result = await within(opening).findByRole('status')
    const request = requests.find((entry) => entry.url.endsWith('/left-theory'))
    expect(request?.init?.method).toBe('POST')
    expect(result).toHaveTextContent('Your opponent left Masters theory with 2. Bc4. No Masters game has this move there.')
    // The owner's analysis (Black) cannot judge White's move, so the change in expected score is shown.
    expect(result).toHaveTextContent('Stockfish: your expected score went from 50% to 50%.')
    expect(result).toHaveTextContent("Your reply 2… Nc6: Stockfish's best move.")
    expect(within(result).getByText('Main Masters moves instead of 2. Bc4')).toBeInTheDocument()
    expect(within(result).getByRole('link', { name: 'Open in the explorer' }))
      .toHaveAttribute('href', '#/training/explorer/line/e2e4,e7e5')
    expect(within(result).queryByRole('link', { name: 'Study this variation' })).not.toBeInTheDocument()

    // The move list marks the move that left theory.
    expect(screen.getByRole('button', { name: '2. Bc4, left theory' })).toBeInTheDocument()
    expect(screen.getByText('Left theory')).toBeInTheDocument()

    fireEvent.click(within(result).getByRole('button', { name: 'Show Nc3 on the board' }))
    expect(screen.getByRole('img', {
      name: /Before 2\. Bc4\. Marked squares: 2\. Bc4, played in the game\. Arrow: Nc3, a main Masters move\./,
    })).toBeInTheDocument()
    expect(container.querySelector('[data-square="f1"]')).toHaveAttribute('data-marked', 'true')
    expect(container.querySelector('[data-square="c4"]')).toHaveAttribute('data-marked', 'true')
    expect(screen.getByTestId('best-move-arrow')).toBeInTheDocument()
    expect(screen.getByLabelText(/Board navigation/)).toHaveFocus()

    // The reply is shown played: the knight stands on c6, with the move's squares and arrow.
    expect(within(result).queryByRole('button', { name: "Show Stockfish's reply" })).not.toBeInTheDocument()
    fireEvent.click(within(result).getByRole('button', { name: 'Show your reply' }))
    expect(screen.getByRole('img', {
      name: /After your reply 2… Nc6\. Marked squares and arrow: 2… Nc6, played in the game\./,
    })).toBeInTheDocument()
    expect(container.querySelector('[data-square="b8"]')).toHaveAttribute('data-marked', 'true')
    expect(container.querySelector('[data-square="c6"]')).toHaveAttribute('data-marked', 'true')
    expect(container.querySelector('[data-square="c6"] [data-color="black"]')).toHaveTextContent('♞')
    expect(container.querySelector('[data-square="b8"] [data-color]')).toBeNull()
    expect(screen.getByTestId('best-move-arrow')).toBeInTheDocument()

    // Moving on returns to the normal view of the game.
    fireEvent.click(screen.getByRole('button', { name: 'Next move' }))
    expect(screen.getByRole('img', { name: /Position after 3\. Qh5\./ })).toBeInTheDocument()
    expect(screen.queryByTestId('best-move-arrow')).not.toBeInTheDocument()
  })

  it('shows Stockfish reply when the owner reply was not its best move', async () => {
    leftTheory = [json(200, {
      status: 'left_theory',
      database: 'masters',
      ratingGroup: null,
      checkedPlies: 5,
      stale: false,
      move: {
        ply: 5, color: 'white', byOwner: false, san: 'Qh5', uci: 'd1h5', fenBefore: PLIES[3][3],
        playedGames: 0, positionGames: 900, mainMoves: [],
      },
    })]
    const { container } = render(<App />)
    const opening = await openingPanel()
    fireEvent.click(within(opening).getByRole('button', { name: 'Find where theory ended' }))
    const result = await within(opening).findByRole('status')
    expect(result).toHaveTextContent("Your reply 3… Nf6: a blunder. Stockfish's best move was Qe7.")

    fireEvent.click(within(result).getByRole('button', { name: 'Show your reply' }))
    expect(screen.getByRole('img', { name: /After your reply 3… Nf6\./ })).toBeInTheDocument()
    expect(container.querySelector('[data-square="f6"]')).toHaveAttribute('data-marked', 'true')
    expect(screen.getByTestId('best-move-arrow')).toBeInTheDocument()

    fireEvent.click(within(result).getByRole('button', { name: "Show Stockfish's reply" }))
    expect(screen.getByRole('img', {
      name: /Before your reply 3… Nf6\. Marked squares: 3… Nf6, played in the game\. Arrow: Qe7, Stockfish's best reply\./,
    })).toBeInTheDocument()
    expect(container.querySelector('[data-square="g8"]')).toHaveAttribute('data-marked', 'true')
    expect(screen.getByTestId('best-move-arrow')).toBeInTheDocument()
  })

  it('judges the owner leaving theory and shows the Stockfish move', async () => {
    leftTheory = [json(200, {
      status: 'left_theory',
      database: 'masters',
      ratingGroup: null,
      checkedPlies: 6,
      stale: false,
      move: {
        ply: 6, color: 'black', byOwner: true, san: 'Nf6', uci: 'g8f6', fenBefore: PLIES[4][3],
        playedGames: 1, positionGames: 40, mainMoves: [{ uci: 'g7g6', san: 'g6', games: 35 }],
      },
    })]
    render(<App />)
    const opening = await openingPanel()
    fireEvent.click(within(opening).getByRole('button', { name: 'Find where theory ended' }))
    const result = await within(opening).findByRole('status')

    expect(result).toHaveTextContent('You left Masters theory with 3… Nf6. Only 1 Masters game has this move there.')
    expect(result).toHaveTextContent('Stockfish: a blunder. Its best move was Qe7.')
    expect(within(result).queryByRole('button', { name: 'Show your reply' })).not.toBeInTheDocument()

    fireEvent.click(within(result).getByRole('button', { name: "Show Stockfish's move" }))
    expect(screen.getByRole('img', { name: /Before 3… Nf6\..*Arrow: Qe7, Stockfish's best move\./ })).toBeInTheDocument()
    fireEvent.click(within(result).getByRole('button', { name: 'Show on the board' }))
    expect(screen.getByRole('img', { name: /Arrow: g6, a main Masters move\./ })).toBeInTheDocument()
  })

  it('asks for an analysis when none can judge, and notes an unlisted move and a saved answer', async () => {
    reviews[''] = { status: 200, body: review({ my: false }) }
    leftTheory = [json(200, {
      status: 'left_theory',
      database: 'masters',
      ratingGroup: null,
      checkedPlies: 1,
      stale: true,
      move: {
        ply: 1, color: 'white', byOwner: false, san: 'e4', uci: 'e2e4', fenBefore: START, playedGames: null,
        positionGames: 0, mainMoves: [],
      },
    })]
    render(<App />)
    const opening = await openingPanel()
    fireEvent.click(within(opening).getByRole('button', { name: 'Find where theory ended' }))
    const result = await within(opening).findByRole('status')

    expect(result).toHaveTextContent('It is not among the 12 most played Masters moves there.')
    expect(result).toHaveTextContent("Analyze this game to see Stockfish's verdict on this move.")
    expect(result).toHaveTextContent("Analyze this game to see Stockfish's verdict on your reply 1… e5.")
    expect(result).toHaveTextContent('Some answers are saved copies, because Lichess could not be reached.')
    expect(within(result).queryByText(/Main Masters moves/)).not.toBeInTheDocument()
    expect(within(result).getByRole('link', { name: 'Open in the explorer' })).toHaveAttribute('href', '#/training/explorer')
  })

  it('names the Lichess wait after a rate limit, and retries on request', async () => {
    leftTheory = [
      {
        ok: false,
        status: 429,
        headers: new Headers({ 'Retry-After': '30' }),
        json: () => Promise.resolve({ error: 'lichess_rate_limited' }),
      } as Response,
      json(200, { status: 'in_theory', database: 'masters', ratingGroup: null, checkedPlies: 7, stale: false, move: null }),
    ]
    render(<App />)
    const opening = await openingPanel()
    fireEvent.click(within(opening).getByRole('button', { name: 'Find where theory ended' }))

    expect(await within(opening).findByRole('alert'))
      .toHaveTextContent('Lichess is limiting explorer requests. Try again in 30 seconds. The opening name does not need Lichess.')
    fireEvent.click(within(opening).getByRole('button', { name: 'Try again' }))
    expect(await within(opening).findByRole('status'))
      .toHaveTextContent('Every move of this game followed Masters theory: each was played in at least 2 Masters games.')
    expect(requests.filter((entry) => entry.url.endsWith('/left-theory'))).toHaveLength(2)
  })

  it('reports the Lichess explorer as unreachable', async () => {
    leftTheory = [json(503, { error: 'lichess_unavailable' })]
    render(<App />)
    const opening = await openingPanel()
    fireEvent.click(within(opening).getByRole('button', { name: 'Find where theory ended' }))
    expect(await within(opening).findByRole('alert'))
      .toHaveTextContent('The Lichess explorer could not be reached. The opening name does not need Lichess.')
  })

  it('names Lichess games at the owner rating as the source when they were asked', async () => {
    leftTheory = [json(200, {
      status: 'left_theory', database: 'lichess', ratingGroup: 1200, checkedPlies: 3, stale: false,
      move: {
        ply: 3, color: 'white', byOwner: false, san: 'Bc4', uci: 'f1c4', fenBefore: PLIES[1][3], playedGames: 90,
        positionGames: 12000, mainMoves: [{ uci: 'g1f3', san: 'Nf3', games: 9000 }],
      },
    })]
    render(<App />)
    const opening = await openingPanel()
    fireEvent.click(within(opening).getByRole('button', { name: 'Find where theory ended' }))
    const result = await within(opening).findByRole('status')
    expect(result).toHaveTextContent('Your opponent left known theory with 2. Bc4.')
    expect(result).toHaveTextContent('90 of 12,000 Lichess games rated 1200 and up near your rating have this move there.')
    expect(within(result).getByText('Main moves at your rating instead of 2. Bc4')).toBeInTheDocument()
  })

  it('marks where the game left a repertoire, without asking Lichess', async () => {
    extras['/repertoire-check'] = {
      departure: { repertoireId: 2, name: 'Open Games', lineEnded: false, ply: 4, byOwner: true, san: 'Nc6', prepared: ['Nf6'] },
    }
    render(<App />)
    const opening = await openingPanel()
    expect(await within(opening).findByText('Your repertoire Open Games: you left it with 2… Nc6. You prepared Nf6.'))
      .toBeInTheDocument()
    expect(screen.getByText('Left your repertoire')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '2… Nc6, left your repertoire' })).toBeInTheDocument()
  })

  it('shows the opponent moves beside mine, with the evaluation and best move of each', async () => {
    reviews[''] = { status: 200, body: review({ opponent: true }) }
    const opponentReview: Review = review({ opponent: true })
    if (opponentReview.selected) {
      opponentReview.selected = {
        ...opponentReview.selected, side: 'opponent_moves', versionId: 13, analyzedColor: 'white',
        moves: [judged(1, 'none', { playedBest: false, bestMove: 'd2d4', bestMoveSan: 'd4', before: [line('d2d4', 'd4', { cp: 30 }, ['d2d4'], ['d4'])] })],
      }
    }
    reviews['?side=opponent_moves'] = { status: 200, body: opponentReview }
    render(<App />)
    await screen.findByRole('tab', { name: 'My Moves', selected: true })
    fireEvent.click(await screen.findByRole('button', { name: '1. e4' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Show Best Move: 1. d4' }))
    expect(screen.getByRole('img', { name: /Engine line, not played in the game: 1\. d4\./ })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'My Moves' })).toHaveAttribute('aria-selected', 'true')

    fireEvent.click(screen.getByRole('button', { name: 'Back to the Game' }))
    fireEvent.click(screen.getByRole('button', { name: '1… e5' }))
    expect(screen.getByText(/this was its best move/)).toBeInTheDocument()
  })

  it('asks the review questions at my mistake, flags time pressure, and counts the causes', async () => {
    reviews[''] = { status: 200, body: { ...review(), lowClocks: [{ ply: 6, secondsLeft: 24 }] } }
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: '3… Nf6, Blunder, in time pressure' }))
    expect(screen.getAllByText('Time pressure: 24 seconds left when this move began.')).toHaveLength(2)

    const questions = await screen.findByRole('region', { name: 'Questions about 3… Nf6' })
    fireEvent.click(within(questions).getByRole('button', { name: 'Did not see the threat' }))
    expect(await within(questions).findByText('Saved.')).toBeInTheDocument()
    const takeaway = within(questions).getByRole('textbox', { name: 'Is there a takeaway?' })
    fireEvent.change(takeaway, { target: { value: 'Look at f7 first.' } })
    fireEvent.blur(takeaway)
    await waitFor(() => expect(requests.filter((request) => request.init?.method === 'PUT').map((request) => [
      request.url, requestBody(request.init),
    ])).toEqual([
      [`/api/games/lichess/${GAME_ID}/notes/6`, JSON.stringify({ whyPlayed: '', whyBad: '', whyBetter: '', takeaway: '', causes: ['missed_threat'] })],
      [`/api/games/lichess/${GAME_ID}/notes/6`, JSON.stringify({ whyPlayed: '', whyBad: '', whyBetter: '', takeaway: 'Look at f7 first.', causes: ['missed_threat'] })],
    ]))
    expect(await screen.findByRole('region', { name: 'Most common causes' })).toHaveTextContent('Did not see the threat 1 move')

    // The answers are still there after stepping away and back; the opponent's moves have no questions.
    fireEvent.click(screen.getByRole('button', { name: '3. Qh5' }))
    expect(screen.queryByRole('region', { name: /Questions about/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^3… Nf6, Blunder/ }))
    expect(await screen.findByRole('textbox', { name: 'Is there a takeaway?' })).toHaveValue('Look at f7 first.')
  })

  it('keeps a failed answer and sends it again on request, and saves one still being written', async () => {
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: '3… Nf6, Blunder' }))
    noteStatus = 503
    const why = await screen.findByRole('textbox', { name: 'Why did I make this move?' })
    fireEvent.change(why, { target: { value: 'Developing' } })
    fireEvent.blur(why)
    expect(await screen.findByText(/Not saved\./)).toBeInTheDocument()
    noteStatus = 204
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Saved.')).toBeInTheDocument()

    fireEvent.change(why, { target: { value: 'Developing a piece' } })
    fireEvent.click(screen.getByRole('button', { name: '1. e4' }))
    await waitFor(() => expect(requestBody(requests.filter((request) => request.init?.method === 'PUT').at(-1)?.init))
      .toContain('Developing a piece'))
  })

  it('shows an answer still being saved when the owner comes back to its move', async () => {
    let release = () => {}
    holdNotes = new Promise((resolve) => { release = resolve })
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: '3… Nf6, Blunder' }))
    fireEvent.change(await screen.findByRole('textbox', { name: 'Is there a takeaway?' }), { target: { value: 'Guard f7.' } })
    fireEvent.click(screen.getByRole('button', { name: '1. e4' }))
    await waitFor(() => expect(requests.some((request) => request.init?.method === 'PUT')).toBe(true))
    fireEvent.click(screen.getByRole('button', { name: '3… Nf6, Blunder' }))
    expect(await screen.findByRole('textbox', { name: 'Is there a takeaway?' })).toHaveValue('Guard f7.')
    release()
  })

  it.each([
    { browserStandsIn: false, offered: true },
    { browserStandsIn: true, offered: false },
  ])('offers to redo a review by the built-in Stockfish once the Mac has one: $offered', async ({ browserStandsIn, offered }) => {
    const base = review({ opponent: true })
    reviews[''] = { status: 200, body: { ...base, myMoves: { ...base.myMoves, browserMade: true } } }
    reviews['?side=opponent_moves'] = { status: 200, body: base }
    extras['/api/engine'] = { state: browserStandsIn ? 'not_installed' : 'ready', path: null, engineName: null, browserStandsIn, profile: null }
    render(<App />)

    expect(await screen.findByText(/Made by the smaller built-in Stockfish/)).toBeInTheDocument()
    await waitFor(() => expect(requests.some((request) => request.url === '/api/engine')).toBe(true))
    if (!offered) {
      expect(screen.queryByRole('button', { name: /again$/ })).not.toBeInTheDocument()
      return
    }
    fireEvent.click(await screen.findByRole('button', { name: /^Analyze .* again$/ }))
    await waitFor(() => {
      const start = requests.find((request) => request.url.endsWith('/analyses'))
      expect(start?.init?.body).toBe(JSON.stringify({ perspective: 'my_moves' }))
    })
  })

  it('opens Test mode once the game has puzzles, and leaves it again', async () => {
    extras['/puzzles'] = { puzzles: [{ id: 5, ply: 6, list: null }] }
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: 'Test mode: 1 puzzle' }))
    expect(screen.getByRole('region', { name: 'Test mode' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Leave Test mode' }))
    expect(screen.getByRole('region', { name: 'Analysis' })).toBeInTheDocument()
  })

  it('deletes the game after a confirmation and goes back to its list', async () => {
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: /^Delete game against/ }))
    expect(screen.getByRole('button', { name: 'Keep game' })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'Keep game' }))
    expect(requests.some((request) => request.init?.method === 'DELETE')).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: /^Delete game against/ }))
    deleteStatus = 409
    fireEvent.click(screen.getByRole('button', { name: 'Delete game' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('This game is being analyzed.')

    deleteStatus = 204
    fireEvent.click(screen.getByRole('button', { name: /^Delete game against/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete game' }))
    await waitFor(() => expect(window.location.hash).toBe('#/games'))
    expect(requests.filter((request) => request.init?.method === 'DELETE').map((request) => request.url))
      .toEqual([`/api/games/lichess/${GAME_ID}`, `/api/games/lichess/${GAME_ID}`])
  })

  it('explains that catalog-only games have no moves to replay', async () => {
    reviews[''] = {
      status: 200,
      body: {
        ...review({ my: false }),
        game: card({ my: false, opponent: false }, {
          variant: 'chess960',
          analysis: { eligible: false, status: 'unsupported_variant', myMoves: null, opponentMoves: null },
        }),
        plies: [],
        phases: null,
      },
    }
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Moves are not available for this game' }))
      .toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Analyze My Moves' })).not.toBeInTheDocument()
  })

  it('reports a missing game without a retry', async () => {
    reviews[''] = { status: 404, body: { error: 'game_not_found' } }
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'This game is not stored' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })

  it('recovers from an unavailable review with Retry', async () => {
    reviews[''] = { status: 503, body: { error: 'review_unavailable' } }
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'This review could not be loaded' })).toBeInTheDocument()
    reviews[''] = { status: 200, body: review() }
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('button', { name: 'View mistake 3… Nf6' })).toBeInTheDocument()
  })

  it('says the data could not be opened when the server no longer knows the account', async () => {
    reviews[''] = { status: 401, body: { error: 'not_connected' } }
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Your data could not be opened' })).toBeInTheDocument()
  })

  it.each([
    '/#/games/lichess/bad!id',
    '/#/games/chesscom/game0001',
    '/#/games/elsewhere/game0001',
    '/#/games/game0001',
  ])('ignores the review link %s because it is not a valid game', async (link) => {
    window.history.replaceState(null, '', link)
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument()
    expect(requests.some((request) => request.url.includes('/review'))).toBe(false)
  })
})

describe('Review formatting', () => {
  it('numbers moves and variations from either side', () => {
    expect(moveLabel(1, 'e4')).toBe('1. e4')
    expect(moveLabel(6, 'Nf6')).toBe('3… Nf6')
    expect(formatVariation(6, ['Qe7', 'Nf3', 'Nf6'])).toBe('3… Qe7 4. Nf3 Nf6')
    expect(formatVariation(7, ['Qxf7#'])).toBe('4. Qxf7#')
  })

  it('finds the named opening in force at a position', () => {
    expect(openingAt(OPENINGS, 0)).toBeNull()
    expect(openingAt(OPENINGS, 2)?.name).toBe("King's Pawn Game")
    expect(openingAt(OPENINGS, 7)?.name).toBe("Bishop's Opening")
  })
})

function json(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) } as Response
}

function connectedSession() {
  return {
    connected: true,
    account: {
      id: 'owner-id',
      username: 'ChessOwner',
      ratings: { bullet: 1801, blitz: 1765, rapid: 1302, classical: null, correspondence: null },
      ratingsCheckedAt: '2026-12-17T12:00:00Z',
    },
  }
}
