import { fireEvent, screen, waitFor, within, renderWithRouter } from '../../test/render'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Repertoires } from './Repertoires'
import { positionKey } from '../../shared/chess/boardPosition'
import { newRepertoireHref, parseRepertoireRoute, repertoireHref } from './repertoireApi'
import { START_FEN } from './openingExplorer'
import { requestBody, requestUrl, settle } from '../../test/fetchStub'

const AFTER_D4 = 'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1'
const AFTER_D4_D5 = 'rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 2'
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'

type Handler = (url: string, init?: RequestInit) => Response | undefined

function stub(handler: Handler) {
  const requests: string[] = []
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
    const url = requestUrl(input)
    requests.push(`${init?.method ?? 'GET'} ${decodeURIComponent(url.replace(/\+/g, ' '))}${init?.body ? ` ${requestBody(init)}` : ''}`)
    const result = handler(url, init)
    if (result === undefined) throw new Error(`Unexpected request: ${init?.method ?? 'GET'} ${url}`)
    return result
  })))
  return requests
}

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function summary(extra: Record<string, unknown> = {}) {
  return {
    id: 3, name: 'London System', subname: '', note: '', color: 'white', startMoves: [], moveCount: 1, coverageTarget: 1000,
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
        return response({ repertoires: [summary({ moveCount: 5 }), summary({ id: 4, name: 'Caro-Kann Defense', subname: 'for blitz', note: 'Play fast.', color: 'black', startMoves: ['e4'] })], limit: 50 })
      }
      if (url.startsWith('/api/explorer/line')) return response({ start: START_FEN, moves: [{ uci: 'e2e4', san: 'e4', fen: AFTER_E4 }], fen: AFTER_E4, opening: "King's Pawn Game" })
      return undefined
    })
    renderWithRouter(<Repertoires route={{ kind: 'list', start: ['e2e4'] }} onSessionFailure={vi.fn()} />)

    const list = await screen.findByRole('list')
    expect(within(list).getByRole('link', { name: 'London System' })).toHaveAttribute('href', '#/openings/repertoires/3')
    expect(within(list).getByText('5 prepared moves · covered below 1,000 games')).toBeInTheDocument()
    expect(within(list).getByText('After 1. e4')).toBeInTheDocument()
    expect(within(list).getByText('for blitz')).toBeInTheDocument()
    expect(within(list).getByText('Play fast.')).toBeInTheDocument()
    expect(await screen.findByText('after 1. e4', { selector: 'p span' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Black' })).toBeChecked()
    // The name is the opening's until the owner writes another one.
    expect(screen.getByLabelText('Name')).toHaveValue("King's Pawn Game")

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '  Scandinavian  ' } })
    fireEvent.change(screen.getByLabelText('Your subname (optional)'), { target: { value: ' sharp ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save repertoire' }))
    await waitFor(() => expect(window.location.hash).toBe('#/openings/repertoires/3'))
    expect(requests).toContain('POST /api/repertoires {"name":"Scandinavian","subname":"sharp","note":"","color":"black","startMoves":["e2e4"],"moves":[]}')
  })

  it('offers Try again when the repertoires could not be loaded, and reads them again', async () => {
    let failing = true
    stub((url) => {
      if (url.startsWith('/api/explorer/line')) return response({ start: START_FEN, moves: [], fen: START_FEN, opening: null })
      if (url !== '/api/repertoires') return undefined
      return failing ? response({ error: 'internal_error' }, 500) : response({ repertoires: [], limit: 50 })
    })
    renderWithRouter(<Repertoires route={{ kind: 'list', start: [] }} onSessionFailure={vi.fn()} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('The repertoires could not be loaded.')
    failing = false
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('No repertoires yet. Make one below.')).toBeInTheDocument()
    expect(screen.queryByText('The repertoires could not be loaded.')).not.toBeInTheDocument()
  })

  it('names a taken name and keeps the form', async () => {
    stub((url, init) => {
      if (url.startsWith('/api/explorer/line')) return response({ start: START_FEN, moves: [{ uci: 'd2d4', san: 'd4', fen: AFTER_D4 }], fen: AFTER_D4, opening: null })
      if (url === '/api/repertoires' && init?.method === 'POST') return response({ error: 'repertoire_name_taken' }, 409)
      if (url === '/api/repertoires') return response({ repertoires: [], limit: 50 })
      return undefined
    })
    renderWithRouter(<Repertoires route={{ kind: 'list', start: ['d2d4'] }} onSessionFailure={vi.fn()} />)
    expect(await screen.findByText('No repertoires yet. Make one below.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save repertoire' })).toBeEnabled())
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'London System' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save repertoire' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('You already have a repertoire with this name and subname.')
    expect(screen.getByLabelText('Name')).toHaveValue('London System')
  })

  it('marks prepared replies, gaps, and rare replies, and saves nothing by itself', async () => {
    const state = { detail: repertoire() as unknown }
    const requests = stub(builderHandler(state))
    renderWithRouter(<Repertoires route={{ kind: 'builder', id: 3, moves: ['d2d4'] }} onSessionFailure={vi.fn()} />)

    expect(await screen.findByText('Opponent to move: no replies prepared yet.')).toBeInTheDocument()
    const table = await screen.findByRole('table', { name: 'Moves played in Lichess Rapid games rated 1600–1999' })
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows.map((row) => within(row).getAllByRole('cell').at(-1)!.textContent)).toEqual(['Gap', 'Gap', 'Below target'])
    expect(requests.some((request) => request.includes('/api/explorer/lichess') && request.includes('speeds=rapid') && request.includes('ratings=1600,1800'))).toBe(true)

    fireEvent.click(within(table).getByRole('button', { name: 'Play d5' }))
    await waitFor(() => expect(window.location.hash).toBe('#/openings/repertoires/3/line/d2d4,d7d5'))
    // A played move is saved only with the Save button.
    expect(requests.some((request) => request.startsWith('POST ') || request.startsWith('DELETE '))).toBe(false)
  })

  it('shows the prepared move and opens it', async () => {
    const state = { detail: repertoire() as unknown }
    stub(builderHandler(state))
    renderWithRouter(<Repertoires route={{ kind: 'builder', id: 3, moves: [] }} onSessionFailure={vi.fn()} />)
    expect(await screen.findByText('Your move: you play 1. d4.')).toBeInTheDocument()
    const table = await screen.findByRole('table')
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent('Your move')

    fireEvent.click(screen.getByRole('button', { name: '1. d4' }))
    expect(window.location.hash).toBe('#/openings/repertoires/3/line/d2d4')
  })

  it('saves the moves on the board that the repertoire does not hold', async () => {
    const after = { from: AFTER_D4, uci: 'd7d5', san: 'd5', to: AFTER_D4_D5, ownerMove: false }
    const d4 = { from: START_FEN, uci: 'd2d4', san: 'd4', to: AFTER_D4, ownerMove: true }
    const state = { detail: repertoire([d4]) as unknown }
    const requests = stub(builderHandler(state, (url, init) =>
      url === '/api/repertoires/3/moves' && init?.method === 'POST' ? response(repertoire([d4, after])) : undefined))
    renderWithRouter(<Repertoires route={{ kind: 'builder', id: 3, moves: ['d2d4', 'd7d5'] }} onSessionFailure={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Save 1… d5' }))
    expect(await screen.findByRole('button', { name: 'Delete 1… d5' })).toBeInTheDocument()
    expect(requests).toContain('POST /api/repertoires/3/moves {"line":["d2d4","d7d5"],"replace":false}')
    expect(screen.queryByRole('button', { name: /^Save 1/ })).not.toBeInTheDocument()
  })

  it('names the move of yours that a new one replaces', async () => {
    const e4 = { from: START_FEN, uci: 'e2e4', san: 'e4', to: AFTER_E4, ownerMove: true }
    const requests = stub(builderHandler({ detail: repertoire([e4]) }, (url, init) =>
      url === '/api/repertoires/3/moves' && init?.method === 'POST' ? response(repertoire()) : undefined))
    renderWithRouter(<Repertoires route={{ kind: 'builder', id: 3, moves: ['d2d4'] }} onSessionFailure={vi.fn()} />)

    expect(await screen.findByText(/You already play 1\. e4 in this line\. Saving replaces it/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Replace with 1. d4' }))
    expect(await screen.findByRole('button', { name: 'Delete 1. d4' })).toBeInTheDocument()
    expect(requests).toContain('POST /api/repertoires/3/moves {"line":["d2d4"],"replace":true}')
  })

  it('asks before deleting a move, and goes back to the position before it', async () => {
    const requests = stub(builderHandler({ detail: repertoire() }, (url, init) =>
      init?.method === 'DELETE' ? response(repertoire([])) : undefined))
    window.location.hash = '#/openings/repertoires/3/line/d2d4'
    renderWithRouter(<Repertoires route={{ kind: 'builder', id: 3, moves: ['d2d4'] }} onSessionFailure={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Delete 1. d4' }))
    const confirm = screen.getByRole('group', { name: 'Delete 1. d4' })
    expect(within(confirm).getByRole('button', { name: 'Keep it' })).toHaveFocus()
    expect(requests.some((request) => request.startsWith('DELETE'))).toBe(false)
    fireEvent.click(within(confirm).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(window.location.hash).toBe('#/openings/repertoires/3'))
    expect(requests).toContain('DELETE /api/repertoires/3/moves?line=d2d4')
  })

  it('checks coverage and goes to the next and the biggest gap', async () => {
    const state = { detail: repertoire() as unknown }
    stub(builderHandler(state, (url) => {
      if (url === '/api/repertoires/3/coverage') {
        return response({
          target: 1000, startGames: 100_000, coveredPercent: 71, stop: 'complete', retryAfterSeconds: null, checkedPositions: 6,
          gaps: [
            { kind: 'reply', path: ['d2d4'], fen: AFTER_D4, afterSan: 'd4', uci: 'e7e6', san: 'e6', games: 9000 },
            { kind: 'own_move', path: ['d2d4', 'd7d5'], fen: AFTER_D4_D5, afterSan: 'd5', uci: null, san: null, games: 15000 },
            { kind: 'unlisted', path: ['d2d4'], fen: AFTER_D4, afterSan: 'd4', uci: null, san: null, games: 4000 },
          ],
        })
      }
      return undefined
    }))
    renderWithRouter(<Repertoires route={{ kind: 'builder', id: 3, moves: [] }} onSessionFailure={vi.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Check coverage' }))

    expect(await screen.findByText('71%')).toBeInTheDocument()
    expect(screen.getByText(/3 gaps · 6 positions checked/)).toBeInTheDocument()
    const gaps = screen.getByRole('list', { name: 'Gaps, in repertoire order' })
    expect(within(gaps).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'No answer to 1… e69,000 games', 'No move prepared after 1… d515,000 games',
      'Rarer replies Lichess does not list, after 1. d44,000 games',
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
    renderWithRouter(<Repertoires route={{ kind: 'builder', id: 3, moves: [] }} onSessionFailure={vi.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Check coverage' }))
    expect(await screen.findByText('Lichess asked Chess Tweek to slow down, so the check stopped. Check again in 60 seconds to continue.')).toBeInTheDocument()
    // A stopped check has not found every gap, so its share is only an upper bound.
    expect(screen.getByText(/At most/)).toHaveTextContent('At most 40% covered so far · no gaps · 3 positions checked')
    expect(screen.getByText('Gaps in the positions not checked yet are not counted, so the real share may be lower.')).toBeInTheDocument()
  })

  it('exports the repertoire, offers no import, and passes a lost session to the app', async () => {
    const state = { detail: repertoire() as unknown }
    const onSessionFailure = vi.fn()
    stub(builderHandler(state, (url) => url === '/api/repertoires/3/coverage' ? response({ error: 'not_connected' }, 401) : undefined))
    renderWithRouter(<Repertoires route={{ kind: 'builder', id: 3, moves: [] }} onSessionFailure={onSessionFailure} />)

    expect(await screen.findByRole('link', { name: 'Export as PGN' })).toHaveAttribute('href', '/api/repertoires/3/export')
    expect(screen.queryByLabelText('Or paste PGN')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Import' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Check coverage' }))
    await waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
    // The check says what it needs instead of going quiet (drive of 2026-12-24).
    expect(await screen.findByText(/Checking coverage needs Lichess\. Connect it in/)).toBeInTheDocument()
  })

  it('says Lichess is needed where its games would be, and the repertoire still shows', async () => {
    const state = { detail: repertoire() as unknown }
    const onSessionFailure = vi.fn()
    stub(builderHandler(state, (url) => url.startsWith('/api/explorer/lichess') ? response({ error: 'not_connected' }, 401) : undefined))
    renderWithRouter(<Repertoires route={{ kind: 'builder', id: 3, moves: ['d2d4'] }} onSessionFailure={onSessionFailure} />)

    expect(await screen.findByText('Opponent to move: no replies prepared yet.')).toBeInTheDocument()
    expect(await screen.findByText(/Needs Lichess\. Connect it in/)).toBeInTheDocument()
    expect(screen.queryByText('Loading Lichess games…')).not.toBeInTheDocument()
    expect(onSessionFailure).toHaveBeenCalledWith('not_connected')
  })
})
