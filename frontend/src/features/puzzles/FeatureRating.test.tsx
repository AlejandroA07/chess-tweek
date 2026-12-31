import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '../../test/render'
import { requestBody, requestUrl, settle } from '../../test/fetchStub'
import { FeatureRating } from './FeatureRating'
import type { CorpusStatus } from './puzzleCorpus'

type Feature = CorpusStatus['level']['features'][number]

const APP: Feature = { feature: 'tactic_patterns', rating: null, low: 1400, high: 1700, waiting: false }
const PREPARING: Feature = { ...APP, rating: 1350, waiting: true }
const OWN: Feature = { ...APP, rating: 1350, low: 1100, high: 1400 }

/** Answers the reads with `features` in turn, the last one again and again; a write takes the next one too. */
function stub(
  features: Array<Feature | 'fails'>,
  library: object = { fileKept: true, stored: { importerVersion: 'v1' }, latestImport: null },
  automatic = true,
) {
  const left = [...features]
  const writes: { url: string; body: unknown }[] = []
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
    if (init?.method === 'POST') writes.push({ url: requestUrl(input), body: JSON.parse(requestBody(init)) as unknown })
    const next = left.length > 1 ? left.shift() : left[0]
    return next === 'fails'
      ? new Response(JSON.stringify({ error: 'puzzle_corpus_unavailable' }), { status: 503 })
      : new Response(JSON.stringify({ ...library, level: { automatic, rating: 1650, features: [next] } }), { status: 200 })
  })))
  return writes
}

describe('FeatureRating', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('sets a rating for one feature and reloads it once its puzzles are ready', async () => {
    const writes = stub([APP, PREPARING, OWN])
    const onReady = vi.fn()
    render(<FeatureRating feature="tactic_patterns" name="Tactical recognition" onReady={onReady} />)

    expect(await screen.findByText('Tactical recognition follows your rating, 1650: puzzles rated 1400–1699.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Change the rating here' }))
    const input = screen.getByLabelText('Rating for Tactical recognition only')
    expect(input).toHaveValue(1650)
    expect(input).toHaveFocus()
    for (const value of ['399', '3201', '1350.5', '']) {
      fireEvent.change(input, { target: { value } })
      expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    }
    fireEvent.change(input, { target: { value: '1350' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Preparing the puzzles for the new rating'))
    expect(screen.getByRole('button', { name: 'Change the rating here' })).toHaveFocus()
    expect(onReady).not.toHaveBeenCalled()
    expect(writes).toEqual([{ url: '/api/admin/puzzle-corpus/level/features/tactic_patterns', body: { rating: 1350 } }])

    await waitFor(() => expect(onReady).toHaveBeenCalledOnce(), { timeout: 4000 })
    expect(screen.getByText('Tactical recognition: puzzles rated 1100–1399, from the rating set here, 1350.')).toBeInTheDocument()
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('goes back to the rating of the app', async () => {
    const writes = stub([OWN, APP])
    render(<FeatureRating feature="tactic_patterns" name="Tactical recognition" onReady={() => undefined} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Use the app’s rating, 1650' }))
    expect(await screen.findByText(/follows your rating/)).toBeInTheDocument()
    expect(writes).toEqual([{ url: '/api/admin/puzzle-corpus/level/features/tactic_patterns', body: { rating: null } }])
  })

  it('names the ratings chosen in Settings while the library does not follow the rating', async () => {
    const chosen = { fileKept: true, stored: { importerVersion: 'v1' }, latestImport: null }
    stub([OWN, APP], chosen, false)
    const { unmount } = render(<FeatureRating feature="tactic_patterns" name="Tactical recognition" onReady={() => undefined} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Use the ratings chosen in Settings' }))
    expect(await screen.findByText('Tactical recognition: puzzles rated 1400–1699, the ratings you chose in Settings.')).toBeInTheDocument()
    unmount()

    // Woodpecker always follows the rating.
    stub([{ ...APP, feature: 'woodpecker', low: 1400, high: 1450 }], chosen, false)
    render(<FeatureRating feature="woodpecker" name="Woodpecker" onReady={() => undefined} />)
    expect(await screen.findByText('Woodpecker follows your rating, 1650: puzzles rated 1400–1449.')).toBeInTheDocument()
  })

  it('says that the puzzles need the whole library when only the starter pack is there', async () => {
    stub([PREPARING], { fileKept: false, stored: { importerVersion: 'starter-pack-v1' }, latestImport: null })
    render(<FeatureRating feature="tactic_patterns" name="Tactical recognition" onReady={() => undefined} />)
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('come with the next download of the whole library'))
  })

  it.each(['downloading', 'importing', 'finalizing'])('prepares them while the kept file is stored again (%s)', async (phase) => {
    // The file now belongs to the running import, so the server no longer reports it as kept.
    stub([PREPARING], { fileKept: false, stored: { importerVersion: 'v1' }, latestImport: { phase } })
    render(<FeatureRating feature="tactic_patterns" name="Tactical recognition" onReady={() => undefined} />)
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Preparing the puzzles for the new rating'))
  })

  it('keeps the typed rating when saving fails, and shows nothing when the rating cannot be read', async () => {
    stub([APP, 'fails'])
    const { unmount } = render(<FeatureRating feature="tactic_patterns" name="Tactical recognition" onReady={() => undefined} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Change the rating here' }))
    fireEvent.change(screen.getByLabelText('Rating for Tactical recognition only'), { target: { value: '1350' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be changed')
    expect(screen.getByLabelText('Rating for Tactical recognition only')).toHaveValue(1350)
    unmount()

    stub([{ ...APP, feature: 'puzzles' }])
    const { container } = render(<FeatureRating feature="tactic_patterns" name="Tactical recognition" onReady={() => undefined} />)
    await waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })
})
