import { fireEvent, screen, waitFor, within, renderWithRouter } from '../../test/render'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ThinkingPractice, type ThinkingRoute } from '../practice/ThinkingPractice'
import { requestUrl, settle } from '../../test/fetchStub'

const EVERY = '/api/training/puzzles/families'
const BASE = '/api/training/puzzles/families/fork'
const PINS = '/api/training/puzzles/families/pin'
const SKEWERS = '/api/training/puzzles/families/skewer'
const DISCOVERED = '/api/training/puzzles/families/discoveredAttack'
const SMOTHERED = '/api/training/puzzles/families/smotheredMate'
const PUZZLE_FEN = '2N3k1/p5pp/1p3p2/4pb2/8/8/PP4PP/6K1 w - - 0 30'

type Handler = (url: string, init?: RequestInit) => Response | undefined

function stub(handler: Handler) {
  const requests: string[] = []
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
    const url = requestUrl(input)
    requests.push(`${init?.method ?? 'GET'} ${url}`)
    const result = handler(url, init)
    if (result === undefined) throw new Error(`Unexpected request: ${url}`)
    return result
  })))
  return requests
}

function response(body: unknown, status = 200) {
  return status === 204
    ? new Response(null, { status })
    : new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const BANDS = {
  '1500-1700': [1500, 1700],
  '1700-1900': [1700, 1900],
  '1900-2100': [1900, 2100],
  '2100-2300': [2100, 2300],
} as const

function band(key: keyof typeof BANDS, puzzles: number, progress: { presented: number; lastRating: number } | null = null) {
  const [low, high] = BANDS[key]
  return { key, low, high, puzzles, progress }
}

const LIST = {
  motif: 'fork',
  families: [
    {
      key: 'knight', puzzles: 59_193, packages: [
        band('1500-1700', 25_659), band('1700-1900', 15_675), band('1900-2100', 12_363), band('2100-2300', 5_496),
      ],
    },
    { key: 'pawn', puzzles: 10_780, packages: [band('1500-1700', 4_448), band('1700-1900', 2_914), band('1900-2100', 2_358), band('2100-2300', 1_060)] },
    { key: 'king', puzzles: 140, packages: [band('1500-1700', 140)] },
  ],
}

const NO_PINS = { motif: 'pin', families: [] }
const SKEWER_LIST = {
  motif: 'skewer',
  families: [
    { key: 'rook-king', puzzles: 5_580, packages: [band('1500-1700', 5_580)] },
    { key: 'bishop-piece', puzzles: 1_374, packages: [band('1500-1700', 1_374)] },
  ],
}
const DISCOVERED_LIST = {
  motif: 'discoveredAttack',
  families: [
    { key: 'queen-attack', puzzles: 11_849, packages: [band('1500-1700', 11_849)] },
    { key: 'bishop-check', puzzles: 2_520, packages: [band('1500-1700', 2_520)] },
  ],
}
const PIN_LIST = {
  motif: 'pin',
  families: [
    { key: 'queen-holds', puzzles: 33_206, packages: [band('1500-1700', 10_656), band('1700-1900', 22_550)] },
    { key: 'rook-wins', puzzles: 22_547, packages: [band('1500-1700', 22_547)] },
  ],
}

const NO_MATES = { motif: 'arabianMate', families: [] }
const SMOTHERED_LIST = {
  motif: 'smotheredMate', families: [{ key: 'smothered-mate', puzzles: 640, packages: [band('1500-1700', 640)] }],
}
const BACK_RANK_LIST = {
  motif: 'backRankMate', families: [{ key: 'back-rank-mate', puzzles: 4_100, packages: [band('1500-1700', 4_100)] }],
}

const HANGING_LIST = {
  motif: 'hangingPiece', families: [{ key: 'hanging-piece', puzzles: 9_000, packages: [band('1500-1700', 9_000)] }],
}

const QUIET_LIST = {
  motif: 'quietMove', families: [{ key: 'quiet-move', puzzles: 8_000, packages: [band('1500-1700', 8_000)] }],
}

function knight(first: { presented: number; lastRating: number } | null) {
  return { motif: 'fork', key: 'knight', packages: [band('1500-1700', 25_659, first), band('1900-2100', 12_363)] }
}

const ATTEMPT = {
  attemptId: 7, puzzleId: 42, externalId: '4p7AO', positionFen: PUZZLE_FEN, setupMove: 'b1f5',
  rating: 1650, ownerMoves: 2, fastSolveLimitMillis: 30_000, currentList: null,
}

function show(route: ThinkingRoute, onSessionFailure = vi.fn(), connectionState: 'connected' | 'unavailable' = 'connected') {
  renderWithRouter(<ThinkingPractice connectionState={connectionState} route={route} onSessionFailure={onSessionFailure} />)
  return onSessionFailure
}

describe('Tactic patterns', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lists each motif apart, one card per family, largest first, with its packages', async () => {
    const requests = stub((url) => url === EVERY ? response({
      motifs: [LIST, PIN_LIST, SKEWER_LIST, DISCOVERED_LIST, HANGING_LIST, QUIET_LIST, NO_MATES, SMOTHERED_LIST, BACK_RANK_LIST],
    }) : undefined)
    show({ kind: 'families', family: null, band: null })

    const list = await screen.findByRole('list', { name: 'Forks' })
    const cards = within(list).getAllByRole('listitem')
    expect(cards.map((card) => within(card).getByRole('heading').textContent))
      .toEqual(['Knight forks', 'Pawn forks', 'King forks'])
    expect(within(cards[0]).getByText('1500–1699 25,659 · 1700–1899 15,675 · 1900–2099 12,363 · 2100–2299 5,496'))
      .toBeInTheDocument()
    expect(within(cards[0]).getByText('59,193 puzzles')).toBeInTheDocument()
    expect(within(cards[2]).getByText('1500–1699 140')).toBeInTheDocument()
    expect(within(cards[0]).getByRole('link', { name: 'Open Knight forks' }))
      .toHaveAttribute('href', '#/training/tactic-patterns/knight')
    expect(screen.getByRole('link', { name: '← Back to Practice dashboard' })).toHaveAttribute('href', '#/training/thinking')
    const pins = within(screen.getByRole('region', { name: 'Pins' })).getAllByRole('listitem')
    expect(pins.map((card) => within(card).getByRole('heading').textContent))
      .toEqual(['Queen pins that hold the piece', 'Rook pins that win the piece'])
    expect(within(pins[1]).getByRole('link', { name: 'Open Rook pins that win the piece' }))
      .toHaveAttribute('href', '#/training/tactic-patterns/rook-wins')
    const skewers = within(screen.getByRole('region', { name: 'Skewers' })).getAllByRole('listitem')
    expect(skewers.map((card) => within(card).getByRole('heading').textContent))
      .toEqual(['Rook skewers through the king', 'Bishop skewers through another piece'])
    expect(within(skewers[1]).getByRole('link', { name: 'Open Bishop skewers through another piece' }))
      .toHaveAttribute('href', '#/training/tactic-patterns/bishop-piece')
    const discovered = within(screen.getByRole('region', { name: 'Discovered attacks' })).getAllByRole('listitem')
    expect(discovered.map((card) => within(card).getByRole('heading').textContent))
      .toEqual(['Queen attacks opened by another piece', 'Bishop checks uncovered by another piece'])
    const others = within(screen.getByRole('region', { name: 'Other motifs' })).getAllByRole('listitem')
    expect(others.map((card) => within(card).getByRole('heading').textContent)).toEqual(['Hanging piece'])
    const advanced = within(screen.getByRole('region', { name: 'Advanced themes' })).getAllByRole('listitem')
    expect(advanced.map((card) => within(card).getByRole('heading').textContent)).toEqual(['Quiet move'])
    // The named mates share a section, largest first, though each is a motif of its own on the server.
    const mates = within(screen.getByRole('region', { name: 'Named mates' })).getAllByRole('listitem')
    expect(mates.map((card) => within(card).getByRole('heading').textContent)).toEqual(['Back rank mate', 'Smothered mate'])
    expect(within(mates[1]).getByRole('link', { name: 'Open Smothered mate' }))
      .toHaveAttribute('href', '#/training/tactic-patterns/smothered-mate')
    expect(requests).toEqual([`GET ${EVERY}`, 'GET /api/admin/puzzle-corpus'])
  })

  it('goes to a section of the long page and focuses its heading', async () => {
    const scrolled = vi.fn()
    Element.prototype.scrollIntoView = function scrollIntoView() { scrolled(this.textContent) }
    stub((url) => url === EVERY ? response({ motifs: [LIST, HANGING_LIST, SMOTHERED_LIST] }) : undefined)
    show({ kind: 'families', family: null, band: null })

    const sections = await screen.findByRole('navigation', { name: 'Sections' })
    expect(within(sections).getAllByRole('button').map((button) => button.textContent))
      .toEqual(['Forks', 'Other motifs', 'Named mates'])
    fireEvent.click(within(sections).getByRole('button', { name: 'Named mates' }))
    expect(scrolled).toHaveBeenCalledExactlyOnceWith('Named mates')
    expect(screen.getByRole('heading', { name: 'Named mates' })).toHaveFocus()
  })

  it('leaves out a motif that has no families yet', async () => {
    stub((url) => url === EVERY ? response({ motifs: [LIST, NO_PINS, NO_MATES] }) : undefined)
    show({ kind: 'families', family: null, band: null })

    expect(await screen.findByRole('heading', { name: 'Forks' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Pins' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Named mates' })).not.toBeInTheDocument()
  })

  it('says how tactic patterns appear when there are none yet', async () => {
    stub((url) => url === EVERY ? response({ motifs: [{ motif: 'fork', families: [] }, NO_PINS, NO_MATES] }) : undefined)
    show({ kind: 'families', family: null, band: null })

    expect(await screen.findByText(
      'No tactic patterns yet. They appear after the Lichess Puzzle database is imported in Settings.',
    )).toBeInTheDocument()
  })

  it('shows a failed load with Try again', async () => {
    let calls = 0
    stub((url) => {
      if (url !== EVERY) return undefined
      calls++
      return calls === 1 ? response({ error: 'training_unavailable' }, 503) : response({ motifs: [LIST, PIN_LIST] })
    })
    show({ kind: 'families', family: null, band: null })

    expect(await screen.findByRole('alert')).toHaveTextContent('Tactic patterns could not be loaded.')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('list', { name: 'Forks' })).toBeInTheDocument()
  })

  it('shows a named mate with its own words, and splits it by the pieces in it', async () => {
    const requests = stub((url) => {
      if (url === `${SMOTHERED}/smothered-mate`) {
        return response({
          motif: 'smotheredMate', key: 'smothered-mate', packages: [band('1500-1700', 640)], targetGroups: 1, exactGroups: 0,
        })
      }
      if (url !== `${SMOTHERED}/smothered-mate/groups`) return undefined
      return response({
        motif: 'smotheredMate', key: 'smothered-mate', exact: [],
        targets: [{ key: 'n-alone', puzzles: 520, packages: [band('1500-1700', 520)] }],
      })
    })
    show({ kind: 'families', family: 'smothered-mate', band: null })

    expect(await screen.findByRole('heading', { name: 'Smothered mate' })).toBeInTheDocument()
    expect(screen.getByText(
      'A knight mates a king surrounded by its own pieces. Each package starts with the fewest pieces on the board.',
    )).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Start the 1500–1699 puzzles of “Smothered mate”' }))
      .toHaveAttribute('href', '#/training/tactic-patterns/smothered-mate/1500-1700')
    fireEvent.click(screen.getByRole('button', { name: 'By pieces 1 group' }))
    const groups = await screen.findByRole('list', { name: 'Groups by pieces' })
    expect(within(groups).getByRole('link', { name: 'Knight mates alone' }))
      .toHaveAttribute('href', '#/training/tactic-patterns/smothered-mate/n-alone')
    expect(requests).toEqual([`GET ${SMOTHERED}/smothered-mate`, `GET ${SMOTHERED}/smothered-mate/groups`])
    localStorage.clear()
  })

  it("shows a family's packages with the place in words, and restarts one after confirming", async () => {
    let first: { presented: number; lastRating: number } | null = { presented: 34, lastRating: 1612 }
    const requests = stub((url) => {
      if (url === `${BASE}/knight`) return response(knight(first))
      if (url === `${BASE}/knight/1500-1700/restart`) {
        first = null
        return response(null, 204)
      }
      return undefined
    })
    show({ kind: 'families', family: 'knight', band: null })

    expect(await screen.findByRole('heading', { name: 'Knight forks' })).toBeInTheDocument()
    expect(screen.getByText(
      'Every fork by a knight, whatever it hits and whatever comes before it. Each package starts with the fewest pieces on the board.',
    )).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '← Back to Tactic patterns' })).toHaveAttribute('href', '#/training/tactic-patterns')

    const started = screen.getByRole('region', { name: '1500–1699 25,659' })
    expect(within(started).getByText('Fewest pieces first')).toBeInTheDocument()
    expect(within(started).getByText('At puzzle 34 of 25,659. Last rating 1612.')).toBeInTheDocument()
    expect(within(started).getByRole('link', { name: 'Continue the 1500–1699 knight forks' }))
      .toHaveAttribute('href', '#/training/tactic-patterns/knight/1500-1700')

    // A hidden band has no card; a new package offers Start and no Restart.
    expect(screen.queryByRole('region', { name: /1700–1899/ })).not.toBeInTheDocument()
    const fresh = screen.getByRole('region', { name: '1900–2099 12,363' })
    expect(within(fresh).getByText('Not started.')).toBeInTheDocument()
    expect(within(fresh).getByRole('link', { name: 'Start the 1900–2099 knight forks' })).toBeInTheDocument()
    expect(within(fresh).queryByRole('button', { name: /Restart/ })).not.toBeInTheDocument()

    fireEvent.click(within(started).getByRole('button', { name: 'Restart the 1500–1699 knight forks' }))
    expect(screen.getByText(/Only your place is forgotten; your Training Lists are unchanged\./)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Keep my place' })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'Restart package' }))
    expect(await screen.findByRole('link', { name: 'Start the 1500–1699 knight forks' })).toHaveFocus()
    expect(requests).toContain(`POST ${BASE}/knight/1500-1700/restart`)
  })

  it('explains a pin family, and plays it from the pin addresses', async () => {
    const requests = stub((url) => {
      if (url === `${PINS}/rook-holds`) {
        return response({ motif: 'pin', key: 'rook-holds', packages: [band('1500-1700', 11_000)] })
      }
      if (url === `${PINS}/rook-holds/1500-1700/attempts`) {
        return response({ attempt: ATTEMPT, progress: { presented: 1, lastRating: 1650 } }, 201)
      }
      if (url === '/api/training/puzzles/attempts/7/reveal') {
        return response({ remainingMoves: ['c8e7', 'g8f7', 'e7f5'], completion: { previousList: null, list: 'hard_to_solve',
          successes: 0, strikes: 0, wrongMoves: 0, hintUsed: false, elapsedMillis: 4_200, fastSolveLimitMillis: 30_000,
          gameUrl: 'https://lichess.org/game/OHeXKNku/black#52', themes: ['pin'] } })
      }
      return undefined
    })
    const { unmount } = renderWithRouter(<ThinkingPractice connectionState="connected"
      route={{ kind: 'families', family: 'rook-holds', band: null }} onSessionFailure={vi.fn()} />)
    expect(await screen.findByRole('heading', { name: 'Rook pins that hold the piece' })).toBeInTheDocument()
    expect(screen.getByText('Every pin by a rook that holds the pinned piece, so it cannot take. '
      + 'Each package starts with the fewest pieces on the board.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Start the 1500–1699 rook pins that hold the piece' }))
      .toHaveAttribute('href', '#/training/tactic-patterns/rook-holds/1500-1700')
    unmount()

    show({ kind: 'families', family: 'rook-holds', band: '1500-1700' })
    expect(await screen.findByText('Puzzle 1 of 11,000')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show solution' }))
    expect(await screen.findByRole('button', { name: 'Next pin' })).toBeInTheDocument()
    expect(requests).toContain(`POST ${PINS}/rook-holds/1500-1700/attempts`)
  })

  it('explains a skewer family from the skewer addresses', async () => {
    const requests = stub((url) => url === `${SKEWERS}/rook-piece`
      ? response({ motif: 'skewer', key: 'rook-piece', packages: [band('1500-1700', 867)] }) : undefined)
    show({ kind: 'families', family: 'rook-piece', band: null })

    expect(await screen.findByRole('heading', { name: 'Rook skewers through another piece' })).toBeInTheDocument()
    expect(screen.getByText('Every skewer by a rook that attacks a valuable piece and wins the one behind it. '
      + 'Each package starts with the fewest pieces on the board.')).toBeInTheDocument()
    expect(requests).toEqual([`GET ${SKEWERS}/rook-piece`])
  })

  it('explains a discovered attack family from its own addresses', async () => {
    const requests = stub((url) => url === `${DISCOVERED}/rook-check`
      ? response({ motif: 'discoveredAttack', key: 'rook-check', packages: [band('1500-1700', 3_002)] }) : undefined)
    show({ kind: 'families', family: 'rook-check', band: null })

    expect(await screen.findByRole('heading', { name: 'Rook checks uncovered by another piece' })).toBeInTheDocument()
    expect(screen.getByText('Every move that uncovers a check from the rook behind it. '
      + 'Each package starts with the fewest pieces on the board.')).toBeInTheDocument()
    expect(requests).toEqual([`GET ${DISCOVERED}/rook-check`])
  })

  it('plays a package with its place beside the board until nothing is left', async () => {
    let served = 0
    const requests = stub((url) => {
      if (url === `${BASE}/knight`) return response(knight({ presented: 34, lastRating: 1612 }))
      if (url === `${BASE}/knight/1500-1700/attempts`) {
        served++
        return served === 1
          ? response({ attempt: ATTEMPT, progress: { presented: 35, lastRating: 1650 } }, 201)
          : response({ error: 'ladder_complete' }, 409)
      }
      if (url === '/api/training/puzzles/attempts/7/reveal') {
        return response({ remainingMoves: ['c8e7', 'g8f7', 'e7f5'], completion: { previousList: null, list: 'hard_to_solve',
          successes: 0, strikes: 0, wrongMoves: 0, hintUsed: false, elapsedMillis: 4_200, fastSolveLimitMillis: 30_000,
          gameUrl: 'https://lichess.org/game/OHeXKNku/black#52', themes: ['fork'] } })
      }
      return undefined
    })
    show({ kind: 'families', family: 'knight', band: '1500-1700' })

    expect(await screen.findByRole('heading', { name: 'White to move' })).toBeInTheDocument()
    expect(screen.getByText('Tactic patterns · 1500–1699')).toBeInTheDocument()
    expect(screen.getByText('Puzzle 35 of 25,659')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '← Back to Knight forks' }))
      .toHaveAttribute('href', '#/training/tactic-patterns/knight')

    fireEvent.click(screen.getByRole('button', { name: 'Show solution' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Next fork' }))
    await waitFor(() => expect(screen.getByText(/No puzzle is left after your place in this package/)).toBeInTheDocument())
    expect(screen.getAllByRole('link', { name: /Back to Knight forks/ }).length).toBeGreaterThan(1)
    expect(requests.filter((request) => request.endsWith('/1500-1700/attempts'))).toHaveLength(2)
  })

  describe('How alike', () => {
    const group = (key: string, puzzles: number) => ({ key, puzzles, packages: [band('1500-1700', puzzles)] })
    const GROUPS = {
      motif: 'fork', key: 'knight',
      targets: [group('n-kq', 2_109), group('n-kr', 1_200)],
      exact: [
        group('_n-kq', 900), group('qx.qx_n-kq', 600),
        ...Array.from({ length: 30 }, (_, index) => group(`${'n.'.repeat(index + 1)}k_n-kr`, 100 - index)),
      ],
    }
    const splitKnight = { ...knight(null), targetGroups: 2, exactGroups: 32 }

    afterEach(() => localStorage.clear())

    it('splits a family by target or by exact moves, and remembers the choice', async () => {
      const requests = stub((url) => url === `${BASE}/knight` ? response(splitKnight)
        : url === `${BASE}/knight/groups` ? response(GROUPS) : undefined)
      const { unmount } = renderWithRouter(<ThinkingPractice connectionState="connected"
        route={{ kind: 'families', family: 'knight', band: null }} onSessionFailure={vi.fn()} />)

      const choice = await screen.findByRole('group', { name: 'How alike' })
      expect(within(choice).getByRole('button', { name: 'All together' })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByRole('region', { name: '1500–1699 25,659' })).toBeInTheDocument()
      // The groups are only read once they are asked for.
      expect(requests).toEqual([`GET ${BASE}/knight`])

      fireEvent.click(within(choice).getByRole('button', { name: 'By target 2 groups' }))
      const targets = within(await screen.findByRole('list', { name: 'Groups by target' })).getAllByRole('listitem')
      expect(targets.map((row) => within(row).getByRole('link').textContent))
        .toEqual(['Knight forks king and queen', 'Knight forks king and rook'])
      expect(within(targets[0]).getByRole('link')).toHaveAttribute('href', '#/training/tactic-patterns/knight/n-kq')
      expect(within(targets[0]).getByText('2,109 puzzles: 1500–1699 2,109')).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: '1500–1699 25,659' })).not.toBeInTheDocument()

      fireEvent.click(within(choice).getByRole('button', { name: 'By exact moves 32 groups' }))
      const exact = screen.getByRole('list', { name: 'Groups by exact moves' })
      expect(within(exact).getAllByRole('listitem')).toHaveLength(30)
      expect(within(exact).getAllByRole('link')[1])
        .toHaveAccessibleName('Knight forks king and queen Before the fork: queen takes, queen takes.')
      fireEvent.click(screen.getByRole('button', { name: 'Show more (2 left)' }))
      expect(within(exact).getAllByRole('listitem')).toHaveLength(32)
      expect(within(exact).getAllByRole('link')[30]).toHaveFocus()
      expect(screen.queryByRole('button', { name: /Show more/ })).not.toBeInTheDocument()
      unmount()

      show({ kind: 'families', family: 'knight', band: null })
      expect(await screen.findByRole('list', { name: 'Groups by exact moves' })).toBeInTheDocument()
    })

    it('shows the whole family where the remembered level has no group', async () => {
      localStorage.setItem('chess-tweek.tactic-patterns.alike', 'exact')
      stub((url) => url === `${BASE}/knight`
        ? response({ ...knight(null), targetGroups: 1, exactGroups: 0 }) : undefined)
      show({ kind: 'families', family: 'knight', band: null })

      expect(await screen.findByRole('region', { name: '1500–1699 25,659' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'By target 1 group' })).toBeEnabled()
      expect(screen.getByRole('button', { name: 'By exact moves 0 groups' })).toBeDisabled()
    })

    it('shows groups that could not be loaded with Try again', async () => {
      localStorage.setItem('chess-tweek.tactic-patterns.alike', 'target')
      let calls = 0
      stub((url) => {
        if (url === `${BASE}/knight`) return response(splitKnight)
        if (url !== `${BASE}/knight/groups`) return undefined
        calls++
        return calls === 1 ? response({ error: 'training_unavailable' }, 503) : response(GROUPS)
      })
      show({ kind: 'families', family: 'knight', band: null })

      expect(await screen.findByRole('alert')).toHaveTextContent('The groups could not be loaded.')
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
      expect(await screen.findByRole('list', { name: 'Groups by target' })).toBeInTheDocument()
    })

    it("opens a group's packages, restarts one, and plays it under the group's name", async () => {
      localStorage.setItem('chess-tweek.tactic-patterns.alike', 'exact')
      const key = 'p=qc.kx_n-kq'
      const path = `${BASE}/p%3Dqc.kx_n-kq`
      const requests = stub((url) => {
        if (url === path) {
          return response({ motif: 'fork', key, targetGroups: 0, exactGroups: 0,
            packages: [band('1500-1700', 892, { presented: 3, lastRating: 1612 })] })
        }
        if (url === `${path}/1500-1700/restart`) return response(null, 204)
        if (url === `${path}/1500-1700/attempts`) {
          return response({ attempt: ATTEMPT, progress: { presented: 4, lastRating: 1650 } }, 201)
        }
        return undefined
      })
      const { unmount } = renderWithRouter(<ThinkingPractice connectionState="connected"
        route={{ kind: 'families', family: 'knight', group: key, band: null }} onSessionFailure={vi.fn()} />)

      expect(await screen.findByRole('heading', { name: 'Knight forks king and queen' })).toBeInTheDocument()
      expect(screen.getByText('Before the fork: pawn promotes to a queen with check, king takes. '
        + 'Each package starts with the fewest pieces on the board.')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: '← Back to Knight forks' }))
        .toHaveAttribute('href', '#/training/tactic-patterns/knight')
      expect(screen.queryByRole('group', { name: 'How alike' })).not.toBeInTheDocument()
      const puzzles = '1500–1699 puzzles of “Knight forks king and queen”'
      expect(screen.getByRole('link', { name: `Continue the ${puzzles}` }))
        .toHaveAttribute('href', `#/training/tactic-patterns/knight/${key}/1500-1700`)
      fireEvent.click(screen.getByRole('button', { name: `Restart the ${puzzles}` }))
      fireEvent.click(screen.getByRole('button', { name: 'Restart package' }))
      await waitFor(() => expect(requests).toContain(`POST ${path}/1500-1700/restart`))
      unmount()

      show({ kind: 'families', family: 'knight', group: key, band: '1500-1700' })
      expect(await screen.findByText('Puzzle 4 of 892')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: '← Back to Knight forks king and queen' }))
        .toHaveAttribute('href', `#/training/tactic-patterns/knight/${key}`)
      expect(requests).toContain(`POST ${path}/1500-1700/attempts`)
    })
  })

  it('reads nothing while the account cannot be read, and reports a lost session', async () => {
    const requests = stub(() => undefined)
    show({ kind: 'families', family: null, band: null }, vi.fn(), 'unavailable')
    expect(screen.getByRole('heading', { name: 'Your data could not be opened' })).toBeInTheDocument()
    expect(requests).toEqual([])
    vi.unstubAllGlobals()

    stub((url) => url === EVERY ? response({ error: 'not_connected' }, 401) : undefined)
    const onSessionFailure = show({ kind: 'families', family: null, band: null })
    await waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
  })
})
