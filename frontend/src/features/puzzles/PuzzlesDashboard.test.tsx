import { fireEvent, screen, waitFor, renderWithRouter } from '../../test/render'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PuzzleTraining } from './PuzzleTraining'
import { completedText, newOwnText, repetitionText } from './PuzzlesDashboard'
import { requestUrl, settle } from '../../test/fetchStub'

const LISTS = ['hard_to_solve', 'wrong_moves', 'worth_repeating', 'retiring', 'mastered']

describe('PuzzlesDashboard', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows six equal cards, three across, each opening its Puzzles area with a status line', async () => {
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => respond(requestUrl(input), {}))))
    renderWithRouter(<PuzzleTraining connectionState="connected" route={{ kind: 'dashboard' }} onSessionFailure={vi.fn()} />)

    const cards = screen.getByRole('list', { name: 'Puzzles areas' })
    expect(cards).toHaveAttribute('data-columns', '3')
    expect(screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual([
      'Random', 'Themes', 'Openings', 'Pattern ladders', 'Repetition', 'Own Puzzles',
    ])
    for (const [title, href] of [
      ['Random', '#/puzzles/random'],
      ['Themes', '#/puzzles/themes'],
      ['Openings', '#/puzzles/openings'],
      ['Pattern ladders', '#/puzzles/ladders'],
      ['Repetition', '#/puzzles/repetition'],
      ['Own Puzzles', '#/puzzles/own'],
    ]) {
      expect(screen.getByRole('link', { name: `Open ${title}` })).toHaveAttribute('href', href)
    }

    // Every completed puzzle sits in one list, Mastered included; the hidden "mix" theme is not counted.
    expect(await screen.findByText('1,213 puzzles completed')).toBeInTheDocument()
    expect(await screen.findByText('2 themes')).toBeInTheDocument()
    expect(await screen.findByText('1 opening family')).toBeInTheDocument()
    expect(await screen.findByText('3 patterns')).toBeInTheDocument()
    expect(await screen.findByText('1,210 puzzles to repeat; 3 Mastered')).toBeInTheDocument()
    expect(await screen.findByText('4 new Own Puzzles')).toBeInTheDocument()
    // No introduction above the cards: their only second-level heading is hidden, for screen readers.
    expect(screen.getByRole('heading', { level: 2 })).toHaveClass(/visuallyHidden/)
  })

  it('shows the connection line and requests nothing while disconnected', () => {
    vi.stubGlobal('fetch', vi.fn())
    renderWithRouter(<PuzzleTraining connectionState="disconnected" route={{ kind: 'dashboard' }} onSessionFailure={vi.fn()} />)
    expect(screen.getAllByText('Connect Lichess to train puzzles')).toHaveLength(6)
    expect(screen.getByRole('link', { name: 'Open Random' })).toHaveAttribute('href', '#/puzzles/random')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('shows loading while the connection is checked and a failure when the session service is unavailable', () => {
    vi.stubGlobal('fetch', vi.fn())
    const { rerender } = renderWithRouter(
      <PuzzleTraining connectionState="checking" route={{ kind: 'dashboard' }} onSessionFailure={vi.fn()} />,
    )
    expect(screen.getAllByText('Loading…')).toHaveLength(6)
    rerender(<PuzzleTraining connectionState="unavailable" route={{ kind: 'dashboard' }} onSessionFailure={vi.fn()} />)
    expect(screen.getAllByText('Could not be loaded')).toHaveLength(6)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('marks only the card whose request failed, and reports a lost session', async () => {
    const onSessionFailure = vi.fn()
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) =>
      settle(() => respond(requestUrl(input), { '/api/training/puzzles/ladders': json({ code: 'not_connected' }, 401) }))))
    renderWithRouter(<PuzzleTraining connectionState="connected" route={{ kind: 'dashboard' }} onSessionFailure={onSessionFailure} />)

    expect(await screen.findByText('Could not be loaded')).toBeInTheDocument()
    expect(await screen.findByText('4 new Own Puzzles')).toBeInTheDocument()
    await waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
  })

  it('reads only the failed counts again on Try again', async () => {
    const reads: string[] = []
    let ladderReads = 0
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)
      reads.push(url)
      if (url === '/api/training/puzzles/ladders' && ++ladderReads === 1) return json({ error: 'internal_error' }, 500)
      return respond(url, {})
    })))
    renderWithRouter(<PuzzleTraining connectionState="connected" route={{ kind: 'dashboard' }} onSessionFailure={vi.fn()} />)

    expect(await screen.findByText('Could not be loaded')).toBeInTheDocument()
    expect(await screen.findByText('4 new Own Puzzles')).toBeInTheDocument()
    const before = reads.length
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByText('3 patterns')).toBeInTheDocument()
    expect(reads.slice(before)).toEqual(['/api/training/puzzles/ladders'])
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })

  it('words empty progress plainly', () => {
    expect(completedText(0)).toBe('No puzzles completed yet')
    expect(completedText(1)).toBe('1 puzzle completed')
    expect(repetitionText(0, 0)).toBe('No puzzles to repeat')
    expect(repetitionText(1, 0)).toBe('1 puzzle to repeat')
    expect(repetitionText(0, 2)).toBe('No puzzles to repeat; 2 Mastered')
    expect(newOwnText(0)).toBe('No new Own Puzzles')
    expect(newOwnText(1)).toBe('1 new Own Puzzle')
  })
})

function respond(url: string, overrides: Record<string, Response>) {
  if (url in overrides) return overrides[url]
  if (url === '/api/training/puzzles/categories') return json({ categories: categories() })
  if (url === '/api/training/puzzles/repetition') {
    return json({ lists: LISTS.map((list, index) => ({ list, puzzles: [1_000, 200, 10, 0, 3][index] })) })
  }
  if (url === '/api/training/puzzles/ladders') {
    return json({
      patterns: [
        { key: 'fork', name: 'Fork', group: 'Motifs', puzzles: 10 },
        { key: 'pin', name: 'Pin', group: 'Motifs', puzzles: 8 },
        { key: 'operaMate', name: 'Opera mate', group: 'Mates', puzzles: 2 },
      ],
    })
  }
  if (url === '/api/training/own-puzzles') {
    return json({
      newPuzzles: 4,
      newBySource: { lichess: 3, chesscom: 1 },
      discarded: 0,
      lists: LISTS.map((list) => ({ list, puzzles: 0 })),
      groups: { total: 4, openings: [], phases: [], tactics: [] },
    })
  }
  throw new Error(`Unexpected request: ${url}`)
}

function categories() {
  return [
    { kind: 'theme', key: 'fork', name: 'Fork', group: 'Motifs', parentKey: null, puzzles: 10 },
    { kind: 'theme', key: 'pin', name: 'Pin', group: 'Motifs', parentKey: null, puzzles: 8 },
    { kind: 'theme', key: 'mix', name: 'Healthy mix', group: 'Recommended', parentKey: null, puzzles: 9 },
    { kind: 'opening-family', key: 'Sicilian_Defense', name: 'Sicilian Defense', group: 'Openings', parentKey: null, puzzles: 9 },
    {
      kind: 'opening-variation', key: 'Sicilian_Defense_Najdorf_Variation', name: 'Sicilian Defense: Najdorf Variation',
      group: 'Openings', parentKey: 'Sicilian_Defense', puzzles: 4,
    },
  ]
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
