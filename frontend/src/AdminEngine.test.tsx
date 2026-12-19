import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from './test/render'
import { AdminEngine } from './AdminEngine'
import { ProfileSettings } from './ProfileSettings'

function ok(body: unknown): Partial<Response> {
  return { ok: true, status: 200, json: () => Promise.resolve(body) }
}

function stubFetch(...responses: Array<Partial<Response>>) {
  const fetchMock = vi.fn()
  for (const response of responses) fetchMock.mockResolvedValueOnce(response)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('AdminEngine', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows a found engine and confirms it with Test Engine', async () => {
    const fetchMock = stubFetch(
      ok({ state: 'not_checked', path: '/opt/homebrew/bin/stockfish', engineName: null }),
      ok({ state: 'ready', path: '/opt/homebrew/bin/stockfish', engineName: 'Stockfish 17.1' }),
    )

    render(<AdminEngine onSessionFailure={vi.fn()} />)

    expect(await screen.findByText('Found, not tested')).toBeInTheDocument()
    expect(screen.getByText('/opt/homebrew/bin/stockfish')).toBeInTheDocument()
    expect(screen.getByText('Unknown until tested')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Test Engine' }))

    expect(await screen.findByText('Ready')).toBeInTheDocument()
    expect(screen.getByText('Stockfish 17.1')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/engine/health-checks',
      expect.objectContaining({ method: 'POST', credentials: 'same-origin' }),
    )
  })

  it('explains how to install a missing engine', async () => {
    stubFetch(ok({ state: 'not_installed', path: '/opt/homebrew/bin/stockfish', engineName: null }))

    render(<AdminEngine onSessionFailure={vi.fn()} />)

    expect(await screen.findByText('Not installed')).toBeInTheDocument()
    expect(screen.getByText('brew install stockfish')).toBeInTheDocument()
  })

  it('reports a busy engine without losing the current status', async () => {
    stubFetch(
      ok({ state: 'ready', path: '/opt/homebrew/bin/stockfish', engineName: 'Stockfish 17.1' }),
      { ok: false, status: 409, json: () => Promise.resolve({ error: 'engine_busy' }) },
    )

    render(<AdminEngine onSessionFailure={vi.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Test Engine' }))

    expect(await screen.findByText('Stockfish is busy with another task. Try again when it finishes.'))
      .toBeInTheDocument()
    expect(screen.getByText('Ready')).toBeInTheDocument()
  })

  it('rejects an inconsistent status instead of rendering it', async () => {
    stubFetch(
      ok({ state: 'ready', path: '/opt/homebrew/bin/stockfish', engineName: null }),
      ok({ state: 'not_installed', path: null, engineName: null }),
    )

    render(<AdminEngine onSessionFailure={vi.fn()} />)

    expect(await screen.findByRole('heading', { name: 'Engine status could not be loaded' }))
      .toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('Not installed')).toBeInTheDocument()
  })

  it('runs the benchmark and shows the stored analysis profile', async () => {
    const fetchMock = stubFetch(
      ok({ state: 'ready', path: '/opt/homebrew/bin/stockfish', engineName: 'Stockfish 19', profile: null }),
      ok({
        state: 'ready',
        path: '/opt/homebrew/bin/stockfish',
        engineName: 'Stockfish 19',
        profile: profile(),
      }),
    )

    render(<AdminEngine onSessionFailure={vi.fn()} />)

    expect(await screen.findByText(/No benchmark yet/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Run Benchmark' }))
    expect(screen.getByRole('button', { name: 'Running benchmark…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Test Engine' })).toBeDisabled()

    expect(await screen.findByText('1.05 million nodes/s')).toBeInTheDocument()
    expect(screen.getByText('790,000 nodes · about 0.75 s')).toBeInTheDocument()
    expect(screen.getByText('3,150,000 nodes · about 3 s')).toBeInTheDocument()
    expect(screen.getByText(/2 threads · 256 MB hash · 3 best lines/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Run Benchmark Again' })).toBeEnabled()
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/engine/benchmarks',
      expect.objectContaining({ method: 'POST', credentials: 'same-origin' }),
    )
  })

  it('warns when Stockfish changed after the stored benchmark', async () => {
    stubFetch(ok({
      state: 'ready',
      path: '/opt/homebrew/bin/stockfish',
      engineName: 'Stockfish 20',
      profile: profile(),
    }))

    render(<AdminEngine onSessionFailure={vi.fn()} />)

    expect(await screen.findByText(/Stockfish changed to Stockfish 20 after this benchmark/))
      .toBeInTheDocument()
  })

  it('explains a failed benchmark and keeps the previous profile', async () => {
    stubFetch(
      ok({ state: 'ready', path: '/opt/homebrew/bin/stockfish', engineName: 'Stockfish 19', profile: profile() }),
      { ok: false, status: 502, json: () => Promise.resolve({ error: 'benchmark_failed' }) },
    )

    render(<AdminEngine onSessionFailure={vi.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Run Benchmark Again' }))

    expect(await screen.findByText('The benchmark did not complete, so no profile was saved. Try again.'))
      .toBeInTheDocument()
    expect(screen.getByText('1.05 million nodes/s')).toBeInTheDocument()
  })

  it('rejects a profile whose deep budget is below its quick budget', async () => {
    stubFetch(ok({
      state: 'ready',
      path: '/opt/homebrew/bin/stockfish',
      engineName: 'Stockfish 19',
      profile: { ...profile(), deepNodes: 100_000 },
    }))

    render(<AdminEngine onSessionFailure={vi.fn()} />)

    expect(await screen.findByRole('heading', { name: 'Engine status could not be loaded' }))
      .toBeInTheDocument()
  })

  it('reports a revoked session to the shell', async () => {
    const onSessionFailure = vi.fn()
    stubFetch({ ok: false, status: 401, json: () => Promise.resolve({ error: 'not_connected' }) })

    render(<AdminEngine onSessionFailure={onSessionFailure} />)

    await vi.waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
  })

  it('names the analysis profile apart from Your profile on the Settings page', async () => {
    stubFetch(ok({ state: 'ready', path: '/opt/homebrew/bin/stockfish', engineName: 'Stockfish 17.1' }))

    render(
      <>
        <ProfileSettings
          profile={{ displayName: 'Player', createdAt: '2026-12-16T09:00:00Z', lichessAccount: null }}
          connectedLichess={null}
        />
        <AdminEngine onSessionFailure={vi.fn()} />
      </>,
    )

    expect(await screen.findByRole('region', { name: 'Analysis profile' })).toBeInTheDocument()
    expect(screen.getAllByRole('region', { name: 'Your profile' })).toHaveLength(1)
  })

  it('chooses a Stockfish file and sends its full path', async () => {
    const fetchMock = stubFetch(
      ok({ state: 'not_installed', path: '/opt/homebrew/bin/stockfish', engineName: null, chosen: false }),
      ok({ state: 'ready', path: '/Users/me/sf/stockfish', engineName: 'Stockfish 18', chosen: true }),
    )

    render(<AdminEngine onSessionFailure={vi.fn()} />)
    fireEvent.change(await screen.findByLabelText('Path to Stockfish'), {
      target: { value: '  /Users/me/sf/stockfish ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Use This File' }))

    expect(await screen.findByText('Ready')).toBeInTheDocument()
    expect(screen.getByText('Location, chosen here')).toBeInTheDocument()
    expect(screen.getByText('/Users/me/sf/stockfish')).toBeInTheDocument()
    expect(screen.getByLabelText('Path to Stockfish')).toHaveValue('')
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/engine/location',
      expect.objectContaining({
        method: 'PUT',
        credentials: 'same-origin',
        body: JSON.stringify({ path: '/Users/me/sf/stockfish' }),
      }),
    )
  })

  it('says why a file was not chosen and keeps the current status', async () => {
    stubFetch(
      ok({ state: 'ready', path: '/opt/homebrew/bin/stockfish', engineName: 'Stockfish 17.1' }),
      {
        ok: false,
        status: 422,
        json: () => Promise.resolve({ error: 'location_rejected', state: 'unsupported_engine' }),
      },
    )

    render(<AdminEngine onSessionFailure={vi.fn()} />)
    fireEvent.change(await screen.findByLabelText('Path to Stockfish'), { target: { value: '/usr/bin/true' } })
    fireEvent.click(screen.getByRole('button', { name: 'Use This File' }))

    expect(await screen.findByText('That program did not answer as Stockfish. Nothing was changed.'))
      .toBeInTheDocument()
    expect(screen.getByText('Ready')).toBeInTheDocument()
    expect(screen.getByLabelText('Path to Stockfish')).toHaveValue('/usr/bin/true')
  })

  it('asks for a full path before sending anything', async () => {
    const fetchMock = stubFetch(
      ok({ state: 'not_installed', path: '/opt/homebrew/bin/stockfish', engineName: null }),
    )

    render(<AdminEngine onSessionFailure={vi.fn()} />)
    fireEvent.change(await screen.findByLabelText('Path to Stockfish'), { target: { value: 'stockfish' } })
    fireEvent.click(screen.getByRole('button', { name: 'Use This File' }))

    expect(await screen.findByText('Enter the full path of the Stockfish file, starting with /.'))
      .toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('goes back to finding Stockfish automatically', async () => {
    const fetchMock = stubFetch(
      ok({ state: 'not_installed', path: '/Users/me/gone/stockfish', engineName: null, chosen: true }),
      ok({ state: 'not_checked', path: '/opt/homebrew/bin/stockfish', engineName: null, chosen: false }),
    )

    render(<AdminEngine onSessionFailure={vi.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Find Stockfish Automatically' }))

    expect(await screen.findByText('Found, not tested')).toBeInTheDocument()
    expect(screen.getByText('Location')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Find Stockfish Automatically' })).not.toBeInTheDocument()
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/engine/location',
      expect.objectContaining({ method: 'DELETE', credentials: 'same-origin' }),
    )
  })

  it('offers no way back when nothing was chosen', async () => {
    stubFetch(ok({ state: 'ready', path: '/opt/homebrew/bin/stockfish', engineName: 'Stockfish 17.1' }))

    render(<AdminEngine onSessionFailure={vi.fn()} />)

    expect(await screen.findByText('Ready')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Find Stockfish Automatically' })).not.toBeInTheDocument()
  })
})

function profile() {
  return {
    id: 7,
    engineName: 'Stockfish 19',
    threads: 2,
    hashMb: 256,
    multiPv: 3,
    benchmarkPositions: 6,
    benchmarkNodesPerPosition: 1_000_000,
    nodesPerSecond: 1_050_000,
    quickTargetMs: 750,
    deepTargetMs: 3_000,
    quickNodes: 790_000,
    deepNodes: 3_150_000,
    createdAt: '2026-11-14T09:00:00Z',
  }
}
