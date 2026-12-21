import { screen, waitFor, renderWithRouter } from '../../test/render'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OpeningsDashboard, notesText, openingsPage, repertoiresText, studiesText } from './OpeningsDashboard'
import { START_FEN } from './openingExplorer'
import { requestUrl, settle } from '../../test/fetchStub'

describe('OpeningsDashboard', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows Explorer, My Openings, Studies, and Repertoires cards with their status lines', async () => {
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => respond(requestUrl(input), {}))))
    renderWithRouter(<OpeningsDashboard connectionState="connected" onSessionFailure={vi.fn()} />)

    expect(screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent))
      .toEqual(['Explorer', 'My Openings', 'Studies', 'Repertoires'])
    expect(screen.getByRole('link', { name: 'Open Explorer' })).toHaveAttribute('href', '#/openings/explore')
    expect(screen.getByRole('link', { name: 'Open My Openings' })).toHaveAttribute('href', '#/openings/mine')
    expect(screen.getByRole('link', { name: 'Open Studies' })).toHaveAttribute('href', '#/openings/studies')
    expect(screen.getByRole('link', { name: 'Open Repertoires' })).toHaveAttribute('href', '#/openings/repertoires')
    // Four cards fill two rows of two.
    expect(screen.getByRole('list', { name: 'Openings areas' })).toHaveAttribute('data-columns', '2')

    expect(screen.getByText('Masters, Lichess, and your own games')).toBeInTheDocument()
    expect(await screen.findByText('3 positions with notes in 2 openings')).toBeInTheDocument()
    expect(await screen.findByText('1 of 20 studies saved')).toBeInTheDocument()
    expect(await screen.findByText('2 repertoires with 9 prepared moves')).toBeInTheDocument()
  })

  it('shows the connection line and requests nothing while disconnected', () => {
    vi.stubGlobal('fetch', vi.fn())
    renderWithRouter(<OpeningsDashboard connectionState="disconnected" onSessionFailure={vi.fn()} />)
    expect(screen.getAllByText('Connect Lichess to explore openings')).toHaveLength(4)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('marks only the failed card and reports a lost session', async () => {
    const onSessionFailure = vi.fn()
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) =>
      settle(() => respond(requestUrl(input), { '/api/study/sources': json({ error: 'not_connected' }, 401) }))))
    renderWithRouter(<OpeningsDashboard connectionState="connected" onSessionFailure={onSessionFailure} />)

    expect(await screen.findByText('Could not be loaded')).toBeInTheDocument()
    expect(await screen.findByText('3 positions with notes in 2 openings')).toBeInTheDocument()
    await waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
  })

  it('parses only the three Openings pages', () => {
    expect(openingsPage('#/openings')).toBe('home')
    expect(openingsPage('#/openings/mine')).toBe('mine')
    expect(openingsPage('#/openings/studies')).toBe('studies')
    expect(openingsPage('#/openings/explore')).toBeNull()
    expect(openingsPage('#/openings/mine/x')).toBeNull()
  })

  it('words the counts plainly', () => {
    expect(notesText([])).toBe('No notes yet')
    expect(notesText([note(null)])).toBe('1 position with notes')
    expect(notesText([note('London System')])).toBe('1 position with notes in 1 opening')
    expect(studiesText(0, 20)).toBe('No studies saved yet')
    expect(studiesText(2, 20)).toBe('2 of 20 studies saved')
    expect(repertoiresText({ repertoires: [], limit: 50 })).toBe('No repertoires yet')
    expect(repertoiresText({ repertoires: [repertoire(1, 1)], limit: 50 })).toBe('1 repertoire with 1 prepared move')
  })
})

function note(opening: string | null) {
  return { source: 'owner' as const, opening, title: null, moves: [], uciMoves: [], fen: START_FEN, excerpt: 'A plan.' }
}

function repertoire(id: number, moveCount: number) {
  return {
    id, name: `Repertoire ${id}`, color: 'white' as const, startMoves: [], moveCount, coverageTarget: 1000,
    updatedAt: '2026-12-05T10:00:00Z',
  }
}

function respond(url: string, overrides: Record<string, Response>) {
  if (url in overrides) return overrides[url]
  if (url === '/api/repertoires') return json({ repertoires: [repertoire(1, 5), repertoire(2, 4)], limit: 50 })
  if (url === '/api/explorer/notes/index') {
    return json({ entries: [note('London System'), note('Caro-Kann Defense'), note(null)] })
  }
  if (url === '/api/study/sources') {
    return json({
      starters: [],
      studies: [{
        id: 'AbCdEfGh', name: 'London basics', author: 'someone', chapters: 4,
        fetchedAt: '2026-12-01T10:00:00Z', url: 'https://lichess.org/study/AbCdEfGh',
      }],
      limit: 20,
    })
  }
  throw new Error(`Unexpected request: ${url}`)
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
