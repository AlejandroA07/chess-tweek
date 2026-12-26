import { fireEvent, renderWithRouter, screen, waitFor, within } from '../test/render'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DashboardSummary } from './DashboardSummary'
import { requestUrl, settle } from '../test/fetchStub'

const LICHESS_RAPID = { rating: 1902, updatedAt: '2026-12-17T12:00:00Z' }
const LISTS = ['hard_to_solve', 'wrong_moves', 'worth_repeating', 'retiring', 'mastered']

describe('DashboardSummary', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows both Rapid ratings in one Ratings box with when each was updated, then the stored numbers', async () => {
    const urls: string[] = []
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => {
      urls.push(requestUrl(input))
      return respond(requestUrl(input), {})
    })))
    renderWithRouter(<DashboardSummary connectionState="connected" lichessRapid={LICHESS_RAPID} onSessionFailure={vi.fn()} />)

    const ratings = screen.getByRole('group', { name: 'Ratings' })
    const lichess = within(ratings).getByRole('group', { name: 'Lichess Rapid rating' })
    expect(lichess).toHaveTextContent(`LichessRapid1,902Updated ${localTime('2026-12-17T12:00:00Z')}`)
    expect(within(lichess).getByText(localTime('2026-12-17T12:00:00Z'))).toHaveAttribute('datetime', '2026-12-17T12:00:00Z')
    // Chess.com's time is its newest stored Rapid game's.
    await waitFor(() => expect(within(ratings).getByRole('group', { name: 'Chess.com Rapid rating' }))
      .toHaveTextContent(`Chess.comRapid1,312Updated ${localTime('2026-11-14T12:30:00Z')}`))
    // Only Rapid: the stored Blitz rating is not shown.
    expect(screen.queryByText('1,500')).not.toBeInTheDocument()

    expect(await fact('Lichess puzzles imported')).toHaveTextContent('6,193,530')
    expect(await fact('Games stored')).toHaveTextContent('120 (80 Lichess, 40 Chess.com)')
    expect(await fact('Games analyzed')).toHaveTextContent('12')
    expect(await fact('Own Puzzles')).toHaveTextContent('6')
    expect(urls).toContain('/api/dashboard/rating-context?source=chesscom')
  })

  it('shows the stored Lichess rating with its game time without the Lichess connection', async () => {
    const urls: string[] = []
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => {
      urls.push(requestUrl(input))
      return respond(requestUrl(input), {
        '/api/dashboard/rating-context': json(ratingContext([{ playedAt: '2026-12-10T18:15:00Z', rating: 1876 }])),
      })
    })))
    renderWithRouter(<DashboardSummary connectionState="connected" lichessRapid="stored" onSessionFailure={vi.fn()} />)

    // Owner decision 20: the rating after the newest stored rated Rapid Lichess game, with its time.
    await waitFor(() => expect(screen.getByRole('group', { name: 'Lichess Rapid rating' }))
      .toHaveTextContent(`LichessRapid1,876Updated ${localTime('2026-12-10T18:15:00Z')}`))
    expect(urls).toContain('/api/dashboard/rating-context')
  })

  it('asks for no stored Lichess rating while the live one is shown', async () => {
    const urls: string[] = []
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => {
      urls.push(requestUrl(input))
      return respond(requestUrl(input), {})
    })))
    renderWithRouter(<DashboardSummary connectionState="connected" lichessRapid={LICHESS_RAPID} onSessionFailure={vi.fn()} />)
    expect(await fact('Own Puzzles')).toHaveTextContent('6')
    expect(urls).not.toContain('/api/dashboard/rating-context')
  })

  it('says Not rated and None yet when there is nothing stored', async () => {
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => respond(requestUrl(input), {
      '/api/dashboard/rating-context?source=chesscom': json(ratingContext([])),
      '/api/admin/puzzle-corpus': json(corpus(null)),
    }))))
    renderWithRouter(<DashboardSummary connectionState="connected" lichessRapid={null} onSessionFailure={vi.fn()} />)

    expect(screen.getByRole('group', { name: 'Lichess Rapid rating' })).toHaveTextContent(/^LichessRapidNot rated$/)
    await waitFor(() => expect(screen.getByRole('group', { name: 'Chess.com Rapid rating' }))
      .toHaveTextContent(/^Chess.comRapidNot rated$/))
    expect(screen.queryByText(/Updated/)).not.toBeInTheDocument()
    expect(await fact('Lichess puzzles imported')).toHaveTextContent('None yet')
  })

  it('marks only the failed number and reports a lost session', async () => {
    const onSessionFailure = vi.fn()
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => respond(requestUrl(input), {
      '/api/admin/puzzle-corpus': json({}, 401),
    }))))
    renderWithRouter(<DashboardSummary connectionState="connected" lichessRapid={LICHESS_RAPID} onSessionFailure={onSessionFailure} />)

    await waitFor(() => expect(screen.getByText('Lichess puzzles imported').parentElement)
      .toHaveTextContent('Could not be loaded'))
    expect(await fact('Games analyzed')).toHaveTextContent('12')
    await waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
  })

  it('reads the facts again on Try again after a failure', async () => {
    let corpusReads = 0
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)
      if (url === '/api/admin/puzzle-corpus') {
        corpusReads += 1
        return corpusReads === 1 ? json({}, 503) : json(corpus(6_193_530))
      }
      return respond(url, {})
    })))
    renderWithRouter(<DashboardSummary connectionState="connected" lichessRapid={LICHESS_RAPID} onSessionFailure={vi.fn()} />)

    expect(await fact('Lichess puzzles imported')).toHaveTextContent('Could not be loaded')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await fact('Lichess puzzles imported')).toHaveTextContent('6,193,530')
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })

  it.each([
    ['default', 1500, 'Training at 1500. This is the default for every feature. Connect Lichess to use your own rating, or set one in Settings.'],
    ['lichess', 1690, 'Training at 1690. This is your best Lichess puzzle rating. You can set another in Settings.'],
    ['owner', 1800, 'Training at 1800. You set this rating in Settings.'],
  ])('says which rating every feature follows: %s', async (source, rating, text) => {
    const status = corpus(null)
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => respond(requestUrl(input), {
      '/api/admin/puzzle-corpus': json({ ...status, level: { ...status.level, source, rating } }),
    }))))
    renderWithRouter(<DashboardSummary connectionState="connected" lichessRapid={null} onSessionFailure={vi.fn()} />)
    expect((await screen.findByText(`Training at ${rating}.`)).parentElement).toHaveTextContent(text)
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', expect.stringContaining('/settings'))
  })

  it('offers no Try again while everything loads', async () => {
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => respond(requestUrl(input), {}))))
    renderWithRouter(<DashboardSummary connectionState="connected" lichessRapid={LICHESS_RAPID} onSessionFailure={vi.fn()} />)

    expect(await fact('Own Puzzles')).toHaveTextContent('6')
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })

  it('says so and requests nothing while the account cannot be read', () => {
    vi.stubGlobal('fetch', vi.fn())
    renderWithRouter(<DashboardSummary connectionState="unavailable" lichessRapid={null} onSessionFailure={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'Ratings' })).toBeInTheDocument()
    expect(screen.getByText('Could not be loaded')).toBeInTheDocument()
    expect(screen.queryByText('Games stored')).not.toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
  })
})

/** The time as the summary shows it, in the time zone the tests run in. */
function localTime(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(new Date(value))
}

/** The row of a number, once it has loaded. */
async function fact(label: string) {
  const row = screen.getByText(label).parentElement!
  await waitFor(() => expect(row).not.toHaveTextContent('Loading…'))
  return row
}

function respond(url: string, overrides: Record<string, Response>) {
  if (url in overrides) return overrides[url]
  if (url === '/api/dashboard/rating-context?source=chesscom') {
    return json(ratingContext([
      { playedAt: '2026-11-02T00:00:00Z', rating: 1290 },
      { playedAt: '2026-11-14T12:30:00Z', rating: 1312 },
    ]))
  }
  if (url === '/api/admin/puzzle-corpus') return json(corpus(6_193_530))
  if (url.startsWith('/api/games?')) {
    // Bot games are in the total of every game (125) and never in the Dashboard's figures.
    const analyzed = url.includes('analysis=analyzed')
    const total = url.includes('source=lichess') ? (analyzed ? 9 : 80)
      : url.includes('source=chesscom') ? (analyzed ? 3 : 40) : 125
    return json({ total, offset: 0, limit: 1, games: [] })
  }
  if (url === '/api/training/own-puzzles') {
    return json({
      newPuzzles: 4,
      newBySource: { lichess: 3, chesscom: 1, bot: 0 },
      discarded: 0,
      lists: LISTS.map((list) => ({ list, puzzles: 0 })),
      groups: { total: 6, openings: [], phases: [], tactics: [] },
    })
  }
  throw new Error(`Unexpected request: ${url}`)
}

function ratingContext(rapid: Array<{ playedAt: string; rating: number }>) {
  return {
    ratings: ['rapid', 'blitz', 'bullet', 'classical'].map((speed) => ({
      speed,
      gamesCounted: speed === 'rapid' ? rapid.length : speed === 'blitz' ? 1 : 0,
      latestChange: null,
      points: speed === 'rapid' ? rapid : speed === 'blitz' ? [{ playedAt: '2026-11-01T00:00:00Z', rating: 1500 }] : [],
    })),
    botRecord: { wins: 0, draws: 0, losses: 0, games: 0, lowestRating: null, highestRating: null, groups: [] },
  }
}

function corpus(recordCount: number | null) {
  return {
    storage: {
      databaseBytes: 1_200_000, usableBytes: 60_000_000_000, requiredFreeBytes: 6_442_450_944,
      reclaimableBytes: 200_000, compactFreeBytes: 2_000_000,
    },
    stored: recordCount === null ? null : {
      snapshotDate: '2026-11-01',
      sourceUrl: 'https://database.lichess.org/lichess_db_puzzle.csv.zst',
      downloadChecksum: 'a'.repeat(64),
      importerVersion: 'puzzle-corpus-v1',
      recordCount,
      importedAt: '2026-11-19T10:10:00Z',
    },
    lastCheck: null,
    latestImport: null,
    issues: [],
    compaction: null,
    filter: null,
    fileKept: false,
    level: { automatic: true, waiting: false, rating: 1500, source: 'default', low: 1250, high: 1550, lichess: null },
  }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
