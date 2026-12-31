import { act, fireEvent, screen, waitFor, within, renderWithRouter } from '../../test/render'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ThinkingPractice } from '../practice/ThinkingPractice'
import { requestUrl, settle } from '../../test/fetchStub'
import type { TacticSize } from './tacticsApi'

const BASE = '/api/training/puzzles/tactics'
const PUZZLE_FEN = '2N3k1/p5pp/1p3p2/4pb2/8/8/PP4PP/6K1 w - - 0 30'

type SetState = { number: number; puzzles: number; started: number; clean: number }

const size = (tactic: string, first: string, second: string | null, low: number, puzzles: number): TacticSize =>
  ({ tactic, first, second, band: `${low}-${low + 50}`, low, high: low + 50, puzzles })

const SIZES = [
  size('fork', 'queen', null, 1500, 25_000), size('fork', 'knight', null, 1500, 9_000), size('fork', 'king', null, 1500, 4),
  size('fork', 'knight', null, 1700, 800),
  size('pin', 'rook', 'takes', 1500, 300), size('pin', 'rook', 'holds', 1500, 40), size('pin', 'bishop', 'takes', 1500, 12),
  size('pin', 'bishop', 'holds', 1500, 5), size('pin', 'rook', 'takes', 1700, 90),
  size('intermezzo', 'queen', 'check', 1500, 30), size('intermezzo', 'queen', 'quiet', 1500, 15),
  size('xRayAttack', 'rook', null, 1500, 3),
]

const ATTEMPT = {
  attemptId: 7, puzzleId: 42, externalId: '4p7AO', positionFen: PUZZLE_FEN, setupMove: 'b1f5',
  rating: 1650, ownerMoves: 2, fastSolveLimitMillis: 30_000, currentList: null,
}

const REVEALED = {
  remainingMoves: ['c8e7', 'g8f7', 'e7f5'],
  completion: {
    previousList: null, list: 'hard_to_solve', successes: 0, strikes: 0, wrongMoves: 0, hintUsed: false, elapsedMillis: 4_200,
    fastSolveLimitMillis: 30_000, gameUrl: 'https://lichess.org/game/OHeXKNku/black#52', themes: ['fork'],
  },
}

/** What the page reads of the library: the owner's rating. */
const corpus = (rating: number) => ({
  level: {
    automatic: true, rating,
    features: [{ feature: 'tactic_patterns', rating: null, low: 1500, high: 1900, waiting: false }],
  },
})

function response(body: unknown, status = 200) {
  return status === 204
    ? new Response(null, { status })
    : new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

/** A server that keeps one set for each choice, by its address; `answer` can take a request before it. */
function serve({ sizes = SIZES, rating = 1528, sets = {}, answer = () => undefined }: {
  sizes?: TacticSize[]
  rating?: number
  sets?: Record<string, SetState | undefined>
  answer?: (request: string) => Response | undefined
} = {}) {
  const requests: string[] = []
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
    const request = `${init?.method ?? 'GET'} ${requestUrl(input)}`
    requests.push(request)
    const own = answer(request)
    if (own !== undefined) return own
    if (request === `GET ${BASE}`) return response({ sizes })
    if (request === 'GET /api/admin/puzzle-corpus') return response(corpus(rating))
    if (request.endsWith('/attempts/7/reveal')) return response(REVEALED)
    if (request.endsWith('/attempts/7/hint')) return response({ fromSquare: 'c8' })
    const [, choice, action] = /tactics\/(.+)\/(set|sets|attempts)$/.exec(request) ?? []
    const set = sets[choice]
    if (action === 'set') return response({ set: set ?? null })
    if (action === 'sets') {
      sets[choice] = { number: (set?.number ?? 0) + 1, puzzles: 20, started: 0, clean: 0 }
      return response(null, 204)
    }
    if (action === 'attempts') {
      const next = { ...set ?? { number: 1, puzzles: 20, started: 0, clean: 0 } }
      next.started++
      sets[choice] = next
      return response({ attempt: ATTEMPT, set: next }, 201)
    }
    throw new Error(`Unexpected request: ${request}`)
  })))
  return requests
}

function show(connectionState: 'connected' | 'unavailable' = 'connected') {
  const onSessionFailure = vi.fn()
  const { unmount } = renderWithRouter(
    <ThinkingPractice connectionState={connectionState} route={{ kind: 'tactics' }} onSessionFailure={onSessionFailure} />)
  return { onSessionFailure, unmount }
}

const tactic = () => screen.findByRole('button', { name: /^Tactic / })
const select = (name: string) => screen.getByRole<HTMLSelectElement>('combobox', { name })
const texts = (name: string) => [...select(name).options].map((option) => `${option.textContent}${option.disabled ? ' -' : ''}`)
const start = () => screen.findByRole('button', { name: 'Start' })
const amounts = () => screen.getAllByText(/^[\d,]+ puzzles?$/).map((element) => element.textContent)
/** The solution comes with a second press in the same position. */
const solution = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Hint' }))
  await screen.findByText(/Press Hint again for the solution/)
  fireEvent.click(screen.getByRole('button', { name: 'Hint' }))
}
const pick = async (name: RegExp) => {
  fireEvent.click(await tactic())
  fireEvent.click(within(screen.getByRole('list', { name: 'Tactics' })).getByRole('button', { name }))
}
const posts = (requests: string[]) => requests.filter((request) => request.startsWith('POST'))

describe('Tactical recognition', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('shows the board at once with every fork at the rating, and starts no puzzle before Start', async () => {
    const requests = serve()
    show()
    expect(screen.getByRole('img', { name: 'The starting position' })).toBeInTheDocument()
    expect(await start()).toBeEnabled()
    expect(await tactic()).toHaveTextContent('Fork')
    expect(texts('Piece that forks')).toEqual([
      'Mixed', 'Queen', 'Knight', 'King, too few puzzles -',
    ])
    expect(texts('Rating')).toEqual(['All, 1500–1750', '1500–1550', '1700–1750'])
    expect(amounts()).toEqual(['34,004 puzzles', '34,004 puzzles', '34,004 puzzles'])
    expect(screen.getByText('One piece attacks two targets at the same time.')).toBeInTheDocument()
    expect(screen.getByText('Each set has 20 puzzles at random, few pieces first, then more, and at the end crowded boards with more moves to find.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Questions before you move' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to Practice dashboard' })).toHaveAttribute('href', '#/training/thinking')
    expect(posts(requests)).toEqual([])
  })

  it('lists the tactics that have enough puzzles at the chosen rating, and searches them', async () => {
    serve()
    show()
    fireEvent.click(await tactic())
    const search = screen.getByRole('searchbox', { name: 'Search tactics' })
    expect(search).toHaveFocus()
    const names = () => within(screen.getByRole('list', { name: 'Tactics' })).queryAllByRole('button').map((button) => button.textContent)
    // X-ray attack has too few to play.
    expect(names()).toEqual(['Fork', 'Pin', 'Intermezzo'])
    fireEvent.change(search, { target: { value: 'inter' } })
    expect(names()).toEqual(['Intermezzo'])
    fireEvent.change(search, { target: { value: 'dragon' } })
    expect(screen.getByText('Nothing has that name.')).toBeInTheDocument()
    fireEvent.keyDown(search, { key: 'Escape' })
    expect(await tactic()).toHaveFocus()

    fireEvent.change(select('Rating'), { target: { value: '1700-1750' } })
    fireEvent.click(await tactic())
    expect(names()).toEqual(['Fork', 'Pin'])
  })

  it('has the two choices of each tactic, with what is left after each, and remembers them', async () => {
    serve()
    const { unmount } = show()
    await pick(/^Pin/)
    expect(await tactic()).toHaveFocus()
    expect(texts('Piece that pins')).toEqual(['Mixed', 'Rook', 'Bishop'])
    expect(texts('What the pin does')).toEqual(['Mixed', 'Takes it', 'Holds it'])
    fireEvent.change(select('What the pin does'), { target: { value: 'holds' } })
    expect(texts('Piece that pins')).toEqual(['Mixed', 'Rook', 'Bishop, too few puzzles -'])
    expect(texts('Rating')).toEqual(['All, 1500–1750', '1500–1550', '1700–1750, too few puzzles -'])
    fireEvent.change(select('Piece that pins'), { target: { value: 'rook' } })
    expect(texts('What the pin does')).toEqual(['Mixed', 'Takes it', 'Holds it'])
    // The tactic, then the piece, then both choices; the rating's box has the same as the last.
    expect(amounts()).toEqual(['357 puzzles', '340 puzzles', '40 puzzles', '40 puzzles'])
    unmount()

    show()
    expect(await start()).toBeInTheDocument()
    expect(select('Piece that pins')).toHaveValue('rook')
    expect(select('What the pin does')).toHaveValue('holds')

    // The in-between moves that neither check nor take are only in Mixed; another tactic starts mixed.
    await pick(/^Intermezzo/)
    expect(texts('How it gains time')).toEqual(['Mixed', 'With check'])
    await pick(/^Fork/)
    expect(select('Piece that forks')).toHaveValue('')
  })

  it('keeps a set for each order, and has every rating together', async () => {
    const requests = serve({ sets: { 'fork/mixed/mixed/1500-1550/pieces': { number: 1, puzzles: 20, started: 6, clean: 5 } } })
    const { unmount } = show()
    expect(await screen.findByRole('button', { name: 'Go on with puzzle 7 of 20' })).toBeInTheDocument()
    const order = (name: string) => within(screen.getByRole('group', { name: 'Order of the puzzles' })).getByRole('button', { name })
    expect(order('Fewest pieces first')).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(order('Easiest first'))
    expect(await start()).toBeInTheDocument()
    expect(order('Easiest first')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Each set has 20 puzzles at random, the lowest rating first.')).toBeInTheDocument()
    fireEvent.change(select('Rating'), { target: { value: 'all' } })
    expect(amounts()[0]).toBe('34,804 puzzles')
    fireEvent.click(await start())
    expect(await screen.findByText('1 of 20')).toBeInTheDocument()
    expect(posts(requests)).toEqual([`POST ${BASE}/fork/mixed/mixed/all/rating/attempts`])
    unmount()

    show()
    expect(await screen.findByRole('button', { name: 'Go on with puzzle 2 of 20' })).toBeInTheDocument()
    expect(select('Rating')).toHaveValue('all')
    fireEvent.click(order('Fewest pieces first'))
    fireEvent.change(select('Rating'), { target: { value: '1500-1550' } })
    expect(await screen.findByRole('button', { name: 'Go on with puzzle 7 of 20' })).toBeInTheDocument()
  })

  it("opens at the owner's rating", async () => {
    serve({ rating: 1950 })
    show()
    expect(await start()).toBeInTheDocument()
    expect(select('Rating')).toHaveValue('1700-1750')
  })

  it('works when the rating cannot be read, and does not keep asking for it', async () => {
    const requests = serve({ answer: (request) =>
      request === 'GET /api/admin/puzzle-corpus' ? response({ error: 'corpus_unavailable' }, 503) : undefined })
    show()
    expect(await start()).toBeEnabled()
    expect(select('Rating')).toHaveValue('1500-1550')
    fireEvent.click(await start())
    expect(await screen.findByText('1 of 20')).toBeInTheDocument()
    expect(requests.filter((request) => request.endsWith('/puzzle-corpus')).length).toBeLessThanOrEqual(3)
  })

  it('plays the set of the choice, and ends it with a result and the next set', async () => {
    const choice = 'pin/rook/takes/1500-1550/pieces'
    localStorage.setItem('chess-tweek.tactical-recognition.choice',
      JSON.stringify({ tactic: 'pin', first: 'rook', second: 'takes', band: '1500-1550' }))
    const sets: Record<string, SetState | undefined> = { [choice]: { number: 2, puzzles: 20, started: 18, clean: 13 } }
    const requests = serve({ sets })
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Go on with puzzle 19 of 20' }))

    // Focus moves in an effect, just after the page has drawn.
    await waitFor(() => expect(screen.getByRole('heading', { name: 'White to move' })).toHaveFocus())
    // Nothing else stands between the side to move and the questions.
    for (const fact of ['Training List', 'Fast-solve limit', 'Wrong Moves', 'Set']) {
      expect(screen.queryByText(fact)).not.toBeInTheDocument()
    }
    expect(screen.queryByRole('button', { name: 'Show solution' })).not.toBeInTheDocument()
    expect(screen.queryByText(/places this puzzle in Hard to Solve/)).not.toBeInTheDocument()
    expect(screen.getByText('19 of 20')).toBeInTheDocument()
    expect(screen.getByText('This set: 19 of 20 played, 13 solved without a mistake.')).toBeInTheDocument()
    await solution()
    expect(await screen.findByRole('link', { name: 'Open the source game on Lichess' })).toBeInTheDocument()
    expect(screen.queryByText(/is finished/)).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Next puzzle' }))
    expect(await screen.findByText('20 of 20')).toBeInTheDocument()
    await solution()
    expect(await screen.findByText('This set is finished:')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument()
    expect(screen.getByText(/13 of 20 solved without a mistake\.$/, { selector: '[role="status"]' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Start a new set' }))
    expect(await screen.findByText('1 of 20')).toBeInTheDocument()
    expect(screen.getByText('This set: 1 of 20 played, 0 solved without a mistake.')).toBeInTheDocument()
    const own = (action: string) => `POST ${BASE}/${choice}/${action}`
    expect(posts(requests).filter((request) => request.startsWith(`POST ${BASE}`)))
      .toEqual([own('attempts'), own('attempts'), own('sets'), own('attempts')])
  })

  it('gives a new hint after a move, and the solution only for a second press in the same position', async () => {
    const requests = serve({ answer: (request) => request.endsWith('/attempts/7/moves')
      ? response({ outcome: 'correct', opponentReply: 'g8f7', wrongMoves: 0, completion: null }) : undefined })
    show()
    fireEvent.click(await start())
    await screen.findByRole('heading', { name: 'White to move' })
    fireEvent.click(screen.getByRole('button', { name: 'Hint' }))
    expect(await screen.findByText(/Press Hint again for the solution/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^c8, white knight/ }))
    fireEvent.click(screen.getByRole('button', { name: 'e7, empty' }))
    await screen.findByText(/find the next move/)
    fireEvent.click(screen.getByRole('button', { name: 'Hint' }))
    expect(await screen.findByText(/Press Hint again for the solution/)).toBeInTheDocument()
    expect(requests.filter((request) => request.endsWith('/reveal'))).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Hint' }))
    expect(await screen.findByText('Solution shown.')).toBeInTheDocument()
  })

  it('cancels the set beside its place, after a question, and waits for Start with a new one', async () => {
    let refuse = true
    const requests = serve({ answer: (request) => {
      if (!request.endsWith('/sets') || !refuse) return undefined
      refuse = false
      return response({ error: 'training_unavailable' }, 503)
    } })
    show()
    fireEvent.click(await start())
    await screen.findByText('1 of 20')
    const question = () => screen.queryByRole('group', { name: 'Cancel the set' })
    const cancel = screen.getByRole('button', { name: 'Cancel' })
    fireEvent.click(cancel)
    expect(question()).toHaveTextContent('Cancel this set? The 19 puzzles you did not start can come again later.')
    expect(screen.getByRole('button', { name: 'Keep this set' })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'Keep this set' }))
    expect(question()).not.toBeInTheDocument()
    expect(cancel).toHaveFocus()
    expect(requests.filter((request) => request.endsWith('/sets'))).toEqual([])

    fireEvent.click(cancel)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel set' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('This one is unchanged; try again.')
    expect(screen.getByText('1 of 20')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel set' }))
    expect(await start()).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'The starting position' })).toBeInTheDocument()
    expect(screen.getByText('This set: 0 of 20 played, 0 solved without a mistake.')).toBeInTheDocument()
  })

  it('keeps a tactic chosen while the first puzzle of another is still loading', async () => {
    const requests = serve()
    const answered = vi.mocked(fetch).getMockImplementation()!
    let arrive = () => {}
    const arrived = new Promise<void>((resolve) => { arrive = resolve })
    vi.mocked(fetch).mockImplementation(async (...call) => {
      const answer = await answered(...call)
      if (requestUrl(call[0]).endsWith('/attempts')) await arrived
      return answer
    })
    show()
    fireEvent.click(await start())
    await waitFor(() => expect(posts(requests)).toHaveLength(1))
    await pick(/^Pin/)
    expect(await start()).toBeInTheDocument()
    await act(async () => {
      arrive()
      await arrived
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(screen.getByLabelText('Piece that pins')).toBeInTheDocument()
    expect(localStorage.getItem('chess-tweek.tactical-recognition.choice')).toContain('"pin"')
  })

  it('offers the next set after one that another window finished', async () => {
    const sets: Record<string, SetState | undefined> = {}
    let refuse = true
    serve({ sets, answer: (request) => {
      if (!request.endsWith('/attempts') || !refuse) return undefined
      refuse = false
      sets['fork/mixed/mixed/1500-1550/pieces'] = { number: 1, puzzles: 20, started: 20, clean: 9 }
      return response({ error: 'ladder_complete' }, 409)
    } })
    show()
    fireEvent.click(await start())
    expect(await screen.findByRole('alert')).toHaveTextContent('This set is finished.')
    fireEvent.click(await screen.findByRole('button', { name: 'Start a new set' }))
    expect(await screen.findByText('1 of 20')).toBeInTheDocument()
  })

  it('says when every puzzle of a choice is mastered', async () => {
    serve({ answer: (request) => request.endsWith('/attempts') ? response({ error: 'no_puzzle_available' }, 409) : undefined })
    show()
    fireEvent.click(await start())
    expect(await screen.findByRole('alert')).toHaveTextContent('You have mastered every puzzle here.')
  })

  it('leaves the puzzle on the board only while its choice stays', async () => {
    serve()
    show()
    fireEvent.click(await start())
    expect(await screen.findByRole('heading', { name: 'White to move' })).toBeInTheDocument()
    await pick(/^Fork/)
    expect(screen.getByRole('heading', { name: 'White to move' })).toBeInTheDocument()
    fireEvent.change(select('Piece that forks'), { target: { value: 'queen' } })
    expect(await start()).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'The starting position' })).toBeInTheDocument()
  })

  describe("the board's buttons", () => {
    it('are the same before and during a puzzle, without Draw arrow', async () => {
      serve()
      show()
      expect(await start()).toBeInTheDocument()
      const row = () => ['First position', 'Previous move', 'Next move', 'Last position', 'New set', 'Flip board', 'Settings']
        .map((name) => screen.getByRole<HTMLButtonElement>('button', { name }).disabled)
      expect(row()).toEqual([true, true, true, true, true, false, false])
      fireEvent.click(await start())
      await screen.findByRole('heading', { name: 'White to move' })
      expect(row()).toEqual([true, true, true, true, false, false, false])
      expect(screen.queryByRole('button', { name: 'Draw arrow' })).not.toBeInTheDocument()
    })

    it('turn the board until the next puzzle', async () => {
      serve()
      show()
      fireEvent.click(await start())
      await screen.findByRole('heading', { name: 'White to move' })
      const firstSquare = () => within(screen.getByRole('group', { name: 'Puzzle 4p7AO: White to move' }))
        .getAllByRole('button')[0].getAttribute('aria-label')
      expect(firstSquare()).toBe('a8, empty')
      fireEvent.click(screen.getByRole('button', { name: 'Flip board' }))
      expect(firstSquare()).toBe('h1, empty')
      await solution()
      fireEvent.click(await screen.findByRole('button', { name: 'Next puzzle' }))
      await screen.findByText('2 of 20')
      expect(firstSquare()).toBe('a8, empty')
    })

    it('keep the rating this page follows behind the gear', async () => {
      serve()
      show()
      expect(await start()).toBeInTheDocument()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
      const box = screen.getByRole('dialog', { name: 'Settings' })
      expect(within(box).getByText('Tactical recognition follows your rating, 1528: puzzles rated 1500–1899.')).toBeInTheDocument()
      expect(within(box).getByRole('button', { name: 'Change the rating here' })).toBeInTheDocument()
      fireEvent.keyDown(document, { key: 'Escape' })
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Settings' })).toHaveFocus()
    })

    it('make a new set after a question', async () => {
      let refuse = true
      const sets: Record<string, SetState | undefined> = { 'fork/mixed/mixed/1500-1550/pieces': { number: 1, puzzles: 20, started: 7, clean: 5 } }
      const requests = serve({ sets, answer: (request) => {
        if (!request.endsWith('/sets') || !refuse) return undefined
        refuse = false
        return response({ error: 'training_unavailable' }, 503)
      } })
      show()
      await screen.findByRole('button', { name: 'Go on with puzzle 8 of 20' })
      fireEvent.click(screen.getByRole('button', { name: 'New set' }))
      const box = () => screen.getByRole('dialog', { name: 'New set' })
      expect(box()).toHaveTextContent('The 13 puzzles you did not start can come again later.')
      fireEvent.click(within(box()).getByRole('button', { name: 'Keep this set' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(posts(requests)).toEqual([])

      fireEvent.click(screen.getByRole('button', { name: 'New set' }))
      fireEvent.click(within(box()).getByRole('button', { name: 'New set' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('A new set could not be made. This one is unchanged; try again.')
      fireEvent.click(within(box()).getByRole('button', { name: 'New set' }))
      expect(await screen.findByText('This set: 0 of 20 played, 0 solved without a mistake.')).toBeInTheDocument()
      expect(await start()).toBeInTheDocument()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  it('says how puzzles come when there are none yet, and keeps the settings', async () => {
    serve({ sizes: [] })
    show()
    expect(await screen.findByText(/^No puzzles at these ratings yet/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Start' })).not.toBeInTheDocument()
    expect(screen.queryByText('Loading the tactics…')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
    expect(screen.getByRole('region', { name: 'Rating for Tactical recognition' })).toBeInTheDocument()
  })

  it('shows a failed load with Try again, and the board stays', async () => {
    let refuse = true
    serve({ answer: (request) => {
      if (request !== `GET ${BASE}` || !refuse) return undefined
      refuse = false
      return response({ error: 'training_unavailable' }, 503)
    } })
    show()
    expect(await screen.findByRole('alert')).toHaveTextContent('The tactics could not be loaded.')
    expect(screen.getByRole('img', { name: 'The starting position' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await start()).toBeInTheDocument()
  })

  it('makes a remembered choice that no longer exists mixed', async () => {
    localStorage.setItem('chess-tweek.tactical-recognition.choice', '{"tactic":"pin","first":"dragon","second":7,"band":"x"}')
    serve()
    show()
    expect(await start()).toBeInTheDocument()
    expect(await tactic()).toHaveTextContent('Pin')
    expect(select('Piece that pins')).toHaveValue('')
    expect(select('Rating')).toHaveValue('1500-1550')
  })

  it('reads nothing while the account cannot be read, and reports a lost session', async () => {
    const requests = serve()
    const { unmount } = show('unavailable')
    expect(screen.getByRole('heading', { name: 'Your data could not be opened' })).toBeInTheDocument()
    expect(requests).toEqual([])
    unmount()

    serve({ answer: (request) => request === `GET ${BASE}` ? response({ error: 'not_connected' }, 401) : undefined })
    const { onSessionFailure } = show()
    await waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
  })
})
