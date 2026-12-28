import { fireEvent, screen, waitFor, within, renderWithRouter } from '../../test/render'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OpeningStudy } from './OpeningStudy'
import { parseStudyRoute, scoreText, START_FEN, studyHref } from './openingExplorer'
import { requestBody, requestUrl, settle } from '../../test/fetchStub'

const D4 = { uci: 'd2d4', san: 'd4', fen: 'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1' }
const D5 = { uci: 'd7d5', san: 'd5', fen: 'rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 2' }
const BF4 = { uci: 'c1f4', san: 'Bf4', fen: 'rnbqkbnr/ppp1pppp/8/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR b KQkq - 1 2' }
const NF6 = { uci: 'g8f6', san: 'Nf6', fen: 'rnbqkb1r/ppp1pppp/5n2/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR w KQkq - 2 3' }
const E3 = { uci: 'e2e3', san: 'e3', fen: 'rnbqkb1r/ppp1pppp/5n2/3p4/3P1B2/4P3/PPP2PPP/RN1QKBNR b KQkq - 0 3' }
const C5 = { uci: 'c7c5', san: 'c5', fen: 'rnbqkb1r/pp2pppp/5n2/2pp4/3P1B2/4P3/PPP2PPP/RN1QKBNR w KQkq - 0 4' }
const ROUTE = { from: null, moves: ['d2d4', 'd7d5', 'c1f4'], puzzles: null }

type Handler = (url: string, init?: RequestInit) => Response | undefined

function stub(handler: Handler) {
  const requests: string[] = []
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
    const url = requestUrl(input)
    requests.push(`${init?.method ?? 'GET'} ${decodeURIComponent(url.replace(/\+/g, ' '))}${init?.body ? ` ${requestBody(init)}` : ''}`)
    const result = handler(url, init)
    if (result === undefined) throw new Error(`Unexpected request: ${url}`)
    return result
  })))
  return requests
}

function response(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })
}

function variation(extra: Record<string, unknown> = {}) {
  return {
    start: START_FEN,
    variation: [D4, D5, BF4],
    fen: BF4.fen,
    opening: { eco: 'D02', name: 'London System' },
    mainLineOpening: { eco: 'D02', name: 'London System' },
    positionGames: 5120,
    mainLine: [{ ...NF6, games: 3100 }, { ...E3, games: 2400 }],
    ending: 'left_theory',
    games: [{
      id: 'AbCd1234', winner: null, year: 2023,
      white: { name: 'Carlsen, Magnus', rating: 2859, title: 'GM' },
      black: { name: 'Giri, Anish', rating: 2764, title: 'GM' },
    }],
    stale: false,
    ...extra,
  }
}

const GAME = {
  id: 'AbCd1234',
  white: { name: 'Carlsen, Magnus', rating: 2859, title: 'GM' },
  black: { name: 'Giri, Anish', rating: 2764, title: 'GM' },
  result: '1/2-1/2', year: 2023, event: 'Tata Steel Masters',
  moves: [D4, D5, BF4, NF6], totalPlies: 4,
}

function api(overrides: Partial<Record<'variation' | 'engine' | 'game', () => Response>> = {}): Handler {
  return (url) => {
    if (url === '/api/study/variation') return (overrides.variation ?? (() => response(variation())))()
    if (url === '/api/study/engine-line') return (overrides.engine ?? (() => response({ moves: [C5], centipawns: 35, mate: null })))()
    if (url === '/api/study/masters-games/AbCd1234') return (overrides.game ?? (() => response(GAME)))()
    if (url.startsWith('/api/explorer/notes?')) return response({ note: null })
    if (url.startsWith('/api/study/sources/at?')) return response({ matches: [], chapterCount: 0 })
    if (url.startsWith('/api/study/puzzles?')) return response({ opening: 'London System', source: null, packages: [] })
    return undefined
  }
}

describe('OpeningStudy', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('parses study routes with the explorer grammar', () => {
    expect(studyHref(ROUTE)).toBe('#/openings/study/line/d2d4,d7d5,c1f4')
    expect(parseStudyRoute('#/openings/study/line/d2d4,d7d5,c1f4')).toEqual(ROUTE)
    expect(parseStudyRoute('#/openings/study')).toEqual({ from: null, moves: [], puzzles: null })
    expect(parseStudyRoute('#/openings/study/line/d2d4/puzzles/middlegame')).toEqual({ from: null, moves: ['d2d4'], puzzles: 'middlegame' })
    expect(parseStudyRoute('#/openings/study/puzzles/opening')).toEqual({ from: null, moves: [], puzzles: 'opening' })
    expect(parseStudyRoute('#/openings/study/line/d2d4/puzzles/endgame')).toBeNull()
    expect(studyHref({ ...ROUTE, puzzles: 'opening' })).toBe('#/openings/study/line/d2d4,d7d5,c1f4/puzzles/opening')
    expect(parseStudyRoute('#/openings/studyx')).toBeNull()
    expect(parseStudyRoute('#/openings/study/line/d2d9')).toBeNull()
    expect(parseStudyRoute('#/openings/explore/line/d2d4')).toBeNull()
    expect(scoreText({ centipawns: 35, mate: null })).toBe('+0.35')
    expect(scoreText({ centipawns: -120, mate: null })).toBe('−1.20')
    expect(scoreText({ centipawns: null, mate: -3 })).toBe('Mate in 3 for Black')
  })

  it('shows the main line until theory ends, then Stockfish, and steps through it', async () => {
    const requests = stub(api())
    renderWithRouter(<OpeningStudy route={ROUTE} onSessionFailure={vi.fn()} />)

    expect(await screen.findByRole('heading', { name: 'London System' })).toBeInTheDocument()
    expect(screen.getByText(/5,120 Masters games reached this position/)).toBeInTheDocument()
    const panel = screen.getByRole('region', { name: 'Main line' })
    expect(within(panel).getByRole('button', { name: '2… Nf6' })).toBeInTheDocument()
    expect(within(panel).getByText('3,100 games')).toBeInTheDocument()
    expect(within(panel).getByText(/Theory ends here/)).toBeInTheDocument()
    expect(await within(panel).findByRole('button', { name: '3… c5' })).toBeInTheDocument()
    expect(within(panel).getByText('+0.35')).toBeInTheDocument()

    expect(requests).toContain('POST /api/study/variation {"from":null,"moves":["d2d4","d7d5","c1f4"]}')
    expect(requests).toContain(`POST /api/study/engine-line {"fen":"${E3.fen}"}`)
    expect(screen.getByRole('img', { name: 'Study board, main line: after 2. Bf4: Black to move' })).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: '2. Bf4' })).toHaveAttribute('aria-current', 'step')

    fireEvent.click(within(panel).getByRole('button', { name: '3… c5' }))
    expect(screen.getByRole('img', { name: 'Study board, main line: after 3… c5: White to move' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Previous move' }))
    expect(screen.getByRole('img', { name: 'Study board, main line: after 3. e3: Black to move' })).toBeInTheDocument()
    await waitFor(() => expect(requests).toContain(`GET /api/explorer/notes?fen=${E3.fen}`))
    // The arrow keys, Home, and End step through the moves while the board has focus.
    const board = screen.getByLabelText(/^Board navigation/)
    fireEvent.keyDown(board, { key: 'ArrowRight' })
    expect(screen.getByRole('img', { name: 'Study board, main line: after 3… c5: White to move' })).toBeInTheDocument()
    fireEvent.keyDown(board, { key: 'ArrowLeft' })
    expect(screen.getByRole('img', { name: 'Study board, main line: after 3. e3: Black to move' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to the Explorer' })).toHaveAttribute('href', '#/training/explorer/line/d2d4,d7d5,c1f4')
  })

  it('names the chosen position in the title and the main line’s deeper opening apart', async () => {
    stub(api({ variation: () => response(variation({
      opening: { eco: 'D00', name: 'Queen’s Pawn Game: Accelerated London System' },
      mainLineOpening: { eco: 'D43', name: 'Semi-Slav Defense: Anti-Moscow Gambit' },
    })) }))
    renderWithRouter(<OpeningStudy route={ROUTE} onSessionFailure={vi.fn()} />)

    expect(await screen.findByRole('heading', { name: 'Queen’s Pawn Game: Accelerated London System' })).toBeInTheDocument()
    expect(screen.getByText(/The main line goes on into/)).toHaveTextContent('The main line goes on into D43 Semi-Slav Defense: Anti-Moscow Gambit.')
  })

  it('says nothing more when the main line keeps the position’s name', async () => {
    stub(api())
    renderWithRouter(<OpeningStudy route={ROUTE} onSessionFailure={vi.fn()} />)

    expect(await screen.findByRole('heading', { name: 'London System' })).toBeInTheDocument()
    expect(screen.queryByText(/The main line goes on into/)).not.toBeInTheDocument()
  })

  it('starts a playthrough from the shown position as the side at the bottom and ends it', async () => {
    const requests = stub(api())
    renderWithRouter(<OpeningStudy route={ROUTE} onSessionFailure={vi.fn()} />)

    const panel = await screen.findByRole('region', { name: 'Main line' })
    fireEvent.click(within(panel).getByRole('button', { name: '3. e3' }))
    fireEvent.click(screen.getByRole('button', { name: 'Flip Board' }))
    fireEvent.click(screen.getByRole('button', { name: 'Play from here as Black' }))

    expect(screen.getByRole('heading', { name: 'Your playthrough' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: /Playthrough board: start position: Black to move: You play Black/ })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Main line' })).not.toBeInTheDocument()
    expect(requests.filter((request) => request.includes('/playthrough/'))).toEqual([])

    fireEvent.click(screen.getByRole('button', { name: 'End playthrough' }))
    expect(await screen.findByRole('region', { name: 'Main line' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Play from here as Black' })).toHaveFocus())
  })

  it('steps through a Masters game from the study position and returns to the main line', async () => {
    const requests = stub(api())
    renderWithRouter(<OpeningStudy route={ROUTE} onSessionFailure={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: 'GM Carlsen, Magnus (2859) – GM Giri, Anish (2764)' }))
    const panel = await screen.findByRole('region', { name: 'Carlsen, Magnus – Giri, Anish, 2023' })
    expect(await within(panel).findByText('Tata Steel Masters · 2023 · ½–½')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Study board, Carlsen, Magnus – Giri, Anish, 2023: after 2. Bf4: Black to move' })).toBeInTheDocument()
    expect(requests).toContain('POST /api/study/masters-games/AbCd1234')

    fireEvent.click(screen.getByRole('button', { name: 'Last position' }))
    expect(within(panel).getByRole('button', { name: 'Nf6' })).toHaveAttribute('aria-current', 'step')

    fireEvent.click(within(panel).getByRole('button', { name: 'Back to the main line' }))
    expect(screen.getByRole('region', { name: 'Main line' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Masters games' })).toHaveFocus()
  })

  it('shows only the last chosen game and keeps a note draft while a game is shown', async () => {
    const second = { id: 'EfGh5678', winner: 'white', year: 2024,
      white: { name: 'Nakamura, Hikaru', rating: 2789, title: 'GM' }, black: { name: 'So, Wesley', rating: 2757, title: 'GM' } }
    let releaseFirst: (value: Response) => void = () => undefined
    const handler = api({
      variation: () => response(variation({ games: [variation().games[0], second] })),
    })
    stub((url, init) => {
      if (url === '/api/study/masters-games/AbCd1234') {
        return new Promise<Response>((resolve) => { releaseFirst = resolve }) as unknown as Response
      }
      if (url === '/api/study/masters-games/EfGh5678') return response({ ...GAME, id: 'EfGh5678', white: second.white, black: second.black, year: 2024 })
      return handler(url, init)
    })
    renderWithRouter(<OpeningStudy route={ROUTE} onSessionFailure={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: /Carlsen/ }))
    fireEvent.click(screen.getByRole('button', { name: /Nakamura/ }))
    const panel = await screen.findByRole('region', { name: 'Nakamura, Hikaru – So, Wesley, 2024' })
    releaseFirst(response(GAME))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(screen.getByRole('region', { name: 'Nakamura, Hikaru – So, Wesley, 2024' })).toBe(panel)
    expect(within(panel).getByText('Tata Steel Masters · 2024 · ½–½')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: /Carlsen/ })).not.toBeInTheDocument()

    fireEvent.click(await screen.findByRole('button', { name: 'Add note' }))
    expect(within(panel).getByRole('button', { name: 'Back to the main line' })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Carlsen/ })).toBeDisabled()
  })

  it('names Stockfish and game problems and offers Try again', async () => {
    let engineAnswers = 0
    stub(api({
      engine: () => ++engineAnswers === 1
        ? response({ error: 'engine_busy' }, 503)
        : response({ error: 'engine_profile_missing' }, 409),
      game: () => response({ error: 'masters_game_not_found' }, 404),
    }))
    renderWithRouter(<OpeningStudy route={ROUTE} onSessionFailure={vi.fn()} />)

    expect(await screen.findByText('Stockfish is busy with a game analysis. Try again when it finishes.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText(/Run the Stockfish benchmark in Settings first/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Carlsen/ }))
    expect(await screen.findByText('Lichess no longer has this game.')).toBeInTheDocument()
  })

  it('ends a repeating main line without asking Stockfish', async () => {
    const requests = stub(api({ variation: () => response(variation({ ending: 'repetition' })) }))
    renderWithRouter(<OpeningStudy route={ROUTE} onSessionFailure={vi.fn()} />)

    expect(await screen.findByText(/the main line repeats a position/)).toBeInTheDocument()
    expect(requests.some((request) => request.includes('/api/study/engine-line'))).toBe(false)
  })

  it('asks Stockfish only when theory ended, and reports an interrupted main line', async () => {
    const requests = stub(api({ variation: () => response(variation({ ending: 'interrupted' })) }))
    renderWithRouter(<OpeningStudy route={ROUTE} onSessionFailure={vi.fn()} />)

    expect(await screen.findByText('Lichess stopped answering, so the main line ends early.')).toBeInTheDocument()
    expect(requests.some((request) => request.includes('/api/study/engine-line'))).toBe(false)
  })

  it('names a rate limit, retries, and hands a lost session to the app', async () => {
    let calls = 0
    stub(api({ variation: () => ++calls === 1 ? response({ error: 'lichess_rate_limited' }, 429, { 'Retry-After': '45' }) : response(variation()) }))
    renderWithRouter(<OpeningStudy route={ROUTE} onSessionFailure={vi.fn()} />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Try again in 45 seconds.')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'London System' })).toBeInTheDocument()

    vi.unstubAllGlobals()
    stub(api({ variation: () => response({ error: 'not_connected' }, 401) }))
    const onSessionFailure = vi.fn()
    renderWithRouter(<OpeningStudy route={{ from: null, moves: [], puzzles: null }} onSessionFailure={onSessionFailure} />)
    await waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
  })
})
