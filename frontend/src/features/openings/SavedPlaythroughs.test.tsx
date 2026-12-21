import { fireEvent, screen, waitFor, within, renderWithRouter } from '../../test/render'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseSavedPlaythroughRoute, SavedPlaythroughPage, SavedPlaythroughsPanel, savedPlaythroughHref } from './SavedPlaythroughs'
import { requestUrl, settle } from '../../test/fetchStub'

const BF4 = 'rnbqkbnr/ppp1pppp/8/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR b KQkq - 1 2'
const NF6 = { uci: 'g8f6', san: 'Nf6', fen: 'rnbqkb1r/ppp1pppp/5n2/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR w KQkq - 2 3' }
const E3 = { uci: 'e2e3', san: 'e3', fen: 'rnbqkb1r/ppp1pppp/5n2/3p4/3P1B2/4P3/PPP2PPP/RN1QKBNR b KQkq - 0 3' }

const SUMMARY = {
  id: 7, title: 'London System', startFen: BF4, ownerSide: 'black', plies: 2,
  inaccuracies: 0, mistakes: 1, blunders: 0, savedAt: '2026-12-01T20:00:00Z',
}

function opened() {
  return {
    playthrough: SUMMARY,
    moves: [
      {
        move: NF6, by: 'owner', theory: true, lichessFailed: false,
        judgement: {
          playedBest: false, label: 'mistake', mateEvent: 'none', lossPercentagePoints: 20,
          whiteExpectedBefore: 1000, whiteExpectedAfter: 1400,
          scoreBefore: { centipawns: -20, mate: null }, bestLine: [{ uci: 'c7c5', san: 'c5', fen: 'rnbqkbnr/pp2pppp/8/2pp4/3P1B2/8/PPP1PPPP/RN1QKBNR w KQkq - 0 3' }],
          scoreAfter: { centipawns: 80, mate: null }, answerLine: [E3], ending: 'none',
          review: {
            ply: 4, san: 'Nf6', uci: 'g8f6', fenBefore: BF4, phase: 'opening', pass: 'quick', label: 'mistake',
            mateEvent: 'none', playedBest: false, bestMove: 'c7c5', bestMoveSan: 'c5', expectedBefore: 1000,
            expectedAfter: 600, loss: 400, afterTerminal: 'none', before: [], after: [], tactics: [], positional: null,
            onlyMove: null,
          },
        },
      },
      {
        move: E3, by: 'other', theory: true, lichessFailed: false,
        reply: { ...E3, source: 'masters', games: 40, ending: 'none', evaluation: { whiteExpected: 1200, centipawns: 45, mate: null } },
      },
    ],
  }
}

type Handler = (url: string, method: string) => Response | undefined

function stub(handler: Handler) {
  const requests: string[] = []
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
    const url = requestUrl(input)
    const method = init?.method ?? 'GET'
    requests.push(`${method} ${url}`)
    const result = handler(url, method)
    if (result === undefined) throw new Error(`Unexpected request: ${method} ${url}`)
    return result
  })))
  return requests
}

function response(body: unknown, status = 200) {
  return status === 204
    ? new Response(null, { status })
    : new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Saved playthroughs', () => {
  it('parses saved playthrough routes', () => {
    expect(savedPlaythroughHref(7)).toBe('#/openings/playthrough/7')
    expect(parseSavedPlaythroughRoute('#/openings/playthrough/7')).toBe(7)
    expect(parseSavedPlaythroughRoute('#/openings/playthrough/0')).toBeNull()
    expect(parseSavedPlaythroughRoute('#/openings/playthrough/7x')).toBeNull()
    expect(parseSavedPlaythroughRoute('#/openings/study')).toBeNull()
  })

  it('lists saved playthroughs on their Games page and deletes one after confirming', async () => {
    const requests = stub((url, method) => {
      if (url === '/api/playthroughs') return response({ playthroughs: [SUMMARY] })
      if (url === '/api/playthroughs/7' && method === 'DELETE') return response(null, 204)
      return undefined
    })
    renderWithRouter(<SavedPlaythroughsPanel onSessionFailure={vi.fn()} />)

    const link = await screen.findByRole('link', { name: 'London System' })
    expect(link).toHaveAttribute('href', '#/openings/playthrough/7')
    expect(screen.getByText(/You played Black · 2 moves · 1 mistake · saved Dec 1, 2026/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Delete London System/ }))
    expect(screen.getByRole('button', { name: 'Keep playthrough' })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText(/No saved playthroughs yet/)).toBeInTheDocument()
    expect(requests).toContain('DELETE /api/playthroughs/7')
    // The page title names the list, so the panel has no heading or introduction of its own.
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Saved playthroughs' })).toHaveFocus()
  })

  it('opens a saved playthrough where it ended, with its verdicts, without asking Stockfish again', async () => {
    const requests = stub((url) => url === '/api/playthroughs/7' ? response(opened()) : undefined)
    renderWithRouter(<SavedPlaythroughPage id={7} onSessionFailure={vi.fn()} />)

    expect(await screen.findByRole('heading', { name: 'London System' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: /Playthrough board: after 3. e3: Black to move: You play Black/ })).toBeInTheDocument()
    const moves = screen.getByRole('heading', { name: 'Moves' }).nextElementSibling as HTMLElement
    expect(within(moves).getAllByRole('button').map((button) => button.textContent)).toEqual(['2… Nf6', '3. e3'])
    expect(within(moves).getByText('Mistake')).toBeInTheDocument()
    expect(screen.getByText(/This line is saved in/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to Saved Playthroughs' })).toHaveAttribute('href', '#/games/playthroughs')
    await waitFor(() => expect(requests).toEqual(['GET /api/playthroughs/7']))
  })

  it('says when a saved playthrough is gone', async () => {
    stub(() => response({ error: 'playthrough_not_found' }, 404))
    renderWithRouter(<SavedPlaythroughPage id={7} onSessionFailure={vi.fn()} />)

    expect(await screen.findByRole('alert')).toHaveTextContent('This playthrough is no longer saved in Games.')
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })
})
