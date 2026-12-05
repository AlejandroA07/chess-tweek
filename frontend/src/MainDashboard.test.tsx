import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MainDashboard } from './MainDashboard'
import { START_FEN } from './openingExplorer'

const LISTS = ['hard_to_solve', 'wrong_moves', 'worth_repeating', 'retiring', 'mastered']

describe('MainDashboard', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows each destination\'s status line while connected', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => respond(input.toString(), {})))
    render(<MainDashboard connectionState="connected" onSessionFailure={vi.fn()} />)

    expect(await screen.findByText('3 of 12 lessons completed')).toBeInTheDocument()
    expect(await screen.findByText('120 stored games')).toBeInTheDocument()
    expect(screen.getByText('No reports yet')).toBeInTheDocument()
    expect(await screen.findByText('15 puzzles completed')).toBeInTheDocument()
    expect(await screen.findByText('1 position with notes in 1 opening')).toBeInTheDocument()
  })

  it('requests nothing while disconnected', () => {
    vi.stubGlobal('fetch', vi.fn())
    render(<MainDashboard connectionState="disconnected" onSessionFailure={vi.fn()} />)
    expect(screen.getAllByText('Connect Lichess to see your progress')).toHaveLength(5)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('marks only the failed card and reports a lost session', async () => {
    const onSessionFailure = vi.fn()
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) =>
      respond(input.toString(), { '/api/training/puzzles/repetition': json({}, 401) })))
    render(<MainDashboard connectionState="connected" onSessionFailure={onSessionFailure} />)

    expect(await screen.findByText('Could not be loaded')).toBeInTheDocument()
    expect(await screen.findByText('120 stored games')).toBeInTheDocument()
    await waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
  })
})

function respond(url: string, overrides: Record<string, Response>) {
  if (url in overrides) return overrides[url]
  if (url === '/api/training/courses/grandmaster-thinking-method/progress') {
    return json({
      courseKey: 'grandmaster-thinking-method', contentVersion: 1, completedLessons: 3, totalLessons: 12,
      recommendedLessonKey: 'read-the-last-move', lessons: {},
    })
  }
  if (url.startsWith('/api/games?')) return json({ total: 120, offset: 0, limit: 1, games: [] })
  if (url === '/api/training/puzzles/repetition') {
    return json({ lists: LISTS.map((list, index) => ({ list, puzzles: [5, 4, 3, 2, 1][index] })) })
  }
  if (url === '/api/explorer/notes/index') {
    return json({ entries: [{ source: 'owner', opening: 'London System', title: null, moves: [], uciMoves: [], fen: START_FEN, excerpt: 'A plan.' }] })
  }
  throw new Error(`Unexpected request: ${url}`)
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
