import { act, fireEvent, renderWithRouter, screen, waitFor, within } from '../../test/render'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ThinkingPractice } from './ThinkingPractice'
import { requestBody, requestUrl, settle } from '../../test/fetchStub'

// The Explorer's studies, Wikibooks page and notes (docs/specs/explorer.md, part 3).

const GAMES = '/api/training/guided-game/games'
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
const AFTER_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
const E4 = { uci: 'e2e4', san: 'e4', fen: AFTER_E4 }
const E5 = { uci: 'e7e5', san: 'e5', fen: AFTER_E5 }
const LINE = { start: START, fen: AFTER_E4, opening: 'King\'s Pawn Game', moves: [E4],
  openings: [{ ply: 1, eco: 'B00', name: 'King\'s Pawn Game' }] }
const STUDY = { id: 'AbCd1234', name: 'Open games', author: 'Teacher', chapters: 1, sideLines: 0, sideLinesLeftOut: 0,
  fetchedAt: '2026-12-26T10:00:00Z', url: 'https://lichess.org/study/AbCd1234' }
const MATCH = { study: STUDY, chapterIndex: 0, chapterName: 'First moves', chapterUrl: 'https://lichess.org/study/AbCd1234/AbCdEfGh',
  start: START, main: { ply: 1, comment: 'Take the centre.', next: ['e5'] }, sideLines: [], sideLineCount: 0 }
const CHAPTER = { study: STUDY, chapterIndex: 0, name: 'First moves', url: MATCH.chapterUrl, start: START, intro: 'Welcome.',
  line: 0, branchPly: 0, moves: [{ ...E4, comment: 'Take the centre.' }, { ...E5, comment: 'And Black too.' }] }
const PAGE = { title: 'Chess Opening Theory/1. e4', url: 'https://en.wikibooks.org/wiki/Chess_Opening_Theory/1._e4', plies: 1,
  text: 'The most popular first move.', fetchedAt: '2026-12-26T10:00:00Z', stale: false, license: 'CC BY-SA 4.0' }

type Handler = (method: string, url: string, body: string) => Response | undefined

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

/** The position a request asks about. */
function fenOf(url: string) {
  return new URL(url, 'http://localhost').searchParams.get('fen')
}

function stub(handler: Handler = () => undefined) {
  const requests: string[] = []
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
    const url = requestUrl(input)
    const method = init?.method ?? 'GET'
    const body = requestBody(init)
    requests.push(`${method} ${url} ${body}`.trim())
    const handled = handler(method, url, body)
    if (handled !== undefined) return handled
    if (url.startsWith('/api/explorer/line?')) return json(LINE)
    if (url.startsWith('/api/explorer/notes?')) return json({ note: null })
    if (url === '/api/explorer/notes/list') return json({ notes: [] })
    if (url.startsWith('/api/study/sources/at?')) return json(fenOf(url) === AFTER_E4 ? { matches: [MATCH], chapterCount: 1 } : { matches: [], chapterCount: 0 })
    if (url.startsWith('/api/study/sources/AbCd1234/chapters/0')) return json(CHAPTER)
    if (url === '/api/training/guided-game/start-games') return json({ recent: [], favorites: [] })
    if (url.startsWith('/api/explorer/lichess?')) {
      return json({ opening: null, results: { white: 0, draws: 0, black: 0 }, moves: [], topGames: [], fetchedAt: '2026-12-09T10:00:00Z', stale: false })
    }
    if (method === 'GET' && url === GAMES) return json({ ratings: { lowest: 400, highest: 3200, standard: 1500 }, games: [] })
    throw new Error(`Unexpected request: ${method} ${url}`)
  })))
  return requests
}

/** The Explorer opened after 1. e4, with the switches as given. */
async function open(switches: Record<string, 'on' | 'off'> = {}) {
  for (const [name, value] of Object.entries(switches)) window.localStorage.setItem(`chess-tweek.explorer.${name}`, value)
  renderWithRouter(<ThinkingPractice connectionState="connected"
    route={{ kind: 'game', gameId: null, line: { from: null, moves: ['e2e4'] } }} onSessionFailure={vi.fn()} />)
  return await screen.findByRole('region', { name: 'Studies and notes' })
}

function unsavedGame() {
  return { id: 7, ownerSide: 'white', rating: 1500, opponent: { kind: 'common_replies', from: 1, to: 1 }, saved: false, title: null,
    phase: 'owner_to_move', result: null, ending: null, startFen: START, openingPlies: 0, fen: AFTER_E5, previousFen: AFTER_E4,
    lastMove: 'e7e5', lastMoveSan: 'e5', ply: 2, retriedHere: [], openings: [],
    moves: [E4, E5].map((move, ply) => ({ ply, move: move.uci, san: move.san, fen: move.fen, byOwner: ply === 0, manual: ply === 1, reply: null, attempts: [] })) }
}

describe('The Explorer\'s studies and notes', () => {
  beforeEach(() => window.localStorage.clear())
  afterEach(async () => {
    cleanup()
    await new Promise((resolve) => setTimeout(resolve, 120))
    vi.unstubAllGlobals()
  })

  it('shows one line each, and opens the studies at the position on the board', async () => {
    stub()
    const reading = await open()
    const studies = await within(reading).findByRole('button', { name: '1 study covers this position' })
    expect(within(reading).getByRole('button', { name: 'Read about this opening on Wikibooks' })).toHaveAttribute('aria-expanded', 'false')
    expect(await within(reading).findByRole('button', { name: 'Add a note to this position' })).toBeInTheDocument()
    expect(within(reading).queryByText('Take the centre.')).not.toBeInTheDocument()
    fireEvent.click(studies)
    expect(within(reading).getByText('Take the centre.')).toBeInTheDocument()

    // At a position without a study only adding one is left, and Wikibooks needs a move.
    fireEvent.click(screen.getByRole('button', { name: 'First position' }))
    expect(await within(reading).findByRole('button', { name: 'Add a study' })).toBeInTheDocument()
    expect(within(reading).queryByRole('button', { name: /Wikibooks/ })).not.toBeInTheDocument()
  })

  it('folds the studies again at each position while Autoreplay is on, because they give the answer away', async () => {
    stub()
    const reading = await open({ autoreplay: 'on' })
    fireEvent.click(await within(reading).findByRole('button', { name: '1 study covers this position' }))
    expect(within(reading).getByText('Take the centre.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'First position' }))
    expect(await within(reading).findByRole('button', { name: 'Add a study' })).toHaveAttribute('aria-expanded', 'false')
  })

  it('looks nothing up with the Studies switch off, and stands under the moves', async () => {
    const requests = stub()
    const reading = await open({ studies: 'off' })
    await within(reading).findByRole('button', { name: 'Add a note to this position' })
    expect(within(reading).queryByRole('button', { name: /stud/i })).not.toBeInTheDocument()
    expect(requests.some((request) => request.includes('/api/study/'))).toBe(false)
    expect(within(reading).getByRole('button', { name: /Wikibooks/ })).toBeInTheDocument()

    expect(reading.closest('[data-area]')).toHaveAttribute('data-area', 'right')
  })

  it('steps through a chapter on the same board and goes back to the game', async () => {
    const requests = stub()
    const reading = await open()
    fireEvent.click(await within(reading).findByRole('button', { name: '1 study covers this position' }))
    fireEvent.click(within(reading).getByRole('button', { name: 'Step through this chapter' }))
    expect(await screen.findByText('First moves (Open games)')).toBeInTheDocument()
    const moves = screen.getByRole('region', { name: 'Moves' })
    expect(within(moves).getByText('Take the centre.')).toBeInTheDocument()
    fireEvent.click(within(moves).getByRole('button', { name: 'Show 1… e5' }))
    expect(within(moves).getByText('And Black too.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'e5, black pawn' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()

    fireEvent.click(within(moves).getByRole('button', { name: 'Back to your game' }))
    expect(screen.getByText('King\'s Pawn Game')).toBeInTheDocument()
    expect(within(moves).queryByRole('button', { name: 'Show 1… e5' })).not.toBeInTheDocument()
    expect(requests.some((request) => request.startsWith('DELETE'))).toBe(false)
  })

  it('keeps the note being written when a chapter was still on its way', async () => {
    stub()
    const answer = globalThis.fetch
    let arrive = () => {}
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => requestUrl(input).includes('/chapters/')
      ? new Promise<Response>((resolve) => { arrive = () => resolve(json(CHAPTER)) })
      : answer(input, init)))
    const reading = await open()
    fireEvent.click(await within(reading).findByRole('button', { name: '1 study covers this position' }))
    fireEvent.click(await within(reading).findByRole('button', { name: 'Add a note to this position' }))
    fireEvent.click(within(reading).getByRole('button', { name: 'Step through this chapter' }))
    fireEvent.click(within(reading).getByRole('button', { name: 'Add note' }))
    fireEvent.change(within(reading).getByLabelText('Your note'), { target: { value: 'My plan.' } })
    await act(async () => {
      arrive()
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(within(reading).getByLabelText('Your note')).toHaveValue('My plan.')
    expect(screen.queryByText('First moves (Open games)')).not.toBeInTheDocument()
  })

  it('goes on from a chapter, and asks first when that discards a game', async () => {
    const requests = stub((method, url) => {
      if (method === 'POST' && url === GAMES) return json({ ...unsavedGame(), phase: 'engine_to_move', fen: AFTER_E4, ply: 1, moves: unsavedGame().moves.slice(0, 1) }, 201)
      if (method === 'POST' && url === `${GAMES}/7/replies/1`) return json(unsavedGame())
      if (method === 'DELETE') return new Response(null, { status: 204 })
      return undefined
    })
    const reading = await open({ autoreplay: 'off' })
    await waitFor(() => expect(screen.getByRole('button', { name: 'e7, black pawn' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'e7, black pawn' }))
    fireEvent.click(screen.getByRole('button', { name: /^e5,/ }))
    await screen.findByRole('button', { name: 'Show 1… e5' })
    fireEvent.click(screen.getByRole('button', { name: 'Show 1. e4' }))
    fireEvent.click(await within(reading).findByRole('button', { name: '1 study covers this position' }))
    fireEvent.click(within(reading).getByRole('button', { name: 'Step through this chapter' }))

    fireEvent.click(await screen.findByRole('button', { name: 'Go on from here' }))
    expect(screen.getByText('Your game is not saved. Going on from here discards it.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Keep my game' }))
    expect(requests.some((request) => request.startsWith('DELETE'))).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Go on from here' }))
    fireEvent.click(screen.getByRole('button', { name: 'Discard it and go on' }))
    await waitFor(() => expect(screen.queryByText('First moves (Open games)')).not.toBeInTheDocument())
    expect(requests).toContain(`DELETE ${GAMES}/7`)
    // The chapter's position is on the board as a line, with its opening named.
    expect(screen.getByRole('button', { name: 'Show 1. e4' })).toHaveAttribute('aria-current', 'step')
    expect(screen.getByText('King\'s Pawn Game')).toBeInTheDocument()
  })

  it('keeps the game when a chapter cannot be opened', async () => {
    stub((_method, url) => url.includes('/chapters/0') ? json({ error: 'study_not_found' }, 404) : undefined)
    const reading = await open()
    fireEvent.click(await within(reading).findByRole('button', { name: '1 study covers this position' }))
    fireEvent.click(within(reading).getByRole('button', { name: 'Step through this chapter' }))
    expect(await screen.findByText('This study is no longer saved.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show 1. e4' })).toHaveAttribute('aria-current', 'step')
  })

  it('adds a study by its link, and says why one is refused', async () => {
    let refused = true
    const requests = stub((method, url) => {
      if (method !== 'POST' || url !== '/api/study/sources') return undefined
      return refused ? json({ error: 'study_not_found' }, 404) : json(STUDY)
    })
    const reading = await open()
    fireEvent.click(await within(reading).findByRole('button', { name: '1 study covers this position' }))
    fireEvent.change(within(reading).getByLabelText('Add a study by its Lichess link'), { target: { value: STUDY.url } })
    fireEvent.click(within(reading).getByRole('button', { name: 'Add' }))
    expect(await within(reading).findByRole('alert')).toHaveTextContent('Lichess has no public study at that link.')
    refused = false
    const before = requests.filter((request) => request.includes('/sources/at?')).length
    fireEvent.click(within(reading).getByRole('button', { name: 'Add' }))
    expect(await within(reading).findByText(/^Open games was saved\./)).toBeInTheDocument()
    await waitFor(() => expect(requests.filter((request) => request.includes('/sources/at?')).length).toBeGreaterThan(before))
  })

  it('reads Wikibooks only on a click, with its source and licence', async () => {
    let fails = true
    const requests = stub((_method, url) => url !== '/api/study/wikibooks' ? undefined
      : fails ? json({ error: 'wikibooks_unavailable' }, 503) : json({ status: 'found', page: PAGE }))
    const reading = await open()
    await within(reading).findByRole('button', { name: '1 study covers this position' })
    const asked = () => requests.filter((request) => request.startsWith('POST /api/study/wikibooks'))
    expect(asked()).toEqual([])
    fireEvent.click(within(reading).getByRole('button', { name: /Wikibooks/ }))
    expect(await within(reading).findByText('Wikibooks could not be reached.')).toBeInTheDocument()
    fails = false
    fireEvent.click(within(reading).getByRole('button', { name: 'Try again' }))
    expect(await within(reading).findByText('The most popular first move.')).toBeInTheDocument()
    expect(within(reading).getByRole('link', { name: 'CC BY-SA 4.0' })).toBeInTheDocument()
    expect(within(reading).getByRole('link', { name: 'Open on Wikibooks' })).toHaveAttribute('href', PAGE.url)
    expect(asked()[1]).toContain('"moves":["e2e4"]')
  })

  it('writes a note while the board stays where it is, and lists it with the others', async () => {
    let note: { text: string; updatedAt: string } | null = null
    const requests = stub((method, url, body) => {
      if (method === 'PUT' && url === '/api/explorer/notes') {
        note = { text: (JSON.parse(body) as { text: string }).text, updatedAt: '2026-12-28T10:00:00Z' }
        return new Response(null, { status: 204 })
      }
      if (url.startsWith('/api/explorer/notes?')) return json({ note: fenOf(url) === AFTER_E4 ? note : null })
      if (url === '/api/explorer/notes/list') {
        return json({ notes: note === null ? [] : [
          { fen: AFTER_E4, opening: { eco: 'B00', name: 'King\'s Pawn Game' }, excerpt: note.text, updatedAt: note.updatedAt },
          { fen: '4k3/8/8/8/8/8/8/4K2R b - - 0 31', opening: null, excerpt: 'Endgame.', updatedAt: note.updatedAt },
        ] })
      }
      return undefined
    })
    const reading = await open()
    expect(screen.queryByRole('region', { name: 'Your notes' })).not.toBeInTheDocument()
    const fold = await within(reading).findByRole('button', { name: 'Add a note to this position' })
    fireEvent.click(fold)
    await waitFor(() => expect(within(reading).getByRole('button', { name: 'Add note' })).toBeEnabled())
    fireEvent.click(within(reading).getByRole('button', { name: 'Add note' }))
    fireEvent.change(within(reading).getByLabelText('Your note'), { target: { value: 'My plan' } })

    // Nothing takes the board or the text away while it is written.
    expect(fold).toBeDisabled()
    for (const name of ['First position', 'Starting position', 'Flip board', 'Save', 'Settings']) {
      expect(screen.getByRole('button', { name })).toBeDisabled()
    }
    fireEvent.keyDown(screen.getByRole('group', { name: /^Board navigation/ }), { key: 'ArrowLeft' })
    expect(within(reading).getByLabelText('Your note')).toHaveValue('My plan')

    fireEvent.click(within(reading).getByRole('button', { name: 'Save note' }))
    expect(await within(reading).findByRole('button', { name: 'You have a note here' })).toHaveFocus()
    expect(requests).toContain(`PUT /api/explorer/notes ${JSON.stringify({ fen: AFTER_E4, text: 'My plan' })}`)
    const list = await screen.findByRole('region', { name: 'Your notes' })
    expect(within(list).getByRole('link', { name: 'B00 King\'s Pawn Game' }))
      .toHaveAttribute('href', `#/training/explorer/from/${encodeURIComponent(AFTER_E4)}`)
    expect(within(list).getByRole('link', { name: 'Move 31, Black to move' })).toBeInTheDocument()
    await act(async () => { await Promise.resolve() })
  })
})
