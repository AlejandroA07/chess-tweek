import { fireEvent, screen, within, renderWithRouter } from '../../test/render'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FoldedStudiesAtPosition, StudyChapters, StudySourcesPanel } from './OpeningStudySources'
import { START_FEN } from './openingExplorer'
import { requestBody, requestUrl, settle } from '../../test/fetchStub'

const BF4 = 'rnbqkbnr/ppp1pppp/8/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR b KQkq - 1 2'
const SAVED = {
  id: 'KjivNw7F', name: 'Ideas in the London System', author: 'FunnyAnimatorJimTV', chapters: 16, sideLines: 68, sideLinesLeftOut: 0,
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

/** A study saved before side lines were kept, which the page offers to download again. */
function outdated(id: string, name: string) {
  return { ...SAVED, id, name, sideLines: null, url: `https://lichess.org/study/${id}` }
}

describe('StudySourcesPanel', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('offers Try again when the studies could not be loaded, and reads them again', async () => {
    let failing = true
    stub((url) => url === '/api/study/sources'
      ? failing ? response({ error: 'internal_error' }, 500) : response({ studies: [], limit: 40 })
      : undefined)
    renderWithRouter(<StudySourcesPanel onSessionFailure={vi.fn()} />)
    expect(screen.getByRole('heading', { level: 2, name: 'Studies' })).toHaveClass(/visuallyHidden/)
    expect(await screen.findByRole('alert')).toHaveTextContent('The studies could not be loaded.')
    failing = false
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'Add a study from Lichess' })).toBeInTheDocument()
    expect(screen.queryByText('The studies could not be loaded.')).not.toBeInTheDocument()
  })

  it('shows a new account only how to get and add a study', async () => {
    stub((url) => url === '/api/study/sources' ? response({ studies: [], limit: 40 }) : undefined)
    renderWithRouter(<StudySourcesPanel onSessionFailure={vi.fn()} />)
    expect(await screen.findByRole('link', { name: 'Find a study on Lichess' })).toHaveAttribute('href', 'https://lichess.org/study')
    expect(screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual(['Add a study from Lichess'])
    expect(screen.getByLabelText('Lichess study link')).toBeInTheDocument()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })

  it('downloads every outdated study again, one at a time', async () => {
    let saved = false
    const requests = stub((url, init) => {
      if (url === '/api/study/sources' && (init?.method ?? 'GET') === 'GET') {
        return response({ studies: saved ? [SAVED] : [outdated('KjivNw7F', 'First'), outdated('8isfzJc8', 'Second')], limit: 40 })
      }
      if (url === '/api/study/sources') {
        saved = true
        return response(SAVED)
      }
      return undefined
    })
    renderWithRouter(<StudySourcesPanel onSessionFailure={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Download 2 studies again' }))
    // Downloads in a batch are 1.5 seconds apart.
    expect(await screen.findByText('2 studies were saved.', {}, { timeout: 4_000 })).toBeInTheDocument()
    expect(requests.filter((request) => request.startsWith('POST'))).toEqual([
      'POST /api/study/sources {"link":"KjivNw7F"}',
      'POST /api/study/sources {"link":"8isfzJc8"}',
    ])
    expect(await screen.findByText(/by FunnyAnimatorJimTV · 16 chapters · 68 side lines · saved/)).toBeInTheDocument()
    expect(screen.getByText('1 of 40 studies.')).toBeInTheDocument()
  })

  it('names a failed link, stops a batch at the first failure, and removes a study after confirming', async () => {
    const requests = stub((url, init) => {
      const method = init?.method ?? 'GET'
      if (url === '/api/study/sources' && method === 'GET') return response({
        studies: [outdated('KjivNw7F', SAVED.name), outdated('8isfzJc8', 'Second')], limit: 40,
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

    fireEvent.click(screen.getByRole('button', { name: 'Download 2 studies again' }))
    expect(await screen.findByText('Ideas in the London System: The author of this study does not allow it to be downloaded.')).toBeInTheDocument()
    expect(requests.filter((request) => request.includes('8isfzJc8'))).toEqual([])

    fireEvent.click(screen.getByRole('button', { name: 'Remove Ideas in the London System' }))
    const confirm = screen.getByRole('group', { name: 'Remove Ideas in the London System' })
    expect(within(confirm).getByRole('button', { name: 'Keep study' })).toHaveFocus()
    fireEvent.click(within(confirm).getByRole('button', { name: 'Remove' }))
    expect(await screen.findByText('Ideas in the London System was removed.')).toBeInTheDocument()
    expect(requests).toContain('DELETE /api/study/sources/KjivNw7F')
  })

  it('downloads studies saved before side lines again, and says how many side lines were left out', async () => {
    let refreshed = false
    const requests = stub((url, init) => {
      if (url !== '/api/study/sources') return undefined
      if ((init?.method ?? 'GET') === 'GET') return response({
        limit: 40,
        studies: [{ ...SAVED, sideLines: refreshed ? 5000 : null, sideLinesLeftOut: refreshed ? 12 : 0 }],
      })
      refreshed = true
      return response({ ...SAVED, sideLines: 5000, sideLinesLeftOut: 12 })
    })
    renderWithRouter(<StudySourcesPanel onSessionFailure={vi.fn()} />)

    expect(await screen.findByText('1 study was saved without side lines. Download it again to add them.')).toBeInTheDocument()
    expect(screen.getByText(/16 chapters · no side lines yet · saved/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Download the study again' }))

    expect(await screen.findByText('This study has more side lines than Chess Tweek keeps, so 12 side lines were left out.')).toBeInTheDocument()
    expect(screen.getByText(/16 chapters · 5,000 side lines · saved/)).toBeInTheDocument()
    expect(screen.queryByText(/saved without side lines/)).not.toBeInTheDocument()
    expect(requests).toContain('POST /api/study/sources {"link":"KjivNw7F"}')
  })

  it('says a study was already removed', async () => {
    stub((url, init) => {
      if (url === '/api/study/sources' && (init?.method ?? 'GET') === 'GET') {
        return response({ studies: [SAVED], limit: 40 })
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

describe('Studies at a position', () => {
  afterEach(() => vi.unstubAllGlobals())

  const MATCHES = { matches: [{
    study: SAVED, chapterIndex: 2, chapterName: 'Main ideas', chapterUrl: 'https://lichess.org/study/KjivNw7F/AbCdEfGh',
    start: START_FEN, main: { ply: 3, comment: 'The London bishop comes out early.', next: ['Nf6', 'e3'] },
    sideLineCount: 2, sideLines: [{ line: 4, branchPly: 3, firstSan: 'c5', at: { ply: 3, comment: null, next: ['c5', 'e3'] } }],
  }, {
    study: SAVED, chapterIndex: 5, chapterName: 'Anti-London', chapterUrl: 'https://lichess.org/study/KjivNw7F/AbCdEfGi',
    start: START_FEN, main: null, sideLineCount: 1,
    sideLines: [{ line: 1, branchPly: 2, firstSan: 'Bf4', at: { ply: 3, comment: 'Worth knowing.', next: [] } }],
  }], chapterCount: 23 }

  it('lists the chapters with their comments, side lines folded, and opens one at the shown position', async () => {
    stub((url) => url.startsWith('/api/study/sources/at?') ? response(MATCHES) : undefined)
    const onOpen = vi.fn()
    const { container } = renderWithRouter(<StudyChapters fen={BF4} stepping={{ disabled: false, onOpen }} onSessionFailure={vi.fn()} />)

    expect(await screen.findByRole('link', { name: 'Main ideas' })).toHaveAttribute('href', 'https://lichess.org/study/KjivNw7F/AbCdEfGh')
    const [first, second] = [...container.querySelectorAll<HTMLElement>('ul > li')].filter((item) => item.querySelector('details') !== null)
    expect(within(first).getByText('Main line')).toBeInTheDocument()
    expect(within(first).getByText('The London bishop comes out early.')).toBeInTheDocument()
    expect(within(first).getByText('Nf6 e3')).toBeInTheDocument()
    fireEvent.click(within(first).getByRole('button', { name: 'Step through this chapter' }))
    expect(onOpen).toHaveBeenLastCalledWith(MATCHES.matches[0], 0, 3)

    const fold = first.querySelector('details')!
    expect(fold.open).toBe(false)
    fireEvent.click(within(fold).getByText('2 side lines'))
    expect(within(fold).getByText('Side line 2… c5')).toBeInTheDocument()
    expect(within(fold).getByText('It starts here', { exact: false })).toHaveTextContent('It starts here with c5 e3.')
    expect(within(fold).getByText('The first 1 of 2 side lines are listed.')).toBeInTheDocument()
    fireEvent.click(within(fold).getByRole('button', { name: 'Step through side line 2… c5' }))
    expect(onOpen).toHaveBeenLastCalledWith(MATCHES.matches[0], 4, 3)

    expect(within(second).getByText("The chapter's main line does not reach this position.")).toBeInTheDocument()
    expect(within(second).getByText('Side line 2. Bf4')).toBeInTheDocument()
    expect(within(second).getByText('Worth knowing.')).toBeInTheDocument()
    expect(screen.getByText('2 of 23 chapters are listed. Play on to see fewer.')).toBeInTheDocument()
  })

  it('has nothing to step through where the board belongs to something else', async () => {
    stub((url) => url.startsWith('/api/study/sources/at?') ? response(MATCHES) : undefined)
    renderWithRouter(<FoldedStudiesAtPosition fen={BF4} onSessionFailure={vi.fn()} />)

    const fold = screen.getByRole('region', { name: 'Studies at this position' }).querySelector('details')!
    fold.open = true
    fireEvent(fold, new Event('toggle'))
    expect(await within(fold).findByRole('link', { name: 'Main ideas' })).toBeInTheDocument()
    expect(within(fold).queryByRole('button', { name: /Step through/ })).not.toBeInTheDocument()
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
        studies: [outdated('KjivNw7F', 'First'), outdated('8isfzJc8', 'Second')].filter((study) => !saved.has(study.id)),
        limit: 40,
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

    fireEvent.click(await screen.findByRole('button', { name: 'Download 2 studies again' }))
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

    fireEvent.click(await screen.findByRole('button', { name: 'Refresh First' }))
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
      return searches === 1 ? response({ error: 'study_unavailable' }, 503) : response({ matches: [], chapterCount: 0 })
    })
    renderWithRouter(<StudyChapters fen={START_FEN} onSessionFailure={vi.fn()} />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Your studies could not be searched.')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByText(/None of your studies reaches this position/)).toBeInTheDocument()
    expect(searches).toBe(2)
  })

  it('stops adding when asked', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const requests = batch(false, true)
    renderWithRouter(<StudySourcesPanel onSessionFailure={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Download 2 studies again' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Stop adding' }))
    await vi.advanceTimersByTimeAsync(3_000)

    expect(await screen.findByText('Adding was stopped. No study was saved.')).toBeInTheDocument()
    expect(requests.filter((request) => request.startsWith('POST'))).toHaveLength(1)
  })
})
