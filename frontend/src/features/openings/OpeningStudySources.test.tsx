import { fireEvent, screen, waitFor, within, renderWithRouter } from '../../test/render'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OpeningStudy } from './OpeningStudy'
import { StudiesAtPosition, StudySourcesPanel } from './OpeningStudySources'
import { START_FEN } from './openingExplorer'
import { requestBody, requestUrl, settle } from '../../test/fetchStub'

const D4 = { uci: 'd2d4', san: 'd4', fen: 'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1' }
const D5 = { uci: 'd7d5', san: 'd5', fen: 'rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 2' }
const BF4 = { uci: 'c1f4', san: 'Bf4', fen: 'rnbqkbnr/ppp1pppp/8/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR b KQkq - 1 2' }
const NF6 = { uci: 'g8f6', san: 'Nf6', fen: 'rnbqkb1r/ppp1pppp/5n2/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR w KQkq - 2 3' }
const ROUTE = { from: null, moves: ['d2d4', 'd7d5', 'c1f4'], puzzles: null }
const SAVED = {
  id: 'KjivNw7F', name: 'Ideas in the London System', author: 'FunnyAnimatorJimTV', chapters: 16,
  fetchedAt: '2026-11-30T12:00:00Z', url: 'https://lichess.org/study/KjivNw7F',
}

type Handler = (url: string, init?: RequestInit) => Response | undefined

function stub(handler: Handler) {
  const requests: string[] = []
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
    const url = requestUrl(input)
    requests.push(`${init?.method ?? 'GET'} ${decodeURIComponent(url)}${init?.body ? ` ${requestBody(init)}` : ''}`)
    const result = handler(url, init)
    if (result === undefined) throw new Error(`Unexpected request: ${url}`)
    return result
  })))
  return requests
}

function response(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return status === 204
    ? new Response(null, { status })
    : new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })
}

function starter(id: string, opening: string, name: string, added = false) {
  return { id, opening, name, author: 'Author', url: `https://lichess.org/study/${id}`, added }
}

describe('StudySourcesPanel', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('offers Try again when the studies could not be loaded, and reads them again', async () => {
    let failing = true
    stub((url) => url === '/api/study/sources'
      ? failing ? response({ error: 'internal_error' }, 500) : response({ starters: [], studies: [], limit: 40 })
      : undefined)
    renderWithRouter(<StudySourcesPanel onSessionFailure={vi.fn()} />)
    expect(screen.getByRole('heading', { level: 2, name: 'Studies' })).toHaveClass(/visuallyHidden/)
    expect(await screen.findByRole('alert')).toHaveTextContent('The studies could not be loaded.')
    failing = false
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'Starter studies' })).toBeInTheDocument()
    expect(screen.queryByText('The studies could not be loaded.')).not.toBeInTheDocument()
  })

  it('adds every missing starter study one at a time and lists saved studies', async () => {
    let saved = false
    const requests = stub((url, init) => {
      if (url === '/api/study/sources' && (init?.method ?? 'GET') === 'GET') return response({
        starters: [
          starter('KjivNw7F', 'London System', 'Ideas in the London System', saved),
          starter('8isfzJc8', 'Caro-Kann Defense', 'Learn the Caro-Kann like a BOSS', saved),
        ],
        studies: saved ? [SAVED] : [],
        limit: 40,
      })
      if (url === '/api/study/sources') {
        saved = true
        return response(SAVED)
      }
      return undefined
    })
    renderWithRouter(<StudySourcesPanel onSessionFailure={vi.fn()} />)

    expect(await screen.findByRole('heading', { name: 'London System' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ideas in the London System' })).toHaveAttribute('href', 'https://lichess.org/study/KjivNw7F')
    expect(screen.getByText('No studies yet. Add a starter study or paste a link.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Add all 2 starter studies' }))
    // Downloads in a batch are 1.5 seconds apart.
    expect(await screen.findByText('2 studies were saved.', {}, { timeout: 4_000 })).toBeInTheDocument()
    expect(requests.filter((request) => request.startsWith('POST'))).toEqual([
      'POST /api/study/sources {"link":"KjivNw7F"}',
      'POST /api/study/sources {"link":"8isfzJc8"}',
    ])
    expect(await screen.findByText(/by FunnyAnimatorJimTV · 16 chapters/)).toBeInTheDocument()
    expect(screen.getByText('1 of 40 studies.')).toBeInTheDocument()
  })

  it('names a failed link, stops a batch at the first failure, and removes a study after confirming', async () => {
    const requests = stub((url, init) => {
      const method = init?.method ?? 'GET'
      if (url === '/api/study/sources' && method === 'GET') return response({
        starters: [starter('KjivNw7F', 'London System', 'Ideas'), starter('8isfzJc8', 'London System', 'Second')],
        studies: [SAVED], limit: 40,
      })
      if (url === '/api/study/sources' && requestBody(init).includes('KjivNw7F')) {
        return response({ error: 'study_not_shareable' }, 409)
      }
      if (url === '/api/study/sources') return response({ error: 'study_not_found' }, 404)
      if (url === '/api/study/sources/KjivNw7F' && method === 'DELETE') return response(null, 204)
      return undefined
    })
    renderWithRouter(<StudySourcesPanel onSessionFailure={vi.fn()} />)

    fireEvent.change(await screen.findByLabelText('Lichess study link'), { target: { value: 'https://lichess.org/study/AbCd1234' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add study' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('That link: Lichess has no public study at that link.')

    fireEvent.click(screen.getByRole('button', { name: 'Add all 2 starter studies' }))
    expect(await screen.findByText('Ideas: The author of this study does not allow it to be downloaded.')).toBeInTheDocument()
    expect(requests.filter((request) => request.includes('8isfzJc8'))).toEqual([])

    fireEvent.click(screen.getByRole('button', { name: 'Remove Ideas in the London System' }))
    const confirm = screen.getByRole('group', { name: 'Remove Ideas in the London System' })
    expect(within(confirm).getByRole('button', { name: 'Keep study' })).toHaveFocus()
    fireEvent.click(within(confirm).getByRole('button', { name: 'Remove' }))
    expect(await screen.findByText('Ideas in the London System was removed.')).toBeInTheDocument()
    expect(requests).toContain('DELETE /api/study/sources/KjivNw7F')
  })

  it('says a study was already removed', async () => {
    stub((url, init) => {
      if (url === '/api/study/sources' && (init?.method ?? 'GET') === 'GET') {
        return response({ starters: [], studies: [SAVED], limit: 40 })
      }
      if (url === '/api/study/sources/KjivNw7F') return response({ error: 'study_not_found' }, 404)
      return undefined
    })
    renderWithRouter(<StudySourcesPanel onSessionFailure={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Remove Ideas in the London System' }))
    fireEvent.click(within(screen.getByRole('group', { name: 'Remove Ideas in the London System' })).getByRole('button', { name: 'Remove' }))
    expect(await screen.findByText('Ideas in the London System was already removed.')).toBeInTheDocument()
  })
})

describe('Study page sources', () => {
  afterEach(() => vi.unstubAllGlobals())

  function api(extra: Handler = () => undefined): Handler {
    return (url, init) => {
      const custom = extra(url, init)
      if (custom !== undefined) return custom
      if (url === '/api/study/variation') return response({
        start: START_FEN, variation: [D4, D5, BF4], fen: BF4.fen, opening: { eco: 'D02', name: 'London System' }, mainLineOpening: null,
        positionGames: 5000, mainLine: [{ ...NF6, games: 3000 }], ending: 'ply_limit', games: [], stale: false,
      })
      if (url.startsWith('/api/explorer/notes?')) return response({ note: null })
      if (url.startsWith('/api/study/puzzles?')) return response({ opening: 'London System', source: null, packages: [] })
      if (url.startsWith('/api/study/sources/at?')) return response({ matches: new URL(url, 'http://localhost').searchParams.get('fen') === BF4.fen ? [{
        study: SAVED, chapterIndex: 2, chapterName: 'Main ideas', chapterUrl: 'https://lichess.org/study/KjivNw7F/AbCdEfGh',
        ply: 3, comment: 'The London bishop comes out early.', next: ['Nf6', 'e3'],
      }] : [] })
      if (url === '/api/study/sources/KjivNw7F/chapters/2') return response({
        study: SAVED, chapterIndex: 2, name: 'Main ideas', url: 'https://lichess.org/study/KjivNw7F/AbCdEfGh',
        start: START_FEN, intro: 'Welcome.',
        moves: [{ ...D4, comment: null }, { ...D5, comment: null }, { ...BF4, comment: 'The London bishop comes out early.' },
          { ...NF6, comment: 'Black develops.' }],
      })
      return undefined
    }
  }

  it('shows the chapters at the position and steps through one with its comments', async () => {
    stub(api())
    renderWithRouter(<OpeningStudy route={ROUTE} onSessionFailure={vi.fn()} />)

    const panel = await screen.findByRole('region', { name: 'Studies at this position' })
    expect(await within(panel).findByRole('link', { name: 'Main ideas' })).toHaveAttribute('href', 'https://lichess.org/study/KjivNw7F/AbCdEfGh')
    expect(within(panel).getByText('The London bishop comes out early.')).toBeInTheDocument()
    expect(within(panel).getByText('Nf6 e3')).toBeInTheDocument()

    fireEvent.click(within(panel).getByRole('button', { name: 'Step through this chapter' }))
    const chapter = await screen.findByRole('region', { name: 'Main ideas' })
    expect(await screen.findByRole('img', { name: 'Study board, Main ideas (Ideas in the London System): after 2. Bf4: Black to move' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Next move' }))
    expect(within(chapter).getByText('Black develops.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'First position' }))
    expect(within(chapter).getByText('Welcome.')).toBeInTheDocument()

    fireEvent.click(within(chapter).getByRole('button', { name: 'Back to the main line' }))
    expect(screen.getByRole('region', { name: 'Main line' })).toBeInTheDocument()
  })

  it('loads the Wikibooks page only when asked and credits it', async () => {
    let calls = 0
    const requests = stub(api((url) => {
      if (url !== '/api/study/wikibooks') return undefined
      calls++
      return calls === 1 ? response({ error: 'wikibooks_unavailable' }, 503) : response({ status: 'found', page: {
        title: 'Chess Opening Theory/1. d4/1...d5', url: 'https://en.wikibooks.org/wiki/Chess_Opening_Theory/1._d4/1...d5',
        plies: 2, text: 'Black contests the centre.\n\nSecond paragraph.', fetchedAt: '2026-11-30T12:00:00Z', stale: false,
        license: 'CC BY-SA 4.0',
      } })
    }))
    renderWithRouter(<OpeningStudy route={ROUTE} onSessionFailure={vi.fn()} />)

    const panel = await screen.findByRole('region', { name: 'Wikibooks' })
    expect(requests.some((request) => request.includes('/api/study/wikibooks'))).toBe(false)
    fireEvent.click(within(panel).getByRole('button', { name: 'Load the Wikibooks page' }))
    expect(await within(panel).findByText('Wikibooks could not be reached.')).toBeInTheDocument()
    fireEvent.click(within(panel).getByRole('button', { name: 'Try again' }))

    expect(await within(panel).findByRole('link', { name: '1. d4/1...d5' })).toBeInTheDocument()
    expect(within(panel).getByText('The nearest page covers the first 2 of the line\'s 3 moves.')).toBeInTheDocument()
    expect(within(panel).getByText(/Black contests the centre/)).toBeInTheDocument()
    expect(within(panel).getByRole('link', { name: 'CC BY-SA 4.0' })).toHaveAttribute('href', 'https://creativecommons.org/licenses/by-sa/4.0/')
    expect(requests).toContain('POST /api/study/wikibooks {"from":null,"moves":["d2d4","d7d5","c1f4"]}')
  })

  it('says there is no Wikibooks page for a saved start position', async () => {
    stub(api())
    renderWithRouter(<OpeningStudy route={{ from: BF4.fen, moves: [], puzzles: null }} onSessionFailure={vi.fn()} />)

    const panel = await screen.findByRole('region', { name: 'Wikibooks' })
    expect(within(panel).getByText(/there is none for a saved position/)).toBeInTheDocument()
    await waitFor(() => expect(within(panel).queryByRole('button')).not.toBeInTheDocument())
  })
})

describe('Adding many studies', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  function batch(limitedOnce: boolean, alwaysLimited = false) {
    const saved = new Set<string>()
    let limited = false
    const requests = stub((url, init) => {
      if (url === '/api/study/sources' && (init?.method ?? 'GET') === 'GET') return response({
        starters: [starter('KjivNw7F', 'London System', 'First', saved.has('KjivNw7F')),
          starter('8isfzJc8', 'London System', 'Second', saved.has('8isfzJc8'))],
        studies: [], limit: 40,
      })
      if (url === '/api/study/sources') {
        const id = requestBody(init).includes('KjivNw7F') ? 'KjivNw7F' : '8isfzJc8'
        if (alwaysLimited || (limitedOnce && id === '8isfzJc8' && !limited)) {
          limited = true
          return response({ error: 'lichess_rate_limited' }, 429, { 'Retry-After': '2' })
        }
        saved.add(id)
        return response({ ...SAVED, id, url: `https://lichess.org/study/${id}` })
      }
      return undefined
    })
    return requests
  }

  it('waits out a Lichess pause, announcing it once, and continues with the same study', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const requests = batch(true)
    renderWithRouter(<StudySourcesPanel onSessionFailure={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Add all 2 starter studies' }))
    const status = await screen.findByText('Lichess asked for a pause. Continuing with Second in about 2 seconds.', {}, { timeout: 4_000 })
    expect(status).toHaveAttribute('role', 'status')
    expect(screen.getByText(/left$/)).toHaveAttribute('aria-hidden', 'true')
    await vi.advanceTimersByTimeAsync(3_000)

    expect(await screen.findByText('2 studies were saved.', {}, { timeout: 4_000 })).toBeInTheDocument()
    expect(requests.filter((request) => request.startsWith('POST'))).toEqual([
      'POST /api/study/sources {"link":"KjivNw7F"}',
      'POST /api/study/sources {"link":"8isfzJc8"}',
      'POST /api/study/sources {"link":"8isfzJc8"}',
    ])
  })

  it('stops after the most waits and names the study', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const requests = batch(false, true)
    renderWithRouter(<StudySourcesPanel onSessionFailure={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Add First' }))
    await vi.advanceTimersByTimeAsync(10_000)

    expect(await screen.findByText('First: Lichess asked Chess Tweek to slow down. Try again in 2 seconds.')).toBeInTheDocument()
    // The first try and three waits.
    expect(requests.filter((request) => request.startsWith('POST'))).toHaveLength(4)
  })

  it('searches the studies again on Try again after a failed search', async () => {
    let searches = 0
    stub((url) => {
      if (!url.startsWith('/api/study/sources/at?')) return undefined
      searches += 1
      return searches === 1 ? response({ error: 'study_unavailable' }, 503) : response({ matches: [] })
    })
    renderWithRouter(<StudiesAtPosition fen={START_FEN} disabled={false} onOpenChapter={vi.fn()} onSessionFailure={vi.fn()} />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Your studies could not be searched.')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByText(/None of your studies reaches this position/)).toBeInTheDocument()
    expect(searches).toBe(2)
  })

  it('stops adding when asked', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const requests = batch(false, true)
    renderWithRouter(<StudySourcesPanel onSessionFailure={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Add all 2 starter studies' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Stop adding' }))
    await vi.advanceTimersByTimeAsync(3_000)

    expect(await screen.findByText('Adding was stopped. No study was saved.')).toBeInTheDocument()
    expect(requests.filter((request) => request.startsWith('POST'))).toHaveLength(1)
  })
})
