import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '../../test/render'
import { requestUrl, settle } from '../../test/fetchStub'
import { SetupStatus } from './SetupStatus'

type Answers = { chesscom?: Response; engine?: Response; corpus?: Response }

describe('SetupStatus', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows every piece as set up', async () => {
    stub({
      chesscom: json({ username: 'owner_cc' }),
      engine: json({ state: 'ready', path: '/opt/homebrew/bin/stockfish', engineName: 'Stockfish 17.1' }),
      corpus: json(corpus({ snapshotDate: '2026-11-01' })),
    })
    render(<SetupStatus lichess={{ kind: 'connected', username: 'ChessOwner' }} />)

    expect(screen.getByRole('heading', { name: 'What is set up' })).toBeInTheDocument()
    expect(row('Lichess')).toHaveTextContent('Connected as ChessOwner')
    await waitFor(() => expect(row('Chess.com')).toHaveTextContent('Username owner_cc'))
    await waitFor(() => expect(row('Stockfish')).toHaveTextContent('Ready: Stockfish 17.1'))
    await waitFor(() => expect(row('Puzzle library')).toHaveTextContent('Downloaded, snapshot of 1 Nov 2026'))
    for (const piece of ['Lichess', 'Chess.com', 'Stockfish', 'Puzzle library']) {
      expect(row(piece)).toHaveAttribute('data-mark', 'ready')
    }
  })

  it('shows what is missing', async () => {
    stub({
      chesscom: json({ username: null }),
      engine: json({ state: 'not_installed', path: null, engineName: null }),
      corpus: json(corpus(null)),
    })
    render(<SetupStatus lichess={{ kind: 'disconnected' }} />)

    expect(row('Lichess')).toHaveTextContent('Not connected')
    await waitFor(() => expect(row('Chess.com')).toHaveTextContent('No username'))
    await waitFor(() => expect(row('Stockfish')).toHaveTextContent('Not found'))
    await waitFor(() => expect(row('Puzzle library')).toHaveTextContent('Not downloaded'))
    for (const piece of ['Lichess', 'Chess.com', 'Stockfish', 'Puzzle library']) {
      expect(row(piece)).toHaveAttribute('data-mark', 'missing')
    }
  })

  it.each([
    [null, 'Starter puzzles only'],
    [{ phase: 'downloading' }, 'Starter puzzles, downloading the rest…'],
  ])('tells the starter puzzles from the whole library', async (running, text) => {
    const status = corpus({ snapshotDate: '2026-12-01' }, running)
    stub({ corpus: json({ ...status, stored: { ...status.stored, importerVersion: 'starter-pack-v1' } }) })
    render(<SetupStatus lichess={{ kind: 'disconnected' }} />)
    await waitFor(() => expect(row('Puzzle library')).toHaveTextContent(text))
  })

  it('counts the built-in Stockfish as set up while it stands in', async () => {
    stub({ engine: json({ state: 'not_installed', path: null, engineName: null, browserStandsIn: true }) })
    render(<SetupStatus lichess={{ kind: 'disconnected' }} />)

    await waitFor(() => expect(row('Stockfish')).toHaveTextContent('Using the built-in Stockfish'))
    expect(row('Stockfish')).toHaveAttribute('data-mark', 'ready')
  })

  it('says a piece is unknown while it is checked, when its check fails, or when it is not working', async () => {
    stub({
      chesscom: json({ error: 'internal' }, 500),
      engine: json({ state: 'not_responding', path: '/opt/homebrew/bin/stockfish', engineName: null }),
      corpus: json(corpus(null, { phase: 'downloading' })),
    })
    render(<SetupStatus lichess={{ kind: 'unavailable' }} />)

    expect(row('Lichess')).toHaveTextContent('Lichess cannot be reached')
    expect(row('Lichess')).toHaveAttribute('data-mark', 'unknown')
    await waitFor(() => expect(row('Chess.com')).toHaveTextContent('Could not be checked'))
    expect(row('Chess.com')).toHaveAttribute('data-mark', 'unknown')
    await waitFor(() => expect(row('Stockfish')).toHaveTextContent('Found, but not working'))
    expect(row('Stockfish')).toHaveAttribute('data-mark', 'missing')
    await waitFor(() => expect(row('Puzzle library')).toHaveTextContent('Downloading…'))
    expect(row('Puzzle library')).toHaveAttribute('data-mark', 'unknown')
  })

  it('shows Checking… until the answers arrive', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => undefined)))
    render(<SetupStatus lichess={{ kind: 'checking' }} />)
    for (const piece of ['Lichess', 'Chess.com', 'Stockfish', 'Puzzle library']) {
      expect(row(piece)).toHaveTextContent('Checking…')
    }
  })
})

function row(piece: string) {
  const list = screen.getByRole('heading', { name: 'What is set up' }).parentElement!
  return within(list).getByText(piece, { selector: 'dt' }).parentElement!
}

function stub(answers: Answers) {
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => {
    const url = requestUrl(input)
    if (url === '/api/chesscom/player' && answers.chesscom) return answers.chesscom
    if (url === '/api/engine' && answers.engine) return answers.engine
    if (url === '/api/admin/puzzle-corpus' && answers.corpus) return answers.corpus
    throw new Error(`Unexpected request: ${url}`)
  })))
}

function corpus(stored: { snapshotDate: string } | null, running: { phase: string } | null = null) {
  return {
    storage: {
      databaseBytes: 1_200_000, usableBytes: 60_000_000_000, requiredFreeBytes: 6_442_450_944,
      reclaimableBytes: 200_000, compactFreeBytes: 2_000_000,
    },
    stored: stored === null ? null : {
      snapshotDate: stored.snapshotDate,
      sourceUrl: 'https://database.lichess.org/lichess_db_puzzle.csv.zst',
      downloadChecksum: 'a'.repeat(64),
      importerVersion: 'puzzle-corpus-v1',
      recordCount: 6_193_530,
      importedAt: '2026-11-19T10:10:00Z',
    },
    lastCheck: null,
    latestImport: running === null ? null : {
      id: 1,
      phase: running.phase,
      failureCode: null,
      snapshotDate: '2026-12-01',
      sourceBytes: 309_751_173,
      downloadedBytes: 100_000_000,
      consumedBytes: 0,
      processedRecords: 0,
      insertedPuzzles: 0,
      updatedPuzzles: 0,
      unchangedPuzzles: 0,
      rejectedRecords: 0,
      conflictingRecords: 0,
      removedPuzzles: 0,
      retainedPuzzles: 0,
      sourceDeleted: false,
      startedAt: '2026-12-17T10:00:00Z',
      updatedAt: '2026-12-17T10:00:05Z',
      completedAt: null,
    },
    issues: [],
    compaction: null,
  }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
