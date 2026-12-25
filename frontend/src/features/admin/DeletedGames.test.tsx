import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '../../test/render'
import { requestUrl, settle } from '../../test/fetchStub'
import { DeletedGames } from './DeletedGames'

describe('Deleted games in Settings', () => {
  afterEach(() => vi.unstubAllGlobals())

  function stub(restoreStatus: () => number, total = 1) {
    const calls: string[] = []
    let games = [game()]
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
      const url = requestUrl(input)
      calls.push(`${init?.method ?? 'GET'} ${url}`)
      if (url.endsWith('/restore')) {
        const status = restoreStatus()
        if (status === 204) games = []
        return new Response(status === 204 ? null : '{}', { status })
      }
      return new Response(JSON.stringify({ total: games.length === 0 ? 0 : total, games }), { status: 200 })
    })))
    return calls
  }

  it('lists each deleted game and restores one, keeping it after a failure', async () => {
    let status = 503
    const calls = stub(() => status)
    render(<DeletedGames onSessionFailure={vi.fn()} />)
    const restore = await screen.findByRole('button', { name: 'Restore game against Rival, played 13 Nov 2026' })
    expect(screen.getByText(/Chess\.com · played 13 Nov 2026 · deleted 20 Dec 2026/)).toBeInTheDocument()

    fireEvent.click(restore)
    expect(await screen.findByRole('alert')).toHaveTextContent('The game could not be restored.')
    status = 204
    fireEvent.click(screen.getByRole('button', { name: /^Restore game/ }))
    expect(await screen.findByText('No deleted games.')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('The game against Rival is back in Games.')
    expect(calls).toContain('POST /api/deleted-games/chesscom/145200000001/restore')
  })

  it('pages through many, and reports a lost session', async () => {
    const calls = stub(() => 401, 30)
    const onSessionFailure = vi.fn()
    render(<DeletedGames onSessionFailure={onSessionFailure} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Next' }))
    await waitFor(() => expect(calls).toContain('GET /api/deleted-games?offset=20&limit=20'))
    fireEvent.click(await screen.findByRole('button', { name: /^Restore game/ }))
    await waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
  })
})

function game() {
  return {
    source: 'chesscom', id: '145200000001', playedAt: '2026-11-13T10:00:00Z', result: 'win', ownerColor: 'white',
    opponentName: 'Rival', deletedAt: '2026-12-20T10:00:00Z',
  }
}
