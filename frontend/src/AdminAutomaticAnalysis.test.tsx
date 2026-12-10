import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { AdminAutomaticAnalysis, AUTOMATIC_POLL_MS } from './AdminAutomaticAnalysis'
import { parseAutomaticStatus } from './automaticAnalysis'

const OFF = {
  state: 'off', eligible: 340, analyzed: 12, skipped: 0, currentSource: null, currentGameId: null,
  pass: null, judged: 0, total: 0, waitReason: null, resumesAt: null, problem: null,
}

function ok(body: unknown): Partial<Response> {
  return { ok: true, status: 200, json: async () => body }
}

function stubFetch(...responses: Array<Partial<Response>>) {
  const fetchMock = vi.fn()
  for (const response of responses) fetchMock.mockResolvedValueOnce(response)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('AdminAutomaticAnalysis', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('is off with the stored progress until turned on', async () => {
    stubFetch(ok(OFF))

    render(<AdminAutomaticAnalysis onSessionFailure={vi.fn()} />)

    expect(await screen.findByText('Off.')).toBeInTheDocument()
    expect(screen.getByText('12 of 340 Chess.com games have your moves analyzed.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Turn On' })).toBeEnabled()
    expect(screen.getByText(/It is off each time Chess Tweek starts/)).toBeInTheDocument()
  })

  it('turns on, follows the game in progress, and turns off', async () => {
    const fetchMock = stubFetch(
      ok(OFF),
      ok({ ...OFF, state: 'waiting', waitReason: 'rest', resumesAt: '2026-12-11T10:01:00Z' }),
      ok({ ...OFF, state: 'analyzing', currentSource: 'chesscom', currentGameId: '123456789', pass: 'quick', judged: 24, total: 41 }),
      ok({ ...OFF, analyzed: 13 }),
    )
    render(<AdminAutomaticAnalysis onSessionFailure={vi.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Turn On' }))

    expect(await screen.findByText(/On: resting between games until/)).toBeInTheDocument()
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/analysis/automatic/start',
      expect.objectContaining({ method: 'POST', credentials: 'same-origin' }),
    )

    expect(await screen.findByText('On: analyzing Chess.com game 123456789, move 24 of 41.', {}, { timeout: AUTOMATIC_POLL_MS + 2_000 }))
      .toBeInTheDocument()
    expect(fetchMock).toHaveBeenNthCalledWith(3, '/api/analysis/automatic', expect.objectContaining({ method: 'GET' }))

    fireEvent.click(screen.getByRole('button', { name: 'Turn Off' }))
    expect(await screen.findByText('Off.')).toBeInTheDocument()
    expect(screen.getByText('13 of 340 Chess.com games have your moves analyzed.')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/analysis/automatic/stop',
      expect.objectContaining({ method: 'POST' }),
    )
  }, 10_000)

  it('stops reading the status once the run is off', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const fetchMock = stubFetch(ok({ ...OFF, state: 'finished', analyzed: 340, skipped: 0 }))

    render(<AdminAutomaticAnalysis onSessionFailure={vi.fn()} />)
    expect(await screen.findByText('Finished.')).toBeInTheDocument()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUTOMATIC_POLL_MS * 3)
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Turn On' })).toBeDisabled()
  })

  it('says why a halted run stopped and offers to turn it on again', async () => {
    stubFetch(ok({ ...OFF, state: 'halted', problem: 'no_profile' }))

    render(<AdminAutomaticAnalysis onSessionFailure={vi.fn()} />)

    expect(await screen.findByText('Stopped: run the engine benchmark below first, then turn this on again.'))
      .toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Turn On' })).toBeEnabled()
  })

  it('says when the owner is using the engine', async () => {
    stubFetch(ok({ ...OFF, state: 'waiting', waitReason: 'owner_using_engine', resumesAt: '2026-12-11T10:03:00Z' }))

    render(<AdminAutomaticAnalysis onSessionFailure={vi.fn()} />)

    expect(await screen.findByText(/On: waiting while you use the engine, until about/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Turn Off' })).toBeInTheDocument()
  })

  it('explains that another account is running it', async () => {
    stubFetch(ok(OFF), { ok: false, status: 409, json: async () => ({ error: 'automatic_analysis_busy' }) })

    render(<AdminAutomaticAnalysis onSessionFailure={vi.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Turn On' }))

    expect(await screen.findByText('Another Lichess account is running automatic analysis.')).toBeInTheDocument()
    expect(screen.getByText('Off.')).toBeInTheDocument()
  })

  it('hands a lost session to the shell', async () => {
    stubFetch({ ok: false, status: 401, json: async () => ({ error: 'not_connected' }) })
    const onSessionFailure = vi.fn()

    render(<AdminAutomaticAnalysis onSessionFailure={onSessionFailure} />)

    await vi.waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
  })

  it('offers a retry when the status cannot be read', async () => {
    stubFetch({ ok: false, status: 503, json: async () => ({ error: 'analysis_unavailable' }) }, ok(OFF))

    render(<AdminAutomaticAnalysis onSessionFailure={vi.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }))

    expect(await screen.findByText('Off.')).toBeInTheDocument()
  })
})

describe('parseAutomaticStatus', () => {
  it('refuses malformed status', () => {
    expect(() => parseAutomaticStatus({ ...OFF, state: 'running' })).toThrow()
    expect(() => parseAutomaticStatus({ ...OFF, analyzed: -1 })).toThrow()
    expect(() => parseAutomaticStatus({ ...OFF, currentGameId: '<script>' })).toThrow()
    expect(() => parseAutomaticStatus({ ...OFF, resumesAt: 'soon' })).toThrow()
    expect(() => parseAutomaticStatus({ ...OFF, problem: 'melted' })).toThrow()
    expect(() => parseAutomaticStatus(null)).toThrow()
  })
})
