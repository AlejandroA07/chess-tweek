import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '../../test/render'
import { AdminBackups } from './AdminBackups'
import type { Backup, Backups } from './backups'

function ok(body: unknown, status = 200): Partial<Response> {
  return { ok: true, status, json: () => Promise.resolve(body) }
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

const older: Backup = {
  name: 'chess-tweek-20261220T090000000Z.db', createdAt: '2026-12-20T09:00:00Z', bytes: 18_400_000, beforeRestore: false,
}
const newer: Backup = {
  name: 'chess-tweek-20261222T090000000Z.db', createdAt: '2026-12-22T09:00:00Z', bytes: 19_100_000, beforeRestore: false,
}

function backups(overrides: Partial<Backups> = {}): Backups {
  return { backups: [], kept: 3, pendingRestore: null, lastRestore: null, ...overrides }
}

describe('AdminBackups', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('makes a backup when asked and lists it', async () => {
    const fetchMock = stubFetch(ok(backups()), ok(backups({ backups: [newer] }), 201))
    render(<AdminBackups onSessionFailure={vi.fn()} />)

    expect(await screen.findByText('No backups yet.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Back up now' }))

    expect(await screen.findByText('19.1 MB')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenLastCalledWith('/api/backups', expect.objectContaining({ method: 'POST' }))
    expect(screen.getByText(/newest 3 backups are kept/)).toBeInTheDocument()
  })

  it('restores only after confirming, and only at the next start', async () => {
    const fetchMock = stubFetch(
      ok(backups({ backups: [newer, older] })),
      ok(backups({ backups: [newer, older], pendingRestore: older.name })),
      ok(backups({ backups: [newer, older] })),
    )
    render(<AdminBackups onSessionFailure={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: /Restore the backup from 20 Dec 2026/ }))
    expect(screen.getByText(/A safety backup of your current data is made first/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Keep current data' }))
    expect(fetchMock).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: /Restore the backup from 20 Dec 2026/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Restore at next start' }))

    expect(await screen.findByText(/replaces your data the next time Chess Tweek starts/)).toBeInTheDocument()
    const [, init] = fetchMock.mock.calls[1] as [string, RequestInit]
    expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/backups/restore')
    expect(init.method).toBe('PUT')
    expect(init.body).toBe(JSON.stringify({ backup: older.name }))

    fireEvent.click(screen.getByRole('button', { name: 'Cancel restore' }))
    expect(await screen.findByRole('button', { name: /Restore the backup from 20 Dec 2026/ })).toBeEnabled()
    expect(screen.queryByText(/replaces your data/)).not.toBeInTheDocument()
  })

  it('reports the last restore, successful or not', async () => {
    stubFetch(ok(backups({
      backups: [newer],
      lastRestore: { backup: older.name, safetyBackup: null, at: '2026-12-21T08:00:00Z', failure: 'backup_newer' },
    })))
    render(<AdminBackups onSessionFailure={vi.fn()} />)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'did not happen because the backup was made by a newer version of Chess Tweek. Your data is as it was.')
  })

  it('says when there is no room for a backup', async () => {
    stubFetch(ok(backups()), failed(507, 'insufficient_disk'))
    render(<AdminBackups onSessionFailure={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Back up now' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('not enough free disk space')
  })

  it('offers a retry when backups cannot be loaded', async () => {
    stubFetch(failed(503, 'backup_unavailable'), ok(backups()))
    render(<AdminBackups onSessionFailure={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))

    expect(await screen.findByText('No backups yet.')).toBeInTheDocument()
  })

  it('hands a lost session to the app', async () => {
    stubFetch(failed(401, 'not_connected'))
    const onSessionFailure = vi.fn()
    render(<AdminBackups onSessionFailure={onSessionFailure} />)

    await vi.waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
  })
})
