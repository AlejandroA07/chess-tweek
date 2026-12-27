import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, renderWithRouter, screen, waitFor, within } from '../../test/render'
import { requestBody, requestUrl, settle } from '../../test/fetchStub'
import { playUci } from '../../shared/chess/boardPosition'
import { RepertoireStudio } from './RepertoireStudio'
import { START_FEN } from './explorerRoutes'
import type { OpeningCard } from './savedOpenings'

const SANS: Record<string, string> = { d2d4: 'd4', e2e4: 'e4', c7c6: 'c6' }
type Saved = { id: number; name: string; subname: string; note: string; color: string }

const LONDON: OpeningCard = { key: 'London_System', name: 'London System', side: 'white', line: [], variations: [], studies: [], repertoires: [] }
const CARO: OpeningCard = { ...LONDON, key: 'Caro-Kann_Defense', name: 'Caro-Kann Defense' }
const rep = (id: number, name: string, subname = ''): Saved => ({ id, name, subname, note: '', color: 'white' })
const summary = (saved: Saved) => ({ ...saved, startMoves: [], moveCount: 1, coverageTarget: 1000, updatedAt: '2026-12-27T10:00:00Z' })

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

/** A server that keeps the cards and repertoires it is given. */
function server(cards: OpeningCard[], repertoires: Saved[], options: { nameTaken?: boolean; failing?: boolean } = {}) {
  const state = { cards, repertoires, created: [] as unknown[], ...options }
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
    const url = requestUrl(input)
    if (url === '/api/openings/cards') {
      if (init?.method === 'PUT') {
        const body = JSON.parse(requestBody(init)) as { cards: OpeningCard[] }
        state.cards = body.cards.map((card) => ({ ...card, line: [] }))
      }
      return json({ cards: state.cards })
    }
    if (url === '/api/repertoires' && init?.method === 'POST') {
      if (state.nameTaken) return json({ error: 'repertoire_name_taken' }, 409)
      const body = JSON.parse(requestBody(init)) as Omit<Saved, 'id'>
      state.created.push(body)
      const { name, subname, note, color } = body
      const saved = { id: 9, name, subname, note, color }
      state.repertoires = [...state.repertoires, saved]
      return json({ repertoire: summary(saved), startFen: START_FEN, startUci: [], moves: [] }, 201)
    }
    if (url === '/api/repertoires') {
      return state.failing ? json({ error: 'internal_error' }, 500) : json({ repertoires: state.repertoires.map(summary), limit: 50 })
    }
    if (url.startsWith('/api/explorer/line')) {
      const moves = new URL(url, 'http://localhost').searchParams.get('moves')?.split(',') ?? []
      let fen = START_FEN
      const played = moves.map((uci) => {
        fen = playUci(fen, uci)!
        return { uci, san: SANS[uci], fen }
      })
      return json({ start: START_FEN, moves: played, fen, opening: played.length === 0 ? null : played.length === 1 ? "King's Pawn Game" : 'Caro-Kann Defense: Test Variation' })
    }
    throw new Error(`Unexpected request: ${url}`)
  })))
  return state
}

const open = (start: string[] = []) => renderWithRouter(<RepertoireStudio start={start} onSessionFailure={vi.fn()} />)
const play = async (uci: string) => {
  const square = (name: string) => document.querySelector(`[data-square="${name}"]`)!
  await waitFor(() => expect(square(uci.slice(0, 2))).toBeEnabled())
  fireEvent.click(square(uci.slice(0, 2)))
  fireEvent.click(square(uci.slice(2)))
}

describe('RepertoireStudio', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows a new account only the board, and saves a repertoire without an opening', async () => {
    const state = server([], [])
    open()
    expect(await screen.findByRole('heading', { name: 'Starting position' })).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument())
    expect(screen.queryByRole('heading', { name: 'Your openings' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save repertoire' })).not.toBeInTheDocument()

    await play('e2e4')
    await play('c7c6')
    expect(await screen.findByRole('heading', { name: 'Caro-Kann Defense' })).toBeInTheDocument()
    expect(screen.getByText('Test Variation')).toBeInTheDocument()
    expect(screen.getByText(/You have no openings yet\. Save this now/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Black' }))
    fireEvent.change(screen.getByLabelText('Your subname (optional)'), { target: { value: ' for blitz ' } })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save repertoire' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Save repertoire' }))

    const label = 'Caro-Kann Defense: Test Variation (for blitz)'
    expect(await screen.findByText(`Saved ${label}.`, { exact: false })).toBeInTheDocument()
    expect(state.created).toEqual([{ name: 'Caro-Kann Defense: Test Variation', subname: 'for blitz', note: '', color: 'black', startMoves: [], moves: ['e2e4', 'c7c6'] }])
    expect(await screen.findByRole('button', { name: 'No opening chosen' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('link', { name: `Train ${label}` })).toHaveAttribute('href', '#/openings/repertoires/9/train')
    // Without openings there is nothing to connect it to, and the page says so.
    expect(screen.getByText(/No openings yet\. Add one in/)).toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('lists the openings by name only, and each opens its own repertoires', async () => {
    server([{ ...LONDON, repertoires: [3] }, CARO], [rep(3, 'London', 'for blitz')])
    open()
    const london = await screen.findByRole('button', { name: 'London System' })
    expect(screen.queryByText('London', { exact: false, selector: 'li li span' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Train all repertoires of London System' }))
      .toHaveAttribute('href', '#/openings/repertoires/opening/London_System/train')
    // An opening without repertoires has nothing to train.
    expect(screen.queryByRole('link', { name: 'Train all repertoires of Caro-Kann Defense' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'No opening chosen' })).not.toBeInTheDocument()

    fireEvent.click(london)
    const list = within(screen.getByRole('list', { name: 'Repertoires: London System' }))
    expect(list.getByRole('link', { name: 'Train London (for blitz)' })).toHaveAttribute('href', '#/openings/repertoires/3/train')
    expect(list.getByRole('link', { name: 'Edit London (for blitz)' })).toHaveAttribute('href', '#/openings/repertoires/3')
    fireEvent.click(screen.getByRole('button', { name: 'Caro-Kann Defense' }))
    expect(screen.getByText('No repertoires connected yet.')).toBeInTheDocument()
    expect(london).toHaveAttribute('aria-expanded', 'false')
  })

  it('moves a repertoire from "No opening chosen" to the opening the owner picks', async () => {
    const state = server([LONDON, CARO], [rep(3, 'London')])
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'No opening chosen' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Connect London to an opening' }), { target: { value: 'London_System' } })
    await waitFor(() => expect(screen.queryByRole('button', { name: 'No opening chosen' })).not.toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'London System' }))
    expect(screen.getByRole('link', { name: 'Train London' })).toBeInTheDocument()
    await waitFor(() => expect(state.cards.map((card) => card.repertoires)).toEqual([[3], []]))
  })

  it('connects a new repertoire to the opening chosen in the form', async () => {
    const state = server([LONDON, CARO], [])
    open(['e2e4'])
    // After 1. e4 the repertoire is usually Black's.
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Black' })).toBeChecked())
    await waitFor(() => expect(screen.getByLabelText('Name')).toHaveValue("King's Pawn Game"))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '  Main line ' } })
    fireEvent.change(await screen.findByRole('combobox', { name: 'Connect to an opening' }), { target: { value: 'Caro-Kann_Defense' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save repertoire' }))
    expect(await screen.findByRole('list', { name: 'Repertoires: Caro-Kann Defense' })).toHaveTextContent('Main line')
    await waitFor(() => expect(state.cards.map((card) => card.repertoires)).toEqual([[], [9]]))
    expect(state.created).toEqual([{ name: 'Main line', subname: '', note: '', color: 'black', startMoves: ['e2e4'], moves: [] }])
  })

  it('says when a name is taken and keeps the form', async () => {
    server([], [], { nameTaken: true })
    open(['e2e4'])
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save repertoire' })).toBeEnabled())
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'London System' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save repertoire' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('You already have a repertoire with this name and subname.')
    expect(screen.getByLabelText('Name')).toHaveValue('London System')
  })

  it('offers Try again when the repertoires could not be loaded', async () => {
    const state = server([LONDON], [], { failing: true })
    open()
    expect(await screen.findByRole('alert')).toHaveTextContent('Your openings and repertoires could not be loaded.')
    state.failing = false
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('button', { name: 'London System' })).toBeInTheDocument()
  })
})
