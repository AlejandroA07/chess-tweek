import { fireEvent, screen, waitFor, renderWithRouter } from '../test/render'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MainDashboard } from './MainDashboard'
import { START_FEN } from '../features/openings/openingExplorer'
import { requestUrl, settle } from '../test/fetchStub'

const LISTS = ['hard_to_solve', 'wrong_moves', 'worth_repeating', 'retiring', 'mastered']

describe('MainDashboard', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows each destination\'s status line while connected', async () => {
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => respond(requestUrl(input), {}))))
    renderWithRouter(<MainDashboard connectionState="connected" onSessionFailure={vi.fn()} />)

    // Training shows the Openings Puzzles progress.
    expect(await screen.findByText('London System 12% · Caro-Kann Defense 3% done')).toBeInTheDocument()
    expect(await screen.findByText('120 stored games')).toBeInTheDocument()
    expect(screen.queryByText('No reports yet')).not.toBeInTheDocument()
    expect(await screen.findByText('15 puzzles completed')).toBeInTheDocument()
    expect(await screen.findByText('1 position with notes in 1 opening')).toBeInTheDocument()
  })

  it('requests nothing while the account cannot be read, and offers Try again', () => {
    vi.stubGlobal('fetch', vi.fn())
    renderWithRouter(<MainDashboard connectionState="unavailable" onSessionFailure={vi.fn()} />)
    expect(screen.getAllByText('Could not be loaded')).toHaveLength(4)
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('marks only the failed card and reports a lost session', async () => {
    const onSessionFailure = vi.fn()
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) =>
      settle(() => respond(requestUrl(input), { '/api/training/puzzles/repetition': json({}, 401) }))))
    renderWithRouter(<MainDashboard connectionState="connected" onSessionFailure={onSessionFailure} />)

    expect(await screen.findByText('Could not be loaded')).toBeInTheDocument()
    expect(await screen.findByText('120 stored games')).toBeInTheDocument()
    await waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
  })

  it('reads the statuses again on Try again after a failure', async () => {
    let puzzleReads = 0
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)
      if (url === '/api/training/puzzles/repetition' && ++puzzleReads === 1) return json({ error: 'internal_error' }, 500)
      return respond(url, {})
    })))
    renderWithRouter(<MainDashboard connectionState="connected" onSessionFailure={vi.fn()} />)

    expect(await screen.findByText('Could not be loaded')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByText('15 puzzles completed')).toBeInTheDocument()
    expect(screen.queryByText('Could not be loaded')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })
})

function respond(url: string, overrides: Record<string, Response>) {
  if (url in overrides) return overrides[url]
  if (url === '/api/training/openings-puzzles') {
    return json({
      preparing: false, low: 1600, high: 2000, openings: [
        { key: 'london', name: 'London System', side: 'white', percentDone: 12, variations: [] },
        {
          key: 'caro-kann', name: 'Caro-Kann Defense', side: 'black', percentDone: 3, variations: [{
            key: 'Caro-Kann_Defense_Advance_Variation', name: 'Caro-Kann Defense: Advance Variation',
            puzzles: 10, percentDone: 3, packages: [
              { phase: 'opening', puzzles: 4, done: 0, solvedClean: 0, percentDone: 0, percentSolvedClean: 0 },
              { phase: 'middlegame', puzzles: 6, done: 0, solvedClean: 0, percentDone: 0, percentSolvedClean: 0 },
            ],
          }],
        },
      ],
    })
  }
  if (url.startsWith('/api/games?')) return json({ total: 120, offset: 0, limit: 1, games: [] })
  if (url === '/api/training/puzzles/repetition') {
    return json({ lists: LISTS.map((list, index) => ({ list, puzzles: [5, 4, 3, 2, 1][index] })) })
  }
  if (url === '/api/explorer/notes/index') {
    return json({ entries: [{ source: 'owner', opening: 'London System', title: null, moves: [], uciMoves: [], fen: START_FEN, excerpt: 'A plan.' }] })
  }
  throw new Error(`Unexpected request: ${url}`)
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
