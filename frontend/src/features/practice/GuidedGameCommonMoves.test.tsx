import { fireEvent, render, screen } from '../../test/render'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CommonMoves } from './GuidedGameCommonMoves'
import { requestUrl, settle } from '../../test/fetchStub'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

describe('CommonMoves', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('asks Lichess again on Try again after a failed read', async () => {
    let reads = 0
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => {
      if (!requestUrl(input).startsWith('/api/explorer/lichess?')) throw new Error('Unexpected request')
      reads += 1
      return reads === 1
        ? new Response(JSON.stringify({ error: 'lichess_unavailable' }), { status: 503 })
        : new Response(JSON.stringify({
          opening: null,
          results: { white: 1200, draws: 0, black: 0 },
          moves: [{ uci: 'e2e4', san: 'e4', averageRating: 1700, results: { white: 1200, draws: 0, black: 0 } }],
          topGames: [],
          fetchedAt: '2026-12-09T10:00:00Z',
          stale: false,
        }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    })))
    render(<CommonMoves fen={START} played={null} title="Most played" onChoose={null} />)

    expect(await screen.findByText('The most played moves could not be loaded from Lichess.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByRole('table')).toHaveTextContent('e4')
    expect(reads).toBe(2)
  })
})
