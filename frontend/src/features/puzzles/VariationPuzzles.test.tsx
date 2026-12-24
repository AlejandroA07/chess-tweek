import { fireEvent, screen, waitFor, within, renderWithRouter } from '../../test/render'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OpeningStudy } from '../openings/OpeningStudy'
import { VariationPuzzlesPanel } from './VariationPuzzles'
import { requestUrl, settle } from '../../test/fetchStub'

const FEN = '5rk1/5pb1/B1p4p/2p5/8/5q1P/PQ4P1/R5K1 w - - 0 27'
const ROUTE = { from: null, moves: ['e2e4', 'c7c6', 'd2d4', 'd7d5', 'e4e5'], puzzles: null }
const SOURCE = { kind: 'opening_variation', key: 'Caro-Kann_Defense_Advance_Variation', name: 'Caro-Kann Defense: Advance Variation' }

type Handler = (url: string, init?: RequestInit) => Response | undefined

function stub(handler: Handler) {
  const requests: string[] = []
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
    const url = requestUrl(input)
    requests.push(`${init?.method ?? 'GET'} ${decodeURIComponent(url)}`)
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

function packages(started: boolean) {
  return {
    opening: 'Caro-Kann Defense: Advance Variation',
    source: SOURCE,
    packages: [
      { phase: 'opening', low: 1800, high: 2200, puzzles: 412, progress: started ? { presented: 3, lastRating: 2140 } : null },
      { phase: 'middlegame', low: 1800, high: 2200, puzzles: 0, progress: null },
    ],
  }
}

describe('Puzzles of this variation', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows both packages, links to play them, and restarts after confirming', async () => {
    let started = true
    const requests = stub((url) => {
      if (url.startsWith('/api/study/puzzles?')) return response(packages(started))
      if (url === '/api/study/puzzles/opening_variation/Caro-Kann_Defense_Advance_Variation/opening/restart') {
        started = false
        return response(null, 204)
      }
      return undefined
    })
    renderWithRouter(<VariationPuzzlesPanel route={ROUTE} onSessionFailure={vi.fn()} />)

    const opening = await screen.findByRole('region', { name: 'Opening 412' })
    expect(within(opening).getByText('At puzzle 3 of 412. Last rating 2140.')).toBeInTheDocument()
    expect(within(opening).getByRole('link', { name: 'Continue the Opening puzzles' }))
      .toHaveAttribute('href', '#/openings/study/line/e2e4,c7c6,d2d4,d7d5,e4e5/puzzles/opening')
    expect(screen.getByText('No middlegame puzzles of this opening in this rating range.')).toBeInTheDocument()
    expect(requests).toContain('GET /api/study/puzzles?moves=e2e4,c7c6,d2d4,d7d5,e4e5')

    fireEvent.click(within(opening).getByRole('button', { name: 'Restart the Opening puzzles' }))
    expect(screen.getByRole('button', { name: 'Keep my place' })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'Restart package' }))
    expect(await screen.findByRole('link', { name: 'Start the Opening puzzles' })).toHaveFocus()
  })

  it('never offers the family for a variation without its own puzzles', async () => {
    stub((url) => url.startsWith('/api/study/puzzles?')
      ? response({ opening: 'Caro-Kann Defense: Rare Line', source: null, packages: [] }) : undefined)
    renderWithRouter(<VariationPuzzlesPanel route={ROUTE} onSessionFailure={vi.fn()} />)

    expect(await screen.findByText(/no puzzles tagged with Caro-Kann Defense: Rare Line/)).toBeInTheDocument()
    expect(screen.getByText(/Puzzles of the whole opening family are not used for a variation/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /the Opening puzzles/ })).not.toBeInTheDocument()
  })

  it('explains a position without puzzles and a failed load', async () => {
    let calls = 0
    stub((url) => {
      if (!url.startsWith('/api/study/puzzles?')) return undefined
      calls++
      return calls === 1 ? response({ error: 'training_unavailable' }, 503)
        : response({ opening: 'Caro-Kann Defense', source: null, packages: [] })
    })
    renderWithRouter(<VariationPuzzlesPanel route={ROUTE} onSessionFailure={vi.fn()} />)

    expect(await screen.findByText('The puzzles could not be loaded.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText(/The Puzzle Library has no puzzles tagged with Caro-Kann Defense\..*import them in Settings\./)).toBeInTheDocument()
  })

  it('plays a package with the shared player and returns to the variation at the end', async () => {
    let served = 0
    stub((url) => {
      if (url.startsWith('/api/study/puzzles?')) return response(packages(false))
      if (url === '/api/study/puzzles/opening_variation/Caro-Kann_Defense_Advance_Variation/opening/attempts') {
        served++
        return served === 1
          ? response({ attempt: { attemptId: 7, puzzleId: 42, externalId: 'lDWH9', positionFen: FEN, setupMove: 'g3f3',
            rating: 2150, ownerMoves: 2, fastSolveLimitMillis: 30_000, currentList: null }, progress: { presented: 1, lastRating: 2150 } }, 201)
          : response({ error: 'ladder_complete' }, 409)
      }
      if (url === '/api/training/puzzles/attempts/7/reveal') {
        return response({ remainingMoves: ['b2g7', 'g8g7', 'g2f3'], completion: { previousList: null, list: 'hard_to_solve',
          successes: 0, strikes: 0, wrongMoves: 0, hintUsed: false, elapsedMillis: 4_200, fastSolveLimitMillis: 30_000,
          gameUrl: 'https://lichess.org/game/OHeXKNku/black#52', themes: ['opening'] } })
      }
      return undefined
    })
    renderWithRouter(<OpeningStudy route={{ ...ROUTE, puzzles: 'opening' }} onSessionFailure={vi.fn()} />)

    expect(await screen.findByRole('heading', { name: 'White to move' })).toBeInTheDocument()
    expect(screen.getByText('Puzzles of this variation · Opening')).toBeInTheDocument()
    expect(screen.getByText('Puzzle 1 of the Opening puzzles')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '← Study this variation' }))
      .toHaveAttribute('href', '#/openings/study/line/e2e4,c7c6,d2d4,d7d5,e4e5')

    fireEvent.click(screen.getByRole('button', { name: 'Show solution' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Next puzzle' }))
    await waitFor(() => expect(screen.getByText(/You have reached the end of the Opening puzzles/)).toBeInTheDocument())
    expect(screen.getByRole('link', { name: 'Back to the variation' }))
      .toHaveAttribute('href', '#/openings/study/line/e2e4,c7c6,d2d4,d7d5,e4e5')
  })
})
