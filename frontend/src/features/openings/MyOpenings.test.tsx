import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, renderWithRouter, screen, waitFor, within } from '../../test/render'
import { requestUrl, settle } from '../../test/fetchStub'
import type { PuzzleCategory } from '../puzzles/puzzles'
import { MyOpenings } from './MyOpenings'
import { savedOpeningsText, withOpening, withVariation, type OpeningCard } from './savedOpenings'

const category = (kind: PuzzleCategory['kind'], key: string, name: string, puzzles: number, parentKey: string | null = null): PuzzleCategory =>
  ({ kind, key, name, parentKey, group: 'Openings', puzzles })
const CATEGORIES = [
  { ...category('theme', 'fork', 'Fork', 900), group: 'Motifs' },
  category('opening-family', 'London_System', 'London System', 30),
  category('opening-family', 'Caro-Kann_Defense', 'Caro-Kann Defense', 400),
  category('opening-family', 'Queens_Pawn_Game', "Queen's Pawn Game", 800),
  category('opening-variation', 'London_System_Poisoned_Pawn_Variation', 'London System Poisoned Pawn Variation', 10, 'London_System'),
  category('opening-variation', 'Queens_Pawn_Game_London_System', "Queen's Pawn Game London System", 200, 'Queens_Pawn_Game'),
]

/** A server that keeps the cards it is given; {@code failing} refuses the next saves. */
function server(cards: OpeningCard[] = [], categories = CATEGORIES) {
  const state = { cards, failing: false, saves: [] as OpeningCard[][] }
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
    const url = requestUrl(input)
    if (url === '/api/openings/cards' && init?.method === 'PUT') {
      if (state.failing) return json({ error: 'training_unavailable' }, 503)
      state.cards = (JSON.parse(init.body as string) as { cards: OpeningCard[] }).cards
      state.saves.push(state.cards)
      return json({ cards: withLines(state.cards) })
    }
    if (url === '/api/openings/cards') return json({ cards: withLines(state.cards) })
    if (url.endsWith('/categories')) return json({ categories })
    throw new Error(`Unexpected request: ${url}`)
  })))
  return state
}

/** The cards as the server returns them. */
function withLines(cards: OpeningCard[]) {
  return cards.map((card) => ({ ...card, line: [], variations: card.variations.map((entry) => ({ ...entry, line: [] })) }))
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const cardNames = () => screen.queryAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)

describe('MyOpenings', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('starts empty and lists nothing until the owner searches', async () => {
    server()
    renderWithRouter(<MyOpenings onSessionFailure={vi.fn()} />)

    expect(await screen.findByText(/No openings yet/)).toBeInTheDocument()
    expect(cardNames()).toEqual([])
    expect(screen.queryByRole('button')).not.toBeInTheDocument()

    type('Find an opening', 'caro kann')
    expect(screen.getByRole('button', { name: 'Add Caro-Kann Defense' })).toBeInTheDocument()
    type('Find an opening', 'fork')
    expect(screen.getByText('No openings match.')).toBeInTheDocument()
  })

  it('adds an opening whose card holds only its name, which opens its page', async () => {
    const state = server()
    renderWithRouter(<MyOpenings onSessionFailure={vi.fn()} />)
    await screen.findByText(/No openings yet/)

    type('Find an opening', 'caro')
    fireEvent.click(screen.getByRole('button', { name: 'Add Caro-Kann Defense' }))
    const card = within(await screen.findByRole('list', { name: 'My openings' })).getByRole('listitem')
    expect(within(card).getByRole('link')).toHaveAttribute('href', '#/openings/mine/Caro-Kann_Defense')
    expect(card).toHaveTextContent(/^Caro-Kann Defense$/)
    expect(screen.getByText('Added')).toBeInTheDocument()
    await waitFor(() => expect(state.cards).toEqual([{ key: 'Caro-Kann_Defense', name: 'Caro-Kann Defense', side: null, variations: [], studies: [], repertoires: [] }]))
  })

  it('puts a variation found on the page on its own opening\'s card', async () => {
    const state = server()
    renderWithRouter(<MyOpenings onSessionFailure={vi.fn()} />)
    await screen.findByText(/No openings yet/)
    type('Find an opening', 'poisoned')
    fireEvent.click(screen.getByRole('button', { name: 'Add London System Poisoned Pawn Variation' }))
    await waitFor(() => expect(cardNames()).toEqual(['London System']))
    await waitFor(() => expect(state.cards[0]?.variations.map((entry) => entry.key)).toEqual(['London_System_Poisoned_Pawn_Variation']))
  })

  it('takes back a change that could not be saved and says so', async () => {
    const state = server()
    state.failing = true
    renderWithRouter(<MyOpenings onSessionFailure={vi.fn()} />)
    await screen.findByText(/No openings yet/)
    type('Find an opening', 'caro')
    fireEvent.click(screen.getByRole('button', { name: 'Add Caro-Kann Defense' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be saved')
    await waitFor(() => expect(cardNames()).toEqual([]))
  })

  it('offers Try again after a failed read and reports a lost session', async () => {
    const onSessionFailure = vi.fn()
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() =>
      requestUrl(input).endsWith('/categories') ? json({ categories: CATEGORIES }) : json({ error: 'not_connected' }, 401))))
    renderWithRouter(<MyOpenings onSessionFailure={onSessionFailure} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Your openings could not be loaded.')
    await waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
    server()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText(/No openings yet/)).toBeInTheDocument()
  })
})

describe('the saved openings', () => {
  const opening = (index: number) => ({ key: `Opening_${index}`, name: `Opening ${index}`, line: [] })

  it('stay the same list when there is no room', () => {
    const full = Array.from({ length: 100 }, (_, index) => ({ ...opening(index), side: null, variations: [], studies: [], repertoires: [] }))
    expect(withOpening(full, opening(100))).toBe(full)
    expect(withVariation(full, opening(100), { key: 'V', name: 'V' })).toBe(full)
    const card = [{ ...opening(1), side: null, variations: Array.from({ length: 100 }, (_, index) => opening(index)), studies: [], repertoires: [] }]
    expect(withVariation(card, opening(1), { key: 'V', name: 'V' })).toBe(card)
  })

  it('are counted plainly', () => {
    const card = { ...opening(1), side: null, variations: [], studies: [], repertoires: [] }
    expect(savedOpeningsText([])).toBe('No openings added yet')
    expect(savedOpeningsText([card])).toBe('1 opening')
    expect(savedOpeningsText([card, { ...opening(2), side: null, variations: [], studies: [], repertoires: [] }])).toBe('2 openings')
  })
})
