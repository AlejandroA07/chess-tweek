import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { importText, Repertoires } from './Repertoires'
import { positionKey } from './boardPosition'
import { newRepertoireHref, parseRepertoireRoute, repertoireHref } from './repertoireApi'
import { START_FEN } from './openingExplorer'

const AFTER_D4 = 'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1'
const AFTER_D4_D5 = 'rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 2'
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'

type Handler = (url: string, init?: RequestInit) => Response | undefined

function stub(handler: Handler) {
  const requests: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input.toString()
    requests.push(`${init?.method ?? 'GET'} ${decodeURIComponent(url.replace(/\+/g, ' '))}${init?.body ? ` ${String(init.body)}` : ''}`)
    const result = handler(url, init)
    if (result === undefined) throw new Error(`Unexpected request: ${init?.method ?? 'GET'} ${url}`)
    return result
  }))
  return requests
}

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function summary(extra: Record<string, unknown> = {}) {
  return {
    id: 3, name: 'London System', color: 'white', startMoves: [], moveCount: 1, coverageTarget: 1000,
    updatedAt: '2026-12-05T10:00:00Z', ...extra,
  }
}

function repertoire(moves: unknown[] = [{ from: START_FEN, uci: 'd2d4', san: 'd4', to: AFTER_D4, ownerMove: true }]) {
  return { repertoire: summary({ moveCount: moves.length }), startFen: START_FEN, startUci: [], moves }
}

function statistics(moves: { uci: string; san: string; games: number }[], total: number) {
  return {
    opening: null,
    results: { white: total, draws: 0, black: 0 },
    moves: moves.map((move) => ({
      uci: move.uci, san: move.san, averageRating: 1750, results: { white: move.games, draws: 0, black: 0 }, opening: null,
    })),
    topGames: [],
    fetchedAt: '2026-12-05T10:00:00Z',
    stale: false,
  }
}

/** The explorer line, the Lichess games, and the note for the builder's positions. */
function builderHandler(state: { detail: unknown }, extra: Handler = () => undefined): Handler {
  return (url, init) => {
    const own = extra(url, init)
    if (own !== undefined) return own
    if (url === '/api/repertoires/3') return response(state.detail)
    if (url.startsWith('/api/explorer/line')) {
      const moves = new URL(url, 'http://localhost').searchParams.get('moves')
      if (moves === null) return response({ start: START_FEN, moves: [], fen: START_FEN })
      if (moves === 'd2d4') return response({ start: START_FEN, moves: [{ uci: 'd2d4', san: 'd4', fen: AFTER_D4 }], fen: AFTER_D4 })
      if (moves === 'd2d4,d7d5') {
        return response({
          start: START_FEN,
          moves: [{ uci: 'd2d4', san: 'd4', fen: AFTER_D4 }, { uci: 'd7d5', san: 'd5', fen: AFTER_D4_D5 }],
          fen: AFTER_D4_D5,
        })
      }
    }
    if (url.startsWith('/api/explorer/lichess')) {
      const fen = new URL(url, 'http://localhost').searchParams.get('fen')
      if (fen === AFTER_D4) return response(statistics([{ uci: 'd7d5', san: 'd5', games: 30_000 }, { uci: 'g8f6', san: 'Nf6', games: 20_000 }, { uci: 'b7b5', san: 'b5', games: 500 }], 60_000))
      return response(statistics([{ uci: 'd2d4', san: 'd4', games: 60_000 }, { uci: 'e2e4', san: 'e4', games: 40_000 }], 100_000))
    }
    if (url.startsWith('/api/explorer/notes')) return response({ note: null })
    return undefined
  }
}

describe('Repertoires', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    window.location.hash = ''
  })

  it('parses only well-formed repertoire routes', () => {
    expect(parseRepertoireRoute('#/openings/repertoires')).toEqual({ kind: 'list', start: [] })
    expect(parseRepertoireRoute('#/openings/repertoires/new/line/e2e4,c7c6')).toEqual({ kind: 'list', start: ['e2e4', 'c7c6'] })
    expect(parseRepertoireRoute('#/openings/repertoires/12')).toEqual({ kind: 'builder', id: 12, moves: [] })
    expect(parseRepertoireRoute('#/openings/repertoires/12/line/d2d4,d7d5')).toEqual({ kind: 'builder', id: 12, moves: ['d2d4', 'd7d5'] })
    expect(parseRepertoireRoute('#/openings/repertoires/0')).toBeNull()
    expect(parseRepertoireRoute('#/openings/repertoires/12/line/d2d9')).toBeNull()
    expect(parseRepertoireRoute('#/openings/repertoires/new/line/')).toBeNull()
    expect(parseRepertoireRoute('#/openings/explore')).toBeNull()
    expect(repertoireHref(4, ['e2e4'])).toBe('#/openings/repertoires/4/line/e2e4')
    expect(newRepertoireHref([])).toBe('#/openings/repertoires')
    expect(positionKey(AFTER_D4)).toBe('rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq -')
  })

  it('lists the repertoires and creates one from an Explorer position as the other colour', async () => {
    const requests = stub((url, init) => {
      if (url === '/api/repertoires' && init?.method === 'POST') return response(repertoire([]), 201)
      if (url === '/api/repertoires') {
        return response({ repertoires: [summary({ moveCount: 5 }), summary({ id: 4, name: 'Caro-Kann Defense', color: 'black', startMoves: ['e4'] })], limit: 50 })
      }
      if (url.startsWith('/api/explorer/line')) return response({ start: START_FEN, moves: [{ uci: 'e2e4', san: 'e4', fen: AFTER_E4 }], fen: AFTER_E4 })
      return undefined
    })
    render(<Repertoires route={{ kind: 'list', start: ['e2e4'] }} onSessionFailure={vi.fn()} />)

    const list = await screen.findByRole('list')
    expect(within(list).getByRole('link', { name: 'London System' })).toHaveAttribute('href', '#/openings/repertoires/3')
    expect(within(list).getByText('5 prepared moves · covered below 1,000 games')).toBeInTheDocument()
    expect(within(list).getByText('After 1. e4')).toBeInTheDocument()
    expect(await screen.findByText('After 1. e4', { selector: 'p span' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Black' })).toBeChecked()

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '  Scandinavian  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create repertoire' }))
    await waitFor(() => expect(window.location.hash).toBe('#/openings/repertoires/3'))
    expect(requests).toContain('POST /api/repertoires {"name":"Scandinavian","color":"black","startMoves":["e2e4"]}')
  })

  it('names a taken name and keeps the form', async () => {
    stub((url, init) => {
      if (url === '/api/repertoires' && init?.method === 'POST') return response({ error: 'repertoire_name_taken' }, 409)
      if (url === '/api/repertoires') return response({ repertoires: [], limit: 50 })
      return undefined
    })
    render(<Repertoires route={{ kind: 'list', start: [] }} onSessionFailure={vi.fn()} />)
    expect(await screen.findByText('No repertoires yet. Make one below.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'London System' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create repertoire' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('You already have a repertoire with this name.')
    expect(screen.getByLabelText('Name')).toHaveValue('London System')
  })

  it('marks prepared replies, gaps, and rare replies, and adds a played reply to the repertoire', async () => {
    const state = { detail: repertoire() as unknown }
    const requests = stub(builderHandler(state, (url, init) => {
      if (url === '/api/repertoires/3/moves' && init?.method === 'POST') {
        state.detail = repertoire([
          { from: START_FEN, uci: 'd2d4', san: 'd4', to: AFTER_D4, ownerMove: true },
          { from: AFTER_D4, uci: 'd7d5', san: 'd5', to: AFTER_D4_D5, ownerMove: false },
        ])
        return response(state.detail)
      }
      return undefined
    }))
    render(<Repertoires route={{ kind: 'builder', id: 3, moves: ['d2d4'] }} onSessionFailure={vi.fn()} />)

    expect(await screen.findByText('Opponent to move: no replies prepared yet. Play the replies you want to be ready for.')).toBeInTheDocument()
    const table = await screen.findByRole('table', { name: 'Moves played in Lichess Rapid games rated 1600–1999' })
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows.map((row) => within(row).getAllByRole('cell').at(-1)!.textContent)).toEqual(['Gap', 'Gap', 'Below target'])
    expect(requests.some((request) => request.includes('/api/explorer/lichess') && request.includes('speeds=rapid') && request.includes('ratings=1600,1800'))).toBe(true)

    fireEvent.click(within(table).getByRole('button', { name: 'Play d5' }))
    await waitFor(() => expect(window.location.hash).toBe('#/openings/repertoires/3/line/d2d4,d7d5'))
    expect(requests).toContain(`POST /api/repertoires/3/moves {"fen":"${AFTER_D4}","uci":"d7d5"}`)
  })

  it('says when the owner already prepared another move and still shows the played line', async () => {
    const state = { detail: repertoire() as unknown }
    stub(builderHandler(state, (url, init) => {
      if (url === '/api/repertoires/3/moves' && init?.method === 'POST') return response({ error: 'move_already_prepared' }, 409)
      return undefined
    }))
    render(<Repertoires route={{ kind: 'builder', id: 3, moves: [] }} onSessionFailure={vi.fn()} />)
    expect(await screen.findByText('Your move: you play 1. d4.')).toBeInTheDocument()
    const table = await screen.findByRole('table')
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent('Your move')

    // Without adding moves, a different first move only explores.
    fireEvent.click(screen.getByRole('checkbox', { name: 'Add the moves I play to the repertoire' }))
    fireEvent.click(within(table).getByRole('button', { name: 'Play e4' }))
    await waitFor(() => expect(window.location.hash).toBe('#/openings/repertoires/3/line/e2e4'))
  })

  it('checks coverage and goes to the next and the biggest gap', async () => {
    const state = { detail: repertoire() as unknown }
    stub(builderHandler(state, (url) => {
      if (url === '/api/repertoires/3/coverage') {
        return response({
          target: 1000, startGames: 100_000, coveredPercent: 71, stop: 'complete', retryAfterSeconds: null, checkedPositions: 6,
          gaps: [
            { kind: 'reply', path: ['d2d4'], fen: AFTER_D4, uci: 'e7e6', san: 'e6', games: 9000 },
            { kind: 'own_move', path: ['d2d4', 'd7d5'], fen: AFTER_D4_D5, uci: null, san: null, games: 15000 },
            { kind: 'unlisted', path: ['d2d4'], fen: AFTER_D4, uci: null, san: null, games: 4000 },
          ],
        })
      }
      return undefined
    }))
    render(<Repertoires route={{ kind: 'builder', id: 3, moves: [] }} onSessionFailure={vi.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Check coverage' }))

    expect(await screen.findByText('71%')).toBeInTheDocument()
    expect(screen.getByText(/3 gaps · 6 positions checked/)).toBeInTheDocument()
    const gaps = screen.getByRole('list', { name: 'Gaps, in repertoire order' })
    expect(within(gaps).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'No answer to 1… e69,000 games', 'No move prepared after 2 moves15,000 games',
      'Rarer replies Lichess does not list, after 1 move4,000 games',
    ])

    fireEvent.click(screen.getByRole('button', { name: 'Go to biggest gap' }))
    expect(window.location.hash).toBe('#/openings/repertoires/3/line/d2d4,d7d5')
    // The replies Lichess leaves out open at the position they are played from.
    fireEvent.click(screen.getByRole('button', { name: 'Go to next gap' }))
    expect(window.location.hash).toBe('#/openings/repertoires/3/line/d2d4')
    fireEvent.click(screen.getByRole('button', { name: 'Go to next gap' }))
    expect(window.location.hash).toBe('#/openings/repertoires/3/line/d2d4,e7e6')
  })

  it('says the check stopped when Lichess asks to slow down', async () => {
    const state = { detail: repertoire() as unknown }
    stub(builderHandler(state, (url) => url === '/api/repertoires/3/coverage'
      ? response({ target: 1000, startGames: 100_000, coveredPercent: 40, stop: 'rate_limited', retryAfterSeconds: 60, checkedPositions: 3, gaps: [] })
      : undefined))
    render(<Repertoires route={{ kind: 'builder', id: 3, moves: [] }} onSessionFailure={vi.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Check coverage' }))
    expect(await screen.findByText('Lichess asked Chess Tweek to slow down, so the check stopped. Check again in 60 seconds to continue.')).toBeInTheDocument()
    // A stopped check has not found every gap, so its share is only an upper bound.
    expect(screen.getByText(/At most/)).toHaveTextContent('At most 40% covered so far · no gaps · 3 positions checked')
    expect(screen.getByText('Gaps in the positions not checked yet are not counted, so the real share may be lower.')).toBeInTheDocument()
  })

  it('removes a prepared move after confirming, and passes a lost session to the app', async () => {
    const state = { detail: repertoire() as unknown }
    const onSessionFailure = vi.fn()
    const requests = stub(builderHandler(state, (url, init) => {
      if (url.startsWith('/api/repertoires/3/moves?') && init?.method === 'DELETE') return response(repertoire([]))
      if (url === '/api/repertoires/3/coverage') return response({ error: 'not_connected' }, 401)
      return undefined
    }))
    render(<Repertoires route={{ kind: 'builder', id: 3, moves: [] }} onSessionFailure={onSessionFailure} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }))
    expect(screen.getByRole('button', { name: 'Keep move' })).toHaveFocus()
    fireEvent.click(within(screen.getByRole('group', { name: 'Remove d4' })).getByRole('button', { name: 'Remove' }))
    expect(await screen.findByText('Your move: nothing prepared yet. Play the move you want to prepare.')).toBeInTheDocument()
    expect(requests.some((request) => request.startsWith('DELETE /api/repertoires/3/moves?') && request.includes('uci=d2d4'))).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Check coverage' }))
    await waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
  })

  it('imports a PGN and reports what happened in words', async () => {
    const state = { detail: repertoire() as unknown }
    const requests = stub(builderHandler(state, (url, init) => {
      if (url === '/api/repertoires/3/import' && init?.method === 'POST') {
        return response({
          detail: repertoire(), games: 1, added: 4, alreadyThere: 1, skippedAlternatives: 1, notesAdded: 2, notesKept: 1,
          illegalLines: 0, truncated: false,
        })
      }
      return undefined
    }))
    render(<Repertoires route={{ kind: 'builder', id: 3, moves: [] }} onSessionFailure={vi.fn()} />)
    expect(await screen.findByRole('link', { name: 'Export as PGN' })).toHaveAttribute('href', '/api/repertoires/3/export')

    fireEvent.change(screen.getByLabelText('Or paste PGN'), { target: { value: '1. d4 d5 2. Bf4 *' } })
    fireEvent.click(screen.getByRole('button', { name: 'Import' }))
    expect(await screen.findByText(/^Read 1 game\. Added 4 moves \(1 already there\)\./)).toBeInTheDocument()
    expect(requests).toContain('POST /api/repertoires/3/import {"pgn":"1. d4 d5 2. Bf4 *"}')
    expect(screen.getByLabelText('Or paste PGN')).toHaveValue('')
  })

  it('words an import plainly', () => {
    expect(importText({
      detail: repertoire() as never, games: 2, added: 1, alreadyThere: 0, skippedAlternatives: 0, notesAdded: 0,
      notesKept: 0, illegalLines: 2, truncated: true,
    })).toBe('Read 2 games. Added 1 move. 0 comments became notes. 2 lines stopped at a move that could not be read. The repertoire reached 5,000 moves, so the rest was left out.')
  })
})
