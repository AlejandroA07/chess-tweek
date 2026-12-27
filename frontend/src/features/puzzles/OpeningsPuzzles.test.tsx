import { fireEvent, screen, waitFor, within, renderWithRouter } from '../../test/render'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ThinkingPractice, type ThinkingRoute } from '../practice/ThinkingPractice'
import { requestUrl, settle } from '../../test/fetchStub'
import { openingsText } from './dashboardText'
import type { OpeningsPuzzleOverview } from './openingsPuzzlesApi'

const BASE = '/api/training/openings-puzzles'
const CARO_KANN = 'Caro-Kann_Defense'
const ADVANCE = 'Caro-Kann_Defense_Advance_Variation'
const LINE = { opening: CARO_KANN, variation: ADVANCE }
const ADVANCE_FEN = 'rnbqkbnr/pp2pppp/2p5/3pP3/3P4/8/PPP2PPP/RNBQKBNR b KQkq - 0 3'
const PUZZLE_FEN = '5rk1/5pb1/B1p4p/2p5/8/5q1P/PQ4P1/R5K1 b - - 0 27'

type Handler = (url: string, init?: RequestInit) => Response | undefined

function stub(handler: Handler) {
  const requests: string[] = []
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
    const url = requestUrl(input)
    requests.push(`${init?.method ?? 'GET'} ${url}`)
    const result = handler(url, init)
    if (result === undefined) throw new Error(`Unexpected request: ${url}`)
    return result
  })))
  return requests
}

function response(body: unknown, status = 200) {
  return status === 204
    ? new Response(null, { status })
    : new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function pack(phase: 'opening' | 'middlegame', puzzles: number, done: number, solvedClean: number) {
  const percent = (part: number) => puzzles === 0 ? 0 : Math.floor(part * 100 / puzzles)
  return { phase, puzzles, done, solvedClean, percentDone: percent(done), percentSolvedClean: percent(solvedClean) }
}

function variation(key: string, name: string, opening: [number, number, number], middlegame: [number, number, number]) {
  const packages = [pack('opening', ...opening), pack('middlegame', ...middlegame)]
  const played = packages.filter((entry) => entry.puzzles > 0)
  return {
    key, name,
    puzzles: opening[0] + middlegame[0],
    percentDone: played.length === 0 ? 0 : Math.floor(played.reduce((sum, entry) => sum + entry.percentDone, 0) / played.length),
    packages,
  }
}

const OVERVIEW = {
  preparing: false,
  low: 1600, high: 2000, openings: [
    {
      key: 'London_System', name: 'London System', side: 'white', percentDone: 10, variations: [
        variation('London_System', 'London System', [0, 0, 0], [0, 0, 0]),
        variation('Queens_Pawn_Game_London_System', "Queen's Pawn Game: London System", [75, 15, 9], [445, 37, 20]),
      ],
    },
    {
      key: CARO_KANN, name: 'Caro-Kann Defense', side: 'black', percentDone: 2, variations: [
        variation(ADVANCE, 'Caro-Kann Defense: Advance Variation', [125, 0, 0], [524, 13, 4]),
        variation('Caro-Kann_Defense_Other_variations', 'Other Caro-Kann lines', [255, 0, 0], [704, 0, 0]),
      ],
    },
  ],
}

function detail(opening: [number, number, number], middlegame: [number, number, number]) {
  return {
    preparing: false,
    opening: { key: CARO_KANN, name: 'Caro-Kann Defense', side: 'black' },
    low: 1600,
    high: 2000,
    variation: variation(ADVANCE, 'Caro-Kann Defense: Advance Variation', opening, middlegame),
    startingLine: [
      { uci: 'e2e4', san: 'e4' }, { uci: 'c7c6', san: 'c6' }, { uci: 'd2d4', san: 'd4' },
      { uci: 'd7d5', san: 'd5' }, { uci: 'e4e5', san: 'e5' },
    ],
    startingFen: ADVANCE_FEN,
  }
}

function show(route: ThinkingRoute, onSessionFailure = vi.fn(), connectionState: 'connected' | 'unavailable' = 'connected') {
  renderWithRouter(<ThinkingPractice connectionState={connectionState} route={route} onSessionFailure={onSessionFailure} />)
  return onSessionFailure
}

describe('Openings Puzzles', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lists the openings with a card for the whole opening and per variation and its percentage done', async () => {
    const requests = stub((url) => url === BASE ? response(OVERVIEW) : undefined)
    show({ kind: 'openings', line: null, phase: null })

    const london = await screen.findByRole('region', { name: 'London System (White)' })
    expect(within(london).getByText('10% done')).toBeInTheDocument()
    const londonCards = within(within(london).getByRole('list', { name: 'London System variations' })).getAllByRole('listitem')
    expect(londonCards).toHaveLength(2)
    expect(within(londonCards[0]).getByRole('heading', { name: 'Whole opening' })).toBeInTheDocument()
    expect(within(londonCards[1]).getByRole('heading', { name: "Queen's Pawn Game: London System" })).toBeInTheDocument()
    expect(within(londonCards[1]).getByText('Opening 75 · Middlegame 445')).toBeInTheDocument()
    // (20% + 8%) / 2: the average of the two packages.
    expect(within(londonCards[1]).getByText('14% done')).toBeInTheDocument()
    expect(within(londonCards[1]).getByRole('link', { name: "Open Queen's Pawn Game: London System" }))
      .toHaveAttribute('href', '#/training/openings-puzzles/London_System/Queens_Pawn_Game_London_System')

    const caroKann = screen.getByRole('region', { name: 'Caro-Kann Defense (Black)' })
    expect(within(caroKann).getAllByRole('listitem').map((card) => within(card).getByRole('heading').textContent))
      .toEqual(['Caro-Kann Defense: Advance Variation', 'Other Caro-Kann lines'])
    // No introduction: the page title names the page, and a back link leads to the Training dashboard.
    expect(screen.getByRole('link', { name: '← Back to Training dashboard' })).toHaveAttribute('href', '#/training/thinking')
    expect(requests).toEqual([`GET ${BASE}`, 'GET /api/admin/puzzle-corpus'])
  })

  it('says the openings are being prepared, then shows them once the index is built', async () => {
    let calls = 0
    stub((url) => {
      if (url !== BASE) return undefined
      calls++
      return response(calls === 1 ? { ...OVERVIEW, preparing: true } : OVERVIEW)
    })
    show({ kind: 'openings', line: null, phase: null })

    expect(await screen.findByText('Preparing Openings Puzzles from your Puzzle Library. This takes a few seconds.'))
      .toHaveAttribute('role', 'status')
    expect(screen.queryByRole('region', { name: 'London System (White)' })).not.toBeInTheDocument()
    // The page asks again on its own.
    expect(await screen.findByRole('region', { name: 'London System (White)' }, { timeout: 4_000 })).toBeInTheDocument()
    expect(screen.queryByText(/Preparing Openings Puzzles/)).not.toBeInTheDocument()
  })

  it('offers no package to start while the variation is being prepared', async () => {
    stub((url) => url === `${BASE}/${CARO_KANN}/${ADVANCE}`
      ? response({ ...detail([125, 0, 0], [524, 13, 4]), preparing: true })
      : undefined)
    show({ kind: 'openings', line: LINE, phase: null })

    expect(await screen.findByRole('heading', { name: 'Caro-Kann Defense: Advance Variation' })).toBeInTheDocument()
    expect(screen.getByText(/Preparing Openings Puzzles/)).toHaveAttribute('role', 'status')
    expect(screen.queryByRole('link', { name: /Start|Continue/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Restart/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/% done/)).not.toBeInTheDocument()
  })

  it('shows a failed load with Try again', async () => {
    let calls = 0
    stub((url) => {
      if (url !== BASE) return undefined
      calls++
      return calls === 1 ? response({ error: 'training_unavailable' }, 503) : response(OVERVIEW)
    })
    show({ kind: 'openings', line: null, phase: null })

    expect(await screen.findByRole('alert')).toHaveTextContent('Openings Puzzles could not be loaded.')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('region', { name: 'London System (White)' })).toBeInTheDocument()
  })

  it('leads to My Openings while there are no openings', async () => {
    stub((url) => url === BASE ? response({ ...OVERVIEW, openings: [] }) : undefined)
    show({ kind: 'openings', line: null, phase: null })
    expect(await screen.findByRole('link', { name: 'Add one on My Openings' })).toHaveAttribute('href', '#/openings/mine')
    expect(screen.queryByRole('region', { name: /White|Black/ })).not.toBeInTheDocument()
  })

  it('says on the dashboards how far the openings are, naming three', () => {
    const { openings } = OVERVIEW
    const overview = (list: typeof openings) => ({ ...OVERVIEW, openings: list }) as OpeningsPuzzleOverview
    expect(openingsText(overview([]))).toBe('No openings added yet')
    expect(openingsText(overview(openings))).toBe('London System 10% · Caro-Kann Defense 2% done')
    expect(openingsText(overview([...openings, ...openings]))).toBe('London System 10% · Caro-Kann Defense 2% · London System 10% done · 1 more')
  })

  it('shows a variation with its starting position and both packages, and restarts one after confirming', async () => {
    let middlegame: [number, number, number] = [524, 13, 4]
    const requests = stub((url) => {
      if (url === `${BASE}/${CARO_KANN}/${ADVANCE}`) return response(detail([125, 0, 0], middlegame))
      if (url === `${BASE}/${CARO_KANN}/${ADVANCE}/middlegame/restart`) {
        middlegame = [524, 0, 0]
        return response(null, 204)
      }
      return undefined
    })
    show({ kind: 'openings', line: LINE, phase: null })

    expect(await screen.findByRole('heading', { name: 'Caro-Kann Defense: Advance Variation' })).toBeInTheDocument()
    expect(screen.getByText('1. e4 c6 2. d4 d5 3. e5')).toBeInTheDocument()
    expect(screen.getByText('Caro-Kann Defense · you play black')).toBeInTheDocument()
    // The starting position is drawn from Black's side, the last move of the line marked.
    const board = screen.getByRole('img', { name: "Caro-Kann Defense: Advance Variation: the variation's starting position" })
    expect(board.querySelector('[data-square]')).toHaveAttribute('data-square', 'h1')
    expect(board.querySelector('[data-square="e5"]')).toHaveAttribute('data-last-move', 'to')

    const opening = screen.getByRole('region', { name: 'Opening 125' })
    expect(within(opening).getByText('Rated 1600–1999 · easiest first')).toBeInTheDocument()
    expect(within(opening).getByText('0% (0 of 125)')).toBeInTheDocument()
    expect(within(opening).getByRole('link', { name: 'Start the Opening puzzles' }))
      .toHaveAttribute('href', `#/training/openings-puzzles/${CARO_KANN}/${ADVANCE}/opening`)
    expect(within(opening).queryByRole('button', { name: /Restart/ })).not.toBeInTheDocument()

    const middle = screen.getByRole('region', { name: 'Middlegame 524' })
    expect(within(middle).getByText('2% (13 of 524)')).toBeInTheDocument()
    expect(within(middle).getByText('0%')).toBeInTheDocument()
    expect(within(middle).getByRole('link', { name: 'Continue the Middlegame puzzles' })).toBeInTheDocument()

    fireEvent.click(within(middle).getByRole('button', { name: 'Restart the Middlegame puzzles' }))
    expect(screen.getByRole('button', { name: 'Keep my progress' })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'Restart package' }))
    expect(await screen.findByRole('link', { name: 'Start the Middlegame puzzles' })).toHaveFocus()
    expect(requests).toContain(`POST ${BASE}/${CARO_KANN}/${ADVANCE}/middlegame/restart`)
  })

  it('says when a package is empty or finished and offers no Start', async () => {
    stub((url) => url === `${BASE}/${CARO_KANN}/${ADVANCE}` ? response(detail([0, 0, 0], [6, 6, 2])) : undefined)
    show({ kind: 'openings', line: LINE, phase: null })

    const opening = await screen.findByRole('region', { name: 'Opening 0' })
    expect(within(opening).getByText('No opening puzzles in this variation in this rating range.')).toBeInTheDocument()
    expect(within(opening).queryByRole('link')).not.toBeInTheDocument()
    const middle = screen.getByRole('region', { name: 'Middlegame 6' })
    expect(within(middle).getByText('Every puzzle of this package is done.')).toBeInTheDocument()
    expect(within(middle).queryByRole('link')).not.toBeInTheDocument()
    expect(within(middle).getByRole('button', { name: 'Restart the Middlegame puzzles' })).toBeInTheDocument()
  })

  it('plays a package to its end with the starting position beside the board', async () => {
    let served = 0
    let solved = 0
    const requests = stub((url) => {
      if (url === `${BASE}/${CARO_KANN}/${ADVANCE}`) return response(detail([125, solved, 0], [524, 13, 4]))
      if (url === `${BASE}/${CARO_KANN}/${ADVANCE}/opening/attempts`) {
        served++
        return served === 1
          ? response({
            attempt: { attemptId: 7, puzzleId: 42, externalId: 'lDWH9', positionFen: PUZZLE_FEN, setupMove: 'g3f3',
              rating: 1650, ownerMoves: 1, fastSolveLimitMillis: 30_000, currentList: null },
            position: 1,
            progress: pack('opening', 125, 0, 0),
          }, 201)
          : response({ error: 'ladder_complete' }, 409)
      }
      if (url === '/api/training/puzzles/attempts/7/reveal') {
        solved = 1
        return response({ remainingMoves: ['f3f2'], completion: { previousList: null, list: 'hard_to_solve',
          successes: 0, strikes: 0, wrongMoves: 0, hintUsed: false, elapsedMillis: 4_200, fastSolveLimitMillis: 30_000,
          gameUrl: 'https://lichess.org/game/OHeXKNku/black#52', themes: ['opening'] } })
      }
      return undefined
    })
    show({ kind: 'openings', line: LINE, phase: 'opening' })

    expect(await screen.findByRole('heading', { name: 'Black to move' })).toBeInTheDocument()
    expect(screen.getByText('Caro-Kann Defense · Opening puzzles')).toBeInTheDocument()
    // The place only: the percentage is shown live once the puzzle is done (drive of 2026-12-24).
    expect(screen.getByText('Puzzle 1 of 125')).toBeInTheDocument()
    expect(screen.queryByText(/of 125 · /)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: '← Back to the variation' }))
      .toHaveAttribute('href', `#/training/openings-puzzles/${CARO_KANN}/${ADVANCE}`)

    // The second board shows the variation's starting position from Black's side, beside the puzzle.
    const reference = screen.getByRole('region', { name: 'Variation starting position' })
    const board = within(reference).getByRole('img')
    expect(board.querySelector('[data-square]')).toHaveAttribute('data-square', 'h1')
    expect(within(reference).getByText('1. e4 c6 2. d4 d5 3. e5')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Show solution' }))
    expect(await screen.findByRole('link', { name: 'Open the source game on Lichess' })).toBeInTheDocument()
    // The finished puzzle counts at once: the package's percentage is read again.
    expect(await screen.findByText('Opening puzzles: 0% done (1 of 125)')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /Back to the variation/ }).length).toBeGreaterThan(1)
    fireEvent.click(screen.getByRole('button', { name: 'Next puzzle' }))
    await waitFor(() => expect(screen.getByText(/Every opening puzzle of this variation is done/)).toBeInTheDocument())
    expect(requests.filter((request) => request.endsWith('/opening/attempts'))).toHaveLength(2)
  })

  it.each([
    ['variation', null, 'The variation could not be loaded.', 'Caro-Kann Defense: Advance Variation'],
    ['package', 'opening', 'The puzzles could not be loaded.', 'Variation starting position'],
  ] as const)('shows a failed %s load with Try again and the way back', async (_kind, phase, message, loaded) => {
    let calls = 0
    stub((url) => {
      if (url === `${BASE}/${CARO_KANN}/${ADVANCE}`) {
        calls++
        return calls === 1 ? response({ error: 'training_unavailable' }, 503) : response(detail([125, 0, 0], [524, 13, 4]))
      }
      if (url === `${BASE}/${CARO_KANN}/${ADVANCE}/opening/attempts`) {
        return response({
          attempt: { attemptId: 7, puzzleId: 42, externalId: 'lDWH9', positionFen: PUZZLE_FEN, setupMove: 'g3f3',
            rating: 1650, ownerMoves: 1, fastSolveLimitMillis: 30_000, currentList: null },
          position: 1,
          progress: pack('opening', 125, 0, 0),
        }, 201)
      }
      return undefined
    })
    show({ kind: 'openings', line: LINE, phase })

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.getByRole('link', { name: phase === null ? 'Back to Openings Puzzles' : 'Back to the variation' }))
      .toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole(phase === null ? 'heading' : 'region', { name: loaded })).toBeInTheDocument()
  })

  it('reads nothing while the account cannot be read, and reports a lost session', async () => {
    const requests = stub(() => undefined)
    show({ kind: 'openings', line: null, phase: null }, vi.fn(), 'unavailable')
    expect(screen.getByRole('heading', { name: 'Your data could not be opened' })).toBeInTheDocument()
    expect(requests).toEqual([])
    vi.unstubAllGlobals()

    stub((url) => url === BASE ? response({ error: 'not_connected' }, 401) : undefined)
    const onSessionFailure = show({ kind: 'openings', line: null, phase: null })
    await waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
  })
})
