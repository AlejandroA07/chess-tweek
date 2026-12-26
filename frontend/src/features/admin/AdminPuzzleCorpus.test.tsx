import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '../../test/render'
import { AdminPuzzleCorpus } from './AdminPuzzleCorpus'
import { type CorpusImport, type CorpusStatus, type LibraryFilter, type LibraryPreview } from '../puzzles/puzzleCorpus'

function ok(body: unknown): Partial<Response> {
  return { ok: true, status: 200, json: () => Promise.resolve(body) }
}

function failed(status: number, error: string): Partial<Response> {
  return { ok: false, status, json: () => Promise.resolve({ error }) }
}

function stubFetch(...responses: Array<Partial<Response>>) {
  const fetchMock = vi.fn()
  for (const response of responses) fetchMock.mockResolvedValueOnce(response)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const checksum = 'a'.repeat(64)

const whole: LibraryFilter = { lowRating: null, highRating: null, maxDeviation: 500, minPopularity: -100, minPlays: 0 }

const storedSnapshot = {
  snapshotDate: '2026-11-01',
  sourceUrl: 'https://database.lichess.org/lichess_db_puzzle.csv.zst',
  downloadChecksum: checksum,
  importerVersion: 'puzzle-corpus-v1',
  recordCount: 6_193_530,
  importedAt: '2026-11-19T10:10:00Z',
}

function previewOf(overrides: Partial<LibraryPreview>): LibraryPreview {
  return { puzzles: null, databaseBytes: null, removedPuzzles: 0, keptForHistory: 0, placesReset: 0, ...overrides }
}

function status(overrides: Partial<CorpusStatus> = {}): CorpusStatus {
  return {
    storage: {
      databaseBytes: 1_200_000, usableBytes: 60_000_000_000, requiredFreeBytes: 6_442_450_944,
      reclaimableBytes: 200_000, compactFreeBytes: 2_000_000,
    },
    stored: null,
    lastCheck: null,
    latestImport: null,
    issues: [],
    compaction: null,
    filter: whole,
    fileKept: false,
    level: { automatic: false, waiting: false, rating: 1500, source: 'default', low: 1250, high: 1550, lichess: null, features: [], unused: [] },
    ...overrides,
  }
}

function importOf(overrides: Partial<CorpusImport> = {}): CorpusImport {
  return {
    id: 1,
    phase: 'downloading',
    failureCode: null,
    snapshotDate: '2026-11-01',
    sourceBytes: 309_751_173,
    downloadedBytes: 100_000_000,
    consumedBytes: 0,
    processedRecords: 0,
    insertedPuzzles: 0,
    updatedPuzzles: 0,
    unchangedPuzzles: 0,
    rejectedRecords: 0,
    conflictingRecords: 0,
    filteredRecords: 0,
    removedPuzzles: 0,
    retainedPuzzles: 0,
    sourceDeleted: false,
    startedAt: '2026-11-19T10:00:00Z',
    updatedAt: '2026-11-19T10:00:05Z',
    completedAt: null,
    ...overrides,
  }
}

const availableCheck = {
  checkedAt: '2026-11-19T10:00:00Z',
  remoteSnapshotDate: '2026-11-01',
  remoteBytes: 309_751_173,
  updateAvailable: true,
}

describe('AdminPuzzleCorpus', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('offers to remove the puzzles of an earlier rating, with their number and size', async () => {
    const level = { ...status().level, unused: [{ low: 1250, high: 1450 }] }
    const fetchMock = stubFetch(
      ok(status({ stored: storedSnapshot, fileKept: true, level })),
      ok({ puzzles: 390_000, bytes: 171_600_000 }),
      ok(status({ stored: storedSnapshot, fileKept: true })),
    )
    render(<AdminPuzzleCorpus onSessionFailure={vi.fn()} />)

    expect(await screen.findByText(/390,000 puzzles, about 171\.6 MB/)).toHaveTextContent('Rated 1250–1449, from an earlier rating')
    expect(fetchMock).toHaveBeenLastCalledWith('/api/admin/puzzle-corpus/unused', expect.objectContaining({ method: 'GET' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove them' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Remove them' })).not.toBeInTheDocument())
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/admin/puzzle-corpus/unused/removals', expect.objectContaining({ method: 'POST' }))
  })

  it('requires a manual check before the explicit download and shows progress with cancel', async () => {
    const fetchMock = stubFetch(
      ok(status()),
      ok(status({ lastCheck: availableCheck })),
      ok(status({ lastCheck: availableCheck, latestImport: importOf() })),
      ok(status({ lastCheck: availableCheck, latestImport: importOf({ phase: 'importing', consumedBytes: 160_000_000 }) })),
      ok(status({ lastCheck: availableCheck, latestImport: importOf({ phase: 'paused', failureCode: 'cancelled' }) })),
    )

    render(<AdminPuzzleCorpus onSessionFailure={vi.fn()} />)

    expect(await screen.findByText('None yet')).toBeInTheDocument()
    const start = screen.getByRole('button', { name: 'Download and import' })
    expect(start).toBeDisabled()
    expect(screen.getByText('Check for update first.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Check for update' }))
    expect(await screen.findByText(/An update is available\./)).toBeInTheDocument()
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/admin/puzzle-corpus/update-checks',
      expect.objectContaining({ method: 'POST', credentials: 'same-origin' }),
    )
    expect(fetchMock).toHaveBeenCalledTimes(2)

    fireEvent.click(screen.getByRole('button', { name: 'Download and import' }))
    expect(await screen.findByText('Downloading 100 MB of 309.8 MB')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/admin/puzzle-corpus/imports',
      expect.objectContaining({ method: 'POST' }),
    )
    expect(screen.getByRole('button', { name: 'Check for update' })).toBeDisabled()
    expect(screen.getByText('Check for update is available again when this import stops.')).toBeInTheDocument()

    expect(await screen.findByText(/51% of the file read/, {}, { timeout: 2_500 })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel import' }))
    expect(await screen.findByText(/You cancelled the import\./)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Resume import' })).toBeEnabled()
  })

  it('needs no zstd program: a checked update can be imported right away', async () => {
    stubFetch(ok(status({ lastCheck: availableCheck })))

    render(<AdminPuzzleCorpus onSessionFailure={vi.fn()} />)

    expect(await screen.findByRole('button', { name: 'Download and import' })).toBeEnabled()
    expect(screen.queryByText(/zstd/)).not.toBeInTheDocument()
  })

  it('checks and compacts the database, following it until it finishes', async () => {
    const running = { bytesBefore: 1_200_000, bytesAfter: null, finishedAt: null }
    const fetchMock = stubFetch(
      ok(status({ lastCheck: availableCheck })),
      ok(status({ lastCheck: availableCheck, compaction: { phase: 'checking', ...running } })),
      ok(status({
        lastCheck: availableCheck,
        compaction: {
          phase: 'compacted', bytesBefore: 1_200_000, bytesAfter: 1_000_000, finishedAt: '2026-11-19T10:00:00Z',
        },
      })),
    )

    render(<AdminPuzzleCorpus onSessionFailure={vi.fn()} />)

    expect(await screen.findByText(/about 200 KB now/)).toHaveTextContent('needs 2 MB of free disk space')
    fireEvent.click(screen.getByRole('button', { name: 'Check and compact' }))
    expect(await screen.findByText('Checking the database for damage')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/admin/puzzle-corpus/compactions',
      expect.objectContaining({ method: 'POST', credentials: 'same-origin' }),
    )
    expect(screen.getByRole('button', { name: 'Check and compact' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Download and import' })).toBeDisabled()

    expect(await screen.findByText(/went from 1\.2 MB to 1 MB/, {}, { timeout: 2_500 })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Check and compact' })).toBeEnabled()
  })

  it('says how much space compacting needs, and that a damaged database was left alone', async () => {
    stubFetch(
      ok(status({
        compaction: {
          phase: 'damaged', bytesBefore: 1_200_000, bytesAfter: null, finishedAt: '2026-11-19T10:00:00Z',
        },
      })),
      failed(409, 'insufficient_disk'),
    )

    render(<AdminPuzzleCorpus onSessionFailure={vi.fn()} />)

    expect(await screen.findByText(/It was not compacted or changed/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Check and compact' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Compacting needs 2 MB free.')
  })

  it('shows the stored snapshot provenance and the records that were not imported', async () => {
    stubFetch(ok(status({
      stored: storedSnapshot,
      lastCheck: { ...availableCheck, updateAvailable: false },
      latestImport: importOf({
        phase: 'verified',
        processedRecords: 6_193_531,
        insertedPuzzles: 6_193_518,
        unchangedPuzzles: 12,
        conflictingRecords: 1,
        sourceDeleted: true,
        completedAt: '2026-11-19T10:10:00Z',
      }),
      issues: [{ recordNumber: 42, kind: 'conflict', externalId: 'xrHJJ', reason: 'immutable_conflict' }],
    })))

    render(<AdminPuzzleCorpus onSessionFailure={vi.fn()} />)

    expect(await screen.findByText('6,193,530')).toBeInTheDocument()
    expect(screen.getByText(checksum)).toBeInTheDocument()
    expect(screen.getByText(/The downloaded file was deleted\./)).toBeInTheDocument()
    expect(screen.getByText('The stored snapshot is already current.')).toBeInTheDocument()
    const table = screen.getByRole('table')
    expect(within(table).getByText('xrHJJ')).toBeInTheDocument()
    expect(within(table).getByText('Different position or solution for a stored ID; stored Puzzle kept'))
      .toBeInTheDocument()
  })

  it('reports refused starts and failed checks without losing the current status', async () => {
    stubFetch(
      ok(status({ lastCheck: availableCheck })),
      failed(409, 'insufficient_disk'),
      failed(502, 'update_check_failed'),
    )

    render(<AdminPuzzleCorpus onSessionFailure={vi.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Download and import' }))
    expect(await screen.findByText(/There is not enough free disk space\. The import needs the download plus about 6\.4 GB free\./))
      .toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Check for update' }))
    expect(await screen.findByText('Lichess could not be reached for the file details. Nothing changed; try again later.'))
      .toBeInTheDocument()
    expect(screen.getByText(/An update is available\./)).toBeInTheDocument()
  })

  it('explains a failed snapshot without offering resume', async () => {
    stubFetch(ok(status({ latestImport: importOf({ phase: 'failed', failureCode: 'source_changed' }) })))

    render(<AdminPuzzleCorpus onSessionFailure={vi.fn()} />)

    expect(await screen.findByText(/Lichess published a different file during the download/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Resume import' })).not.toBeInTheDocument()
  })

  it('asks what to keep after the first download, and applies the choice only after its preview', async () => {
    const waiting = importOf({ phase: 'paused', failureCode: 'filter_needed', downloadedBytes: 309_751_173 })
    const fetchMock = stubFetch(
      ok(status({ filter: null, lastCheck: availableCheck })),
      ok(status({ filter: null, lastCheck: availableCheck, latestImport: waiting })),
      ok(previewOf({ puzzles: 612_345, databaseBytes: 290_000_000 })),
      ok(status({ filter: null, latestImport: importOf({ phase: 'importing' }) })),
    )

    render(<AdminPuzzleCorpus onSessionFailure={vi.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Download' }))

    expect(await screen.findByText(/Choose which Puzzles to keep below/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Resume import' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Keep these Puzzles' })).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Ratings'), { target: { value: 'range' } })
    fireEvent.change(screen.getByLabelText('Quality'), { target: { value: 'standard' } })
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))

    expect(await screen.findByText('Keeps 612,345 Puzzles. The database will hold about 290 MB.')).toBeInTheDocument()
    expect(fetchMock.mock.lastCall?.[0]).toBe('/api/admin/puzzle-corpus/preview'
      + '?lowRating=1400&highRating=1800&maxDeviation=90&minPopularity=80&minPlays=200')
    fireEvent.click(screen.getByRole('button', { name: 'Keep these Puzzles' }))
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4))
    const [url, init] = fetchMock.mock.lastCall as [string, RequestInit]
    expect(url).toBe('/api/admin/puzzle-corpus/imports')
    expect(JSON.parse(init.body as string)).toEqual({
      lowRating: 1400, highRating: 1800, maxDeviation: 90, minPopularity: 80, minPlays: 200, automatic: false,
    })
  })

  const at1690: CorpusStatus['level'] = {
    automatic: true, waiting: false, rating: 1690, source: 'lichess', low: 1400, high: 1700,
    lichess: { best: 1690, current: 1690, checkedAt: '2026-12-26T10:00:00Z' },
    features: [], unused: [],
  }
  const at1650 = { lowRating: 1400, highRating: 1700, maxDeviation: 90, minPopularity: 80, minPlays: 200 }

  it('recommends the ratings around the owner\'s for the first library, with Standard quality', async () => {
    const waiting = importOf({ phase: 'paused', failureCode: 'filter_needed', downloadedBytes: 309_751_173 })
    const fetchMock = stubFetch(
      ok(status({ filter: null, latestImport: waiting, level: at1690 })),
      ok(previewOf({ puzzles: 524_444, databaseBytes: 250_000_000 })),
      ok(status({ filter: null, latestImport: importOf({ phase: 'importing' }), level: at1690 })),
    )

    render(<AdminPuzzleCorpus onSessionFailure={vi.fn()} />)
    expect(await screen.findByLabelText('Ratings')).toHaveValue('level')
    expect(screen.getByLabelText('Quality')).toHaveValue('standard')
    expect(screen.getByText(/Your rating is 1690/)).toHaveTextContent('so the library keeps 1400–1699.')
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Keep these Puzzles' }))
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3))
    const [, init] = fetchMock.mock.lastCall as [string, RequestInit]
    expect(JSON.parse(init.body as string)).toEqual({ ...at1650, automatic: true })
  })

  it('says when the library does not have the ratings yet', async () => {
    stubFetch(ok(status({ stored: storedSnapshot, fileKept: true, filter: at1650, level: { ...at1690, waiting: true } })))
    render(<AdminPuzzleCorpus onSessionFailure={vi.fn()} />)
    expect(await screen.findByText(/The library does not have these ratings yet/)).toBeInTheDocument()
  })

  it('offers a range in steps of 50, which turns the level off', async () => {
    const fetchMock = stubFetch(
      ok(status({ stored: storedSnapshot, fileKept: true, filter: at1650, level: at1690 })),
      ok(previewOf({ puzzles: 500_000, databaseBytes: 240_000_000 })),
      ok(status({ stored: storedSnapshot, fileKept: true, filter: at1650, level: { ...at1690, automatic: false } })),
    )

    render(<AdminPuzzleCorpus onSessionFailure={vi.fn()} />)
    fireEvent.change(await screen.findByLabelText('Ratings'), { target: { value: 'range' } })
    expect(screen.queryByText(/Your rating is/)).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '1750' } })
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Keep these Puzzles' }))
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3))
    const [, init] = fetchMock.mock.lastCall as [string, RequestInit]
    expect(JSON.parse(init.body as string)).toEqual({ ...at1650, highRating: 1750, automatic: false })
  })

  it('warns what a narrower library removes, and keeps the current one on request', async () => {
    const fetchMock = stubFetch(
      ok(status({ stored: storedSnapshot, fileKept: true })),
      ok(previewOf({ puzzles: 600_000, databaseBytes: 290_000_000, removedPuzzles: 5_593_000, keptForHistory: 412, placesReset: 3 })),
    )

    render(<AdminPuzzleCorpus onSessionFailure={vi.fn()} />)
    expect(await screen.findByText('This is what your library keeps now.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Preview' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Quality'), { target: { value: 'strict' } })
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))

    expect(await screen.findByText('Removes 5,593,000 stored Puzzles.')).toBeInTheDocument()
    expect(screen.getByText(/Forgets your place in 3 packages/)).toHaveTextContent('412 Puzzles stay because of your history.')
    expect(screen.getByRole('button', { name: 'Remove and rebuild' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'Keep current library' }))
    expect(screen.queryByText('Removes 5,593,000 stored Puzzles.')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Quality')).toHaveValue('all')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('ends a preview once it is applied, and shows the saved choice when no library is stored', async () => {
    const fetchMock = stubFetch(
      ok(status({ fileKept: true })),
      ok(previewOf({ puzzles: 600_000, databaseBytes: 290_000_000, removedPuzzles: 5_593_000 })),
      failed(409, 'insufficient_disk'),
    )

    render(<AdminPuzzleCorpus onSessionFailure={vi.fn()} />)
    // As after restoring a backup: the choice is saved, the Puzzles are not.
    fireEvent.change(await screen.findByLabelText('Quality'), { target: { value: 'strict' } })
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Remove and rebuild' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('There is not enough free disk space.')
    expect(screen.queryByText('Removes 5,593,000 stored Puzzles.')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove and rebuild' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Preview' })).toBeEnabled()
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('drops a preview when the choice changes, and refuses values out of bounds', async () => {
    stubFetch(
      ok(status({ stored: storedSnapshot })),
      ok(previewOf({ puzzles: 600_000, databaseBytes: 290_000_000 })),
    )

    render(<AdminPuzzleCorpus onSessionFailure={vi.fn()} />)
    fireEvent.change(await screen.findByLabelText('Quality'), { target: { value: 'custom' } })
    fireEvent.change(screen.getByLabelText('Fewest plays'), { target: { value: '500' } })
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
    // The file of an older import is gone, so applying needs a check and a download first.
    expect(await screen.findByText(/it has to be downloaded again\. Check for update first\./)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Keep these Puzzles' })).toBeDisabled()

    fireEvent.change(screen.getByLabelText('Fewest plays'), { target: { value: '-1' } })
    expect(screen.queryByText(/^Keeps 600,000/)).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('plays 0 to 1,000,000')
    expect(screen.getByRole('button', { name: 'Preview' })).toBeDisabled()

    fireEvent.change(screen.getByLabelText('Quality'), { target: { value: 'standard' } })
    fireEvent.change(screen.getByLabelText('Ratings'), { target: { value: 'range' } })
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '1800' } })
    expect(screen.getByRole('alert')).toHaveTextContent('The first rating must be below the last one.')
  })

  it('hands session failures to the shell', async () => {
    stubFetch({ ok: false, status: 401, json: () => Promise.resolve({ error: 'not_connected' }) })
    const onSessionFailure = vi.fn()

    render(<AdminPuzzleCorpus onSessionFailure={onSessionFailure} />)

    await vi.waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
  })
})
