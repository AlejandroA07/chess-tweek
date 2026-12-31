import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '../../test/render'
import type { CorpusStatus } from '../puzzles/puzzleCorpus'
import { PlayerRating } from './PlayerRating'

type Level = CorpusStatus['level']

const DEFAULT: Level = {
  automatic: true, waiting: false, rating: 1500, source: 'default', low: 1250, high: 1550, lichess: null,
  features: [], unused: [],
}
const LICHESS: Level = {
  automatic: true, waiting: false, rating: 1690, source: 'lichess', low: 1400, high: 1700,
  lichess: { best: 1690, current: 1460, checkedAt: '2026-12-26T10:00:00Z' },
  features: [], unused: [],
}

function stub(...levels: Array<Level | 'fails'>) {
  const fetchMock = vi.fn()
  for (const level of levels) {
    fetchMock.mockResolvedValueOnce(level === 'fails'
      ? { ok: false, status: 503, json: () => Promise.resolve({ error: 'puzzle_corpus_unavailable' }) }
      : { ok: true, status: 200, json: () => Promise.resolve({ level }) })
  }
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function sent(fetchMock: ReturnType<typeof stub>) {
  const [url, init] = fetchMock.mock.lastCall as [string, RequestInit]
  return { url, body: JSON.parse(init.body as string) as unknown }
}

describe('PlayerRating', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('explains the default and lets the owner set a rating', async () => {
    const fetchMock = stub(DEFAULT, { ...DEFAULT, rating: 1800, source: 'owner', low: 1550, high: 1850 })
    render(<PlayerRating />)

    expect(await screen.findByText(/Every feature uses 1500, the default/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reset' })).not.toBeInTheDocument()
    const input = screen.getByLabelText('Set your own rating')
    for (const value of ['399', '3201', '1500.5', '']) {
      fireEvent.change(input, { target: { value } })
      expect(screen.getByRole('button', { name: 'Save Rating' })).toBeDisabled()
    }
    fireEvent.change(input, { target: { value: '1800' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Rating' }))

    expect(await screen.findByText('Your rating is now 1800.')).toBeInTheDocument()
    expect(screen.getByText('Every feature uses 1800, the rating you set.')).toBeInTheDocument()
    expect(screen.getByText(/Puzzles come from 1550–1849/)).toBeInTheDocument()
    expect(sent(fetchMock)).toEqual({ url: '/api/admin/puzzle-corpus/level/rating', body: { rating: 1800 } })
  })

  it('names the features with a rating of their own', async () => {
    stub({ ...DEFAULT, features: [
      { feature: 'tactic_patterns', rating: 1350, low: 1100, high: 1400, waiting: false },
      { feature: 'puzzles', rating: null, low: 1250, high: 1550, waiting: false },
    ] })
    render(<PlayerRating />)
    expect(await screen.findByText('With their own rating, set on their pages: Tactical recognition 1350.')).toBeInTheDocument()
  })

  it('asks whether to go back to the current Lichess rating or the default', async () => {
    const fetchMock = stub(LICHESS, { ...LICHESS, rating: 1460 })
    render(<PlayerRating />)

    expect(await screen.findByText(/your best Lichess puzzle rating. It is 1460 now/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    expect(screen.getByRole('button', { name: 'The default, 1500' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Your current Lichess rating, 1460' }))

    expect(await screen.findByText('Your rating is now 1460.')).toBeInTheDocument()
    expect(sent(fetchMock)).toEqual({ url: '/api/admin/puzzle-corpus/level/reset', body: { to: 'lichess' } })
  })

  it('offers only the default without a Lichess rating, and says when a change fails', async () => {
    const fetchMock = stub({ ...DEFAULT, rating: 1800, source: 'owner' }, 'fails')
    render(<PlayerRating />)

    fireEvent.click(await screen.findByRole('button', { name: 'Reset' }))
    expect(screen.queryByRole('button', { name: /Lichess/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'The default, 1500' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Your rating could not be changed')
    expect(sent(fetchMock)).toEqual({ url: '/api/admin/puzzle-corpus/level/reset', body: { to: 'default' } })
  })
})
