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

const LINES: Record<string, string[]> = { 'Caro-Kann_Defense': ['e2e4', 'c7c6'] }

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

/** The cards as the server returns them, with the moves of the openings it knows. */
function withLines(cards: OpeningCard[]) {
  const line = (key: string) => LINES[key] ?? []
  return cards.map((card) => ({
    ...card, line: line(card.key), variations: card.variations.map((entry) => ({ ...entry, line: line(entry.key) })),
  }))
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

  it('adds an opening whose card opens its puzzles, and removes it', async () => {
    const state = server()
    renderWithRouter(<MyOpenings onSessionFailure={vi.fn()} />)
    await screen.findByText(/No openings yet/)

    type('Find an opening', 'caro')
    fireEvent.click(screen.getByRole('button', { name: 'Add Caro-Kann Defense' }))
    expect(await screen.findByRole('link', { name: 'Puzzles: Caro-Kann Defense' }))
      .toHaveAttribute('href', '#/puzzles/category/opening-family/Caro-Kann_Defense')
    expect(screen.getByText('Added')).toBeInTheDocument()
    await waitFor(() => expect(state.cards).toEqual([{ key: 'Caro-Kann_Defense', name: 'Caro-Kann Defense', variations: [] }]))

    fireEvent.click(screen.getByRole('button', { name: 'Remove Caro-Kann Defense' }))
    await waitFor(() => expect(cardNames()).toEqual([]))
    await waitFor(() => expect(state.cards).toEqual([]))
  })

  it('leads from a card to the study, the explorer, a new repertoire, and Lichess studies', async () => {
    server([
      { key: 'Caro-Kann_Defense', name: 'Caro-Kann Defense', line: [], variations: [] },
      { key: 'London_System', name: 'London System', line: [], variations: [] },
    ])
    renderWithRouter(<MyOpenings onSessionFailure={vi.fn()} />)
    const href = (name: string) => screen.getByRole('link', { name }).getAttribute('href')
    await screen.findByRole('heading', { name: 'Caro-Kann Defense' })
    expect(href('Study Caro-Kann Defense')).toBe('#/openings/study/line/e2e4,c7c6')
    expect(href('Explorer and notes: Caro-Kann Defense')).toBe('#/openings/explore/line/e2e4,c7c6')
    expect(href('New repertoire from Caro-Kann Defense')).toBe('#/openings/repertoires/new/line/e2e4,c7c6')
    expect(href('Find studies on Lichess: Caro-Kann Defense')).toBe('https://lichess.org/study/search?q=Caro-Kann+Defense')
    // Without known moves only the puzzles and the search are left.
    expect(screen.queryByRole('link', { name: 'Study London System' })).not.toBeInTheDocument()
    expect(href('Find studies on Lichess: London System')).toContain('q=London+System')
  })

  it('saves variations on a card, also those Lichess files under another opening', async () => {
    const state = server([{ key: 'London_System', name: 'London System', line: [], variations: [] }])
    renderWithRouter(<MyOpenings onSessionFailure={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Add a variation to London System' }))
    // The opening's own variations are offered before anything is typed.
    fireEvent.click(screen.getByRole('button', { name: 'Add London System Poisoned Pawn Variation' }))
    type('Find a variation for London System', 'queens pawn london')
    fireEvent.click(screen.getByRole('button', { name: "Add Queen's Pawn Game London System" }))

    const saved = within(await screen.findByRole('list', { name: 'Variations on London System' }))
    await saved.findByRole('link', { name: "Queen's Pawn Game London System" })
    expect(saved.getAllByRole('link').filter((link) => link.getAttribute('href')?.startsWith('#/puzzles')).map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Poisoned Pawn Variation', '#/puzzles/category/opening-variation/London_System_Poisoned_Pawn_Variation'],
      ["Queen's Pawn Game London System", '#/puzzles/category/opening-variation/Queens_Pawn_Game_London_System'],
    ])
    fireEvent.click(saved.getByRole('button', { name: 'Remove Poisoned Pawn Variation from London System' }))
    await waitFor(() => expect(state.saves).toHaveLength(3))
    expect(state.cards[0].variations.map((entry) => entry.key)).toEqual(['Queens_Pawn_Game_London_System'])
  })

  it('puts a variation found on the page on its own opening\'s card', async () => {
    server()
    renderWithRouter(<MyOpenings onSessionFailure={vi.fn()} />)
    await screen.findByText(/No openings yet/)
    type('Find an opening', 'poisoned')
    fireEvent.click(screen.getByRole('button', { name: 'Add London System Poisoned Pawn Variation' }))
    await waitFor(() => expect(cardNames()).toEqual(['London System']))
    expect(screen.getByRole('link', { name: 'Poisoned Pawn Variation' })).toBeInTheDocument()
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

  it('keeps a card without a link when the library has no puzzles for it', async () => {
    server([{ key: 'Bird_Opening', name: 'Bird Opening', line: [], variations: [] }], [])
    renderWithRouter(<MyOpenings onSessionFailure={vi.fn()} />)
    expect(await screen.findByRole('heading', { name: 'Bird Opening' })).toBeInTheDocument()
    expect(screen.getByText('None in your library')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Puzzles/ })).not.toBeInTheDocument()
    expect(screen.getByText(/No openings to search yet/)).toBeInTheDocument()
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
    const full = Array.from({ length: 100 }, (_, index) => ({ ...opening(index), variations: [] }))
    expect(withOpening(full, opening(100))).toBe(full)
    expect(withVariation(full, opening(100), { key: 'V', name: 'V' })).toBe(full)
    const card = [{ ...opening(1), variations: Array.from({ length: 100 }, (_, index) => opening(index)) }]
    expect(withVariation(card, opening(1), { key: 'V', name: 'V' })).toBe(card)
  })

  it('are counted plainly', () => {
    const card = { ...opening(1), variations: [] }
    expect(savedOpeningsText([])).toBe('No openings added yet')
    expect(savedOpeningsText([card])).toBe('1 opening')
    expect(savedOpeningsText([card, { ...opening(2), variations: [] }])).toBe('2 openings')
  })
})
