import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, renderWithRouter, screen, waitFor, within } from '../../test/render'
import { requestBody, requestUrl, settle } from '../../test/fetchStub'
import { ImportedHome } from './ImportedHome'
import { ImportView } from './ImportView'
import { importedRoute } from './importedRoutes'
import { MAX_TEXT, type ImportDetail, type ImportPreview } from './importApi'

const ROOK_ENDING = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1'

function detail(): ImportDetail {
  return {
    id: 7,
    title: 'My book',
    createdAt: '2026-12-25T10:00:00Z',
    games: [{
      gameId: 'a1b2c3d4e5f6g7h8', white: 'Morphy', black: 'Duke', whiteRating: 2600, blackRating: null,
      event: 'Opera', playedOn: '1858', result: '1-0', moves: 17,
    }],
    positions: [
      { number: 1, fen: ROOK_ENDING, name: 'Exercise 1', comment: 'White to play and win', solverMoves: 1, progress: null },
      { number: 2, fen: ROOK_ENDING, name: null, comment: null, solverMoves: 0, progress: null },
    ],
  }
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json' },
})

describe('the Imported page', () => {
  let calls: string[]
  let stored: ImportDetail | null
  let preview: ImportPreview
  let refusal: { status: number; error: string } | null
  const onSessionFailure = vi.fn()

  beforeEach(() => {
    calls = []
    stored = detail()
    preview = { games: 1, positions: 2, withSolution: 1, skippedCount: 0, skipped: [] }
    refusal = null
    vi.clearAllMocks()
    window.history.replaceState(null, '', '/#/imported')
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
      const path = requestUrl(input).replace('/api/imports', '')
      const method = init?.method ?? 'GET'
      calls.push(`${method} ${path} ${requestBody(init)}`.trim())
      if (refusal !== null && method !== 'GET') return json(refusal.status, { error: refusal.error })
      if (path === '/preview') return json(200, preview)
      if (path === '' && method === 'POST') return json(201, { id: 7 })
      if (path === '') {
        return json(200, { imports: [{ id: 7, title: 'My book', createdAt: '2026-12-25T10:00:00Z', games: 1, positions: 2, done: 1 }] })
      }
      if (path === '/7' && method === 'DELETE') {
        stored = null
        return new Response(null, { status: 204 })
      }
      if (path === '/7') return stored === null ? json(404, { error: 'import_not_found' }) : json(200, stored)
      if (path === '/7/positions/1/moves/0') {
        return json(200, { outcome: requestBody(init).includes('d1d8') ? 'solved' : 'wrong', reply: null })
      }
      if (path === '/7/positions/1/solution') return json(200, { moves: ['d1d8'] })
      if (path === '/7/positions/2/seen' || path === '/7/restart') return new Response(null, { status: 204 })
      throw new Error(`Unexpected request: ${method} ${path}`)
    })))
  })

  afterEach(() => vi.unstubAllGlobals())

  function fill(title: string, text: string) {
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: title } })
    fireEvent.change(screen.getByLabelText('PGN or FEN'), { target: { value: text } })
  }

  it('lists the imports by title with what they hold', async () => {
    renderWithRouter(<ImportedHome onSessionFailure={onSessionFailure} />)
    expect(await screen.findByRole('link', { name: 'My book' })).toHaveAttribute('href', '#/imported/7')
    expect(screen.getByText(/1 game and 2 positions · 1 of 2 positions done/)).toBeInTheDocument()
  })

  it('stores a text that reads completely at once and opens the import', async () => {
    renderWithRouter(<ImportedHome onSessionFailure={onSessionFailure} />)
    const button = screen.getByRole('button', { name: 'Import' })
    expect(button).toBeDisabled()
    fill(' My book ', '1. e4 *')
    fireEvent.click(button)
    await waitFor(() => expect(window.location.hash).toBe('#/imported/7'))
    expect(calls).toContain('POST  {"title":"My book","text":"1. e4 *"}')
  })

  it('shows what cannot be read before storing the rest', async () => {
    preview = {
      games: 1, positions: 0, withSolution: 0, skippedCount: 51,
      skipped: [{ number: 2, label: 'A – B', reason: 'illegal_move', detail: 'Ke3' }],
    }
    renderWithRouter(<ImportedHome onSessionFailure={onSessionFailure} />)
    fill('My book', 'text')
    fireEvent.click(screen.getByRole('button', { name: 'Import' }))
    expect(await screen.findByText('1 game can be imported, and 51 cannot.')).toBeInTheDocument()
    expect(screen.getByText('Entry 2, A – B: this move cannot be read or is not legal: Ke3')).toBeInTheDocument()
    expect(screen.getByText('And 50 more.')).toBeInTheDocument()
    expect(calls.some((call) => call.startsWith('POST  '))).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Import the 1 game' }))
    await waitFor(() => expect(window.location.hash).toBe('#/imported/7'))
  })

  function choose(...parts: BlobPart[]) {
    fireEvent.change(screen.getByLabelText('File to import'), { target: { files: [new File(parts, 'rooks.txt')] } })
  }

  it('puts a chosen file’s text in the box and imports it like pasted text', async () => {
    renderWithRouter(<ImportedHome onSessionFailure={onSessionFailure} />)
    fill('My book', 'old text')
    choose(`${ROOK_ENDING}\n`)
    expect(await screen.findByText('The text of rooks.txt is in the box below.')).toBeInTheDocument()
    expect(screen.getByLabelText('PGN or FEN')).toHaveValue(`${ROOK_ENDING}\n`)
    expect(screen.getByLabelText('Title')).toHaveValue('My book')
    expect(calls.some((call) => call.startsWith('POST'))).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Import' }))
    await waitFor(() => expect(window.location.hash).toBe('#/imported/7'))
    expect(calls).toContain(`POST  ${JSON.stringify({ title: 'My book', text: `${ROOK_ENDING}\n` })}`)
  })

  it('reads an older file that is not UTF-8', async () => {
    renderWithRouter(<ImportedHome onSessionFailure={onSessionFailure} />)
    choose(new Uint8Array([0x4d, 0xfc, 0x6c, 0x6c, 0x65, 0x72]))
    await waitFor(() => expect(screen.getByLabelText('PGN or FEN')).toHaveValue('Müller'))
  })

  it.each([
    ['is not text', [new Uint8Array([0x50, 0x4b, 0, 1])], /This file could not be read/],
    ['is empty', [''], /This file could not be read/],
    ['is too long', ['x'.repeat(MAX_TEXT + 1)], /longer than 2,000,000 characters/],
    ['is too large to read', ['x'.repeat(4 * MAX_TEXT + 1)], /longer than 2,000,000 characters/],
  ])('refuses a file that %s and keeps the text in the box', async (_, parts, reason) => {
    renderWithRouter(<ImportedHome onSessionFailure={onSessionFailure} />)
    fill('My book', '1. e4 *')
    choose(...parts)
    expect(await screen.findByRole('alert')).toHaveTextContent(reason)
    expect(screen.getByLabelText('PGN or FEN')).toHaveValue('1. e4 *')
    expect(calls.some((call) => call.startsWith('POST'))).toBe(false)
  })

  it('says why an import was refused', async () => {
    refusal = { status: 409, error: 'too_many_imports' }
    renderWithRouter(<ImportedHome onSessionFailure={onSessionFailure} />)
    fill('My book', 'text')
    fireEvent.click(screen.getByRole('button', { name: 'Import' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('You already have 200 imports. Delete one to make room.')
  })

  it('shows an import’s games and positions, restarts it, and deletes it after a confirmation', async () => {
    const view = detail()
    view.positions[0].progress = 'solved'
    stored = view
    renderWithRouter(<ImportView importId={7} number={null} onSessionFailure={onSessionFailure} />)
    expect(await screen.findByRole('link', { name: 'Morphy (2600) – Duke' }))
      .toHaveAttribute('href', '#/games/import/a1b2c3d4e5f6g7h8')
    expect(screen.getByText('1-0 · 1858 · Opera · 17 moves')).toBeInTheDocument()
    expect(screen.getByText('1 of 2 done: 1 solved.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Continue' })).toHaveAttribute('href', '#/imported/7/positions/2')
    const numbers = within(screen.getByRole('list', { name: 'All positions' }))
    expect(numbers.getByRole('link', { name: 'Position 1, Exercise 1, solved' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Restart' }))
    expect(await screen.findByText('0 of 2 done.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Start' })).toHaveAttribute('href', '#/imported/7/positions/1')

    fireEvent.click(screen.getByRole('button', { name: 'Delete import' }))
    expect(screen.getByRole('button', { name: 'Keep it' })).toHaveFocus()
    expect(calls).not.toContain('DELETE /7')
    fireEvent.click(screen.getByRole('button', { name: 'Delete import' }))
    await waitFor(() => expect(window.location.hash).toBe('#/imported'))
    expect(calls).toContain('DELETE /7')
  })

  it('checks a move against the solution, and goes on to the next position', async () => {
    renderWithRouter(<ImportView importId={7} number={1} onSessionFailure={onSessionFailure} />)
    expect(await screen.findByRole('heading', { name: 'Exercise 1' })).toBeInTheDocument()
    expect(screen.getByText('White to play and win')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^d1, / }))
    fireEvent.click(screen.getByRole('button', { name: /^d2, / }))
    expect(await screen.findByText(/Not the solution/)).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: /^d1, / })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: /^d1, / }))
    fireEvent.click(screen.getByRole('button', { name: /^d8, / }))
    expect(await screen.findByText('Solved.')).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'Next position' }))
    await waitFor(() => expect(window.location.hash).toBe('#/imported/7/positions/2'))
  })

  it('shows the solution on request', async () => {
    renderWithRouter(<ImportView importId={7} number={1} onSessionFailure={onSessionFailure} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Show solution' }))
    expect(await screen.findByText(/This is the solution/)).toBeInTheDocument()
    expect(calls).toContain('POST /7/positions/1/solution')
  })

  it('only shows a position without a solution, and ends with what is still to do', async () => {
    renderWithRouter(<ImportView importId={7} number={2} onSessionFailure={onSessionFailure} />)
    expect(await screen.findByRole('heading', { name: 'White to move' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Show solution' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }))
    expect(await screen.findByRole('heading', { name: 'End of the positions' })).toHaveFocus()
    expect(calls).toContain('POST /7/positions/2/seen')
    expect(screen.getByText('1 of 2 done: 1 looked at.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Go to position 1, still to do' })).toBeInTheDocument()
  })

  it('says when an import or a position is not stored', async () => {
    const { unmount } = renderWithRouter(<ImportView importId={7} number={3} onSessionFailure={onSessionFailure} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('This is not stored.')
    unmount()
    stored = null
    renderWithRouter(<ImportView importId={7} number={null} onSessionFailure={onSessionFailure} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('This is not stored.')
  })

  it('reads only its own addresses', () => {
    expect(importedRoute('#/imported')).toEqual({ kind: 'home' })
    expect(importedRoute('#/imported/7')).toEqual({ kind: 'import', importId: 7 })
    expect(importedRoute('#/imported/7/positions/12')).toEqual({ kind: 'position', importId: 7, number: 12 })
    for (const wrong of ['#/imported/', '#/imported/0', '#/imported/x', '#/imported/7/positions/0', '#/imported/7/moves/1']) {
      expect(importedRoute(wrong)).toBeNull()
    }
  })
})
