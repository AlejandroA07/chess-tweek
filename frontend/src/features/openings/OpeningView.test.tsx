import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, renderWithRouter, screen, waitFor, within } from '../../test/render'
import { requestBody, requestUrl, settle } from '../../test/fetchStub'
import { OpeningView } from './OpeningView'
import type { OpeningCard } from './savedOpenings'

const LONDON: OpeningCard = {
  key: 'London_System', name: 'London System', side: 'white', line: ['d2d4', 'd7d5', 'c1f4'], variations: [], studies: [], repertoires: [],
}
const CATEGORIES = [
  { kind: 'opening-family', key: 'London_System', name: 'London System', parentKey: null, group: 'Openings', puzzles: 30 },
  { kind: 'opening-variation', key: 'London_System_Poisoned_Pawn_Variation', name: 'London System Poisoned Pawn Variation', parentKey: 'London_System', group: 'Openings', puzzles: 10 },
  { kind: 'opening-variation', key: 'Queens_Pawn_Game_London_System', name: "Queen's Pawn Game London System", parentKey: 'Queens_Pawn_Game', group: 'Openings', puzzles: 200 },
]
const study = (id: string, name: string) => ({
  id, name, author: 'Author', chapters: 3, sideLines: 0, sideLinesLeftOut: 0, url: `https://lichess.org/study/${id}`, fetchedAt: '2026-12-27T10:00:00Z',
})
const repertoire = (id: number, name: string, subname: string) => ({
  id, name, subname, note: '', color: 'white', startMoves: [], moveCount: 1, coverageTarget: 1000, updatedAt: '2026-12-27T10:00:00Z',
})

/** A server that keeps the cards and studies it is given; the owner has two studies and two repertoires. */
function server(card: OpeningCard = LONDON, addFailure?: { error: string; status: number }) {
  const state = { cards: [card], studies: [study('AbCd1234', 'London basics'), study('EfGh5678', 'Endgames')] }
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
    const url = requestUrl(input)
    if (url === '/api/openings/cards') {
      if (init?.method === 'PUT') {
        const { cards } = JSON.parse(requestBody(init)) as { cards: OpeningCard[] }
        state.cards = cards.map((saved) => ({ ...saved, line: LONDON.line, variations: saved.variations.map((entry) => ({ ...entry, line: [] })) }))
      }
      return json({ cards: state.cards })
    }
    if (url === '/api/study/sources' && init?.method === 'POST') {
      if (addFailure !== undefined) return json({ error: addFailure.error }, addFailure.status)
      const added = study('IjKl9012', 'New study')
      state.studies = [...state.studies, added]
      return json(added)
    }
    if (url === '/api/study/sources') return json({ studies: state.studies, limit: 40 })
    if (url === '/api/repertoires') return json({ repertoires: [repertoire(3, 'London System', 'for blitz'), repertoire(4, 'Bird Opening', '')], limit: 50 })
    if (url.endsWith('/categories')) return json({ categories: CATEGORIES })
    throw new Error(`Unexpected request: ${url}`)
  })))
  return state
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const open = () => renderWithRouter(<OpeningView openingKey="London_System" onSessionFailure={vi.fn()} />)

describe('OpeningView', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    window.location.hash = ''
  })

  it('links to the puzzles, the explorer and a new repertoire, and connects nothing by itself', async () => {
    server()
    open()
    expect(await screen.findByRole('link', { name: 'Puzzles: London System' }))
      .toHaveAttribute('href', '#/puzzles/category/opening-family/London_System')
    expect(await screen.findByText('No studies connected yet.')).toBeInTheDocument()
    expect(await screen.findByText('No repertoires connected yet.')).toBeInTheDocument()
    const href = (name: string) => screen.getByRole('link', { name }).getAttribute('href')
    expect(href('Open London System in the Explorer')).toBe('#/training/explorer/line/d2d4,d7d5,c1f4')
    expect(screen.queryByRole('link', { name: /^Notes on/ })).not.toBeInTheDocument()
    // The studies and notes are in the Explorer, so nothing leads to the pages that went.
    expect(screen.queryByRole('link', { name: /^Study this/ })).not.toBeInTheDocument()
    expect(href('New repertoire')).toBe('#/openings/repertoires/new/line/d2d4,d7d5,c1f4')
    expect(href('Find studies on Lichess')).toBe('https://lichess.org/study/search?q=London+System')
  })

  it('saves the side the owner plays', async () => {
    const state = server()
    open()
    const side = within(await screen.findByRole('group', { name: 'You play' }))
    expect(side.getByRole('radio', { name: 'White' })).toBeChecked()
    fireEvent.click(side.getByRole('radio', { name: 'Black' }))
    await waitFor(() => expect(side.getByRole('radio', { name: 'Black' })).toBeChecked())
    await waitFor(() => expect(state.cards[0].side).toBe('black'))
  })

  it('connects and disconnects the studies and repertoires the owner chooses', async () => {
    const state = server()
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Connect one of your studies' }))
    fireEvent.click(screen.getByRole('button', { name: 'Connect London basics to London System' }))
    const studies = within(await screen.findByRole('list', { name: 'Connected studies' }))
    expect(studies.getByRole('link', { name: 'London basics' })).toHaveAttribute('href', 'https://lichess.org/study/AbCd1234')
    fireEvent.click(await screen.findByRole('button', { name: 'Connect one of your repertoires' }))
    fireEvent.click(screen.getByRole('button', { name: 'Connect London System (for blitz) to London System' }))
    const repertoires = within(await screen.findByRole('list', { name: 'Connected repertoires' }))
    expect(repertoires.getByRole('link', { name: 'London System (for blitz)' })).toHaveAttribute('href', '#/openings/repertoires/3')
    await waitFor(() => expect(state.cards[0]).toMatchObject({ studies: ['AbCd1234'], repertoires: [3] }))

    fireEvent.click(studies.getByRole('button', { name: 'Disconnect London basics' }))
    expect(await screen.findByText('No studies connected yet.')).toBeInTheDocument()
    await waitFor(() => expect(state.cards[0]).toMatchObject({ studies: [], repertoires: [3] }))
  })

  it('adds a study by its link and connects it', async () => {
    const state = server()
    open()
    fireEvent.change(await screen.findByLabelText('Add a Lichess study by its link'), { target: { value: 'https://lichess.org/study/IjKl9012' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add and connect' }))
    expect(await screen.findByRole('link', { name: 'New study' })).toBeInTheDocument()
    await waitFor(() => expect(state.cards[0].studies).toEqual(['IjKl9012']))
  })

  it('says why a study could not be added', async () => {
    const state = server(LONDON, { error: 'study_not_found', status: 404 })
    open()
    fireEvent.change(await screen.findByLabelText('Add a Lichess study by its link'), { target: { value: 'https://lichess.org/study/IjKl9012' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add and connect' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Lichess has no public study at that link.')
    expect(state.cards[0].studies).toEqual([])
  })

  it('saves variations, also those Lichess files under another opening', async () => {
    const state = server()
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Add a variation' }))
    // The opening's own variations are offered before anything is typed.
    fireEvent.click(screen.getByRole('button', { name: 'Add London System Poisoned Pawn Variation' }))
    fireEvent.change(screen.getByLabelText('Find a variation'), { target: { value: 'queens pawn london' } })
    fireEvent.click(screen.getByRole('button', { name: "Add Queen's Pawn Game London System" }))
    const saved = within(await screen.findByRole('list', { name: 'Variations on London System' }))
    await saved.findByRole('link', { name: "Queen's Pawn Game London System" })
    expect(saved.getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Poisoned Pawn Variation', '#/puzzles/category/opening-variation/London_System_Poisoned_Pawn_Variation'],
      ["Queen's Pawn Game London System", '#/puzzles/category/opening-variation/Queens_Pawn_Game_London_System'],
    ])
    fireEvent.click(saved.getByRole('button', { name: 'Remove Poisoned Pawn Variation from London System' }))
    await waitFor(() => expect(state.cards[0].variations.map((entry) => entry.key)).toEqual(['Queens_Pawn_Game_London_System']))
  })

  it('asks before removing the opening, and goes back to My Openings', async () => {
    const state = server()
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Remove this opening' }))
    const confirm = screen.getByRole('group', { name: 'Remove London System' })
    expect(within(confirm).getByRole('button', { name: 'Keep it' })).toHaveFocus()
    expect(state.cards).toHaveLength(1)
    fireEvent.click(within(confirm).getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(state.cards).toEqual([]))
    expect(window.location.hash).toBe('#/openings/mine')
  })

  it('shows an opening the library has no puzzles for, and says when one is not saved', async () => {
    server({ ...LONDON, key: 'Bird_Opening', name: 'Bird Opening', line: [] })
    const { unmount } = renderWithRouter(<OpeningView openingKey="Bird_Opening" onSessionFailure={vi.fn()} />)
    expect(await screen.findByText('None in your library')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Puzzles/ })).not.toBeInTheDocument()
    unmount()
    open()
    expect(await screen.findByText('This opening is not on My Openings.')).toBeInTheDocument()
  })
})
