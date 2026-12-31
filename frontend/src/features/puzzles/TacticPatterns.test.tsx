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

const REVEALED = {
  remainingMoves: ['c8e7', 'g8f7', 'e7f5'],
  completion: {
    previousList: null, list: 'hard_to_solve', successes: 0, strikes: 0, wrongMoves: 0, hintUsed: false, elapsedMillis: 4_200,
    fastSolveLimitMillis: 30_000, gameUrl: 'https://lichess.org/game/OHeXKNku/black#52', themes: ['fork'],
  },
}

/** What the page reads of the library: the owner's rating is 1950. */
const CORPUS = {
  level: {
    automatic: true, rating: 1950,
    features: [{ feature: 'tactic_patterns', rating: null, low: 1500, high: 2300, waiting: false }],
  },
}

function show(route: ThinkingRoute, onSessionFailure = vi.fn(), connectionState: 'connected' | 'unavailable' = 'connected') {
  renderWithRouter(<ThinkingPractice connectionState={connectionState} route={route} onSessionFailure={onSessionFailure} />)
  return onSessionFailure
}

const PAGE: ThinkingRoute = { kind: 'families', family: null, band: null }
const EVERY_LIST = {
  motifs: [LIST, PIN_LIST, SKEWER_LIST, DISCOVERED_LIST, HANGING_LIST, QUIET_LIST, NO_MATES, SMOTHERED_LIST, BACK_RANK_LIST],
}
const picker = (label: string) => screen.findByRole('button', { name: new RegExp(`^${label} `) })
const rating = () => screen.getByRole<HTMLSelectElement>('combobox', { name: 'Rating' })
const start = () => screen.findByRole('button', { name: 'Start' })
const shownRating = () => rating().selectedOptions[0].textContent

describe('Tactic patterns', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('shows the board at once with Knight forks, and starts no puzzle before Start', async () => {
    const requests = stub((url) => url === EVERY ? response(EVERY_LIST)
      : url === `${BASE}/knight` ? response(knight({ presented: 34, lastRating: 1612 })) : undefined)
    show(PAGE)

    expect(screen.getByRole('img', { name: 'The starting position' })).toBeInTheDocument()
    expect(await start()).toBeEnabled()
    expect(await picker('Tactic')).toHaveTextContent('Knight forks')
    expect(shownRating()).toBe('1500–1699, 25,659 puzzles')
    expect(screen.getByText(
      'Every fork by a knight, whatever it hits and whatever comes before it. The fewest pieces on the board come first.',
    )).toBeInTheDocument()
    expect(screen.getByText('At puzzle 34 of 25,659.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Questions before you move' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to Practice dashboard' })).toHaveAttribute('href', '#/training/thinking')
    expect(requests.filter((request) => request.startsWith('POST'))).toEqual([])
  })

  it('lists the tactics in sections, largest first, folded except where the choice is', async () => {
    stub((url) => url === EVERY ? response(EVERY_LIST) : url === `${BASE}/knight` ? response(knight(null)) : undefined)
    show(PAGE)
    fireEvent.click(await picker('Tactic'))

    expect(screen.getByRole('searchbox', { name: 'Search tactics' })).toHaveFocus()
    const names = (list: HTMLElement) => within(list).getAllByRole('button').map((button) => button.textContent)
    expect(names(screen.getByRole('list', { name: 'Forks' }))).toEqual(['Knight forks59,193', 'Pawn forks10,780', 'King forks140'])
    expect(screen.queryByRole('list', { name: 'Pins' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { expanded: false }).map((button) => button.textContent)).toEqual([
      'Pins', 'Skewers', 'Discovered attacks', 'Other motifs', 'Advanced themes', 'Named mates', 'Settings',
    ])
    fireEvent.click(screen.getByRole('button', { name: 'Named mates' }))
    expect(names(screen.getByRole('list', { name: 'Named mates' }))).toEqual(['Back rank mate4,100', 'Smothered mate640'])

    // A search opens every section with a match; Escape goes back to the button.
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search tactics' }), { target: { value: 'rook pin' } })
    expect(names(screen.getByRole('list', { name: 'Pins' }))).toEqual(['Rook pins that win the piece22,547'])
    expect(screen.queryByRole('list', { name: 'Forks' })).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search tactics' }), { target: { value: 'dragon' } })
    expect(screen.getByText('Nothing has that name.')).toBeInTheDocument()
    fireEvent.keyDown(screen.getByRole('searchbox', { name: 'Search tactics' }), { key: 'Escape' })
    expect(await picker('Tactic')).toHaveFocus()
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
  })

  it('goes to another tactic and rating, and opens with them the next time', async () => {
    const pin = { motif: 'pin', key: 'queen-holds', packages: [band('1500-1700', 10_656), band('1700-1900', 22_550)] }
    stub((url) => url === EVERY ? response(EVERY_LIST) : url === `${BASE}/knight` ? response(knight(null))
      : url === `${PINS}/queen-holds` ? response(pin) : undefined)
    const { unmount } = renderWithRouter(<ThinkingPractice connectionState="connected" route={PAGE} onSessionFailure={vi.fn()} />)
    fireEvent.click(await picker('Tactic'))
    fireEvent.click(screen.getByRole('button', { name: 'Pins' }))
    fireEvent.click(screen.getByRole('button', { name: /^Queen pins that hold/ }))

    expect(await screen.findByText(/^Every pin by a queen that holds the pinned piece/)).toBeInTheDocument()
    expect(await picker('Tactic')).toHaveFocus()
    fireEvent.change(rating(), { target: { value: '1700-1900' } })
    expect(shownRating()).toBe('1700–1899, 22,550 puzzles')
    unmount()

    show(PAGE)
    expect(await start()).toBeInTheDocument()
    expect(await picker('Tactic')).toHaveTextContent('Queen pins that hold the piece')
    expect(shownRating()).toBe('1700–1899, 22,550 puzzles')
  })

  it("starts at the owner's rating, and keeps the rating setting folded away", async () => {
    stub((url) => url === EVERY ? response(EVERY_LIST) : url === `${BASE}/knight` ? response(knight(null))
      : url === '/api/admin/puzzle-corpus' ? response(CORPUS) : undefined)
    show(PAGE)
    expect(await start()).toBeInTheDocument()
    expect(shownRating()).toBe('1900–2099, 12,363 puzzles')
    expect(screen.queryByRole('region', { name: 'Rating for Tactic patterns' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
    expect(screen.getByRole('region', { name: 'Rating for Tactic patterns' })).toBeInTheDocument()
  })

  it('plays a package from Start until nothing is left', async () => {
    let served = 0
    const requests = stub((url) => {
      if (url === EVERY) return response(EVERY_LIST)
      if (url === `${BASE}/knight`) return response(knight({ presented: 34, lastRating: 1612 }))
      if (url === `${BASE}/knight/1500-1700/attempts`) {
        served++
        return served === 1
          ? response({ attempt: ATTEMPT, progress: { presented: 35, lastRating: 1650 } }, 201)
          : response({ error: 'ladder_complete' }, 409)
      }
      return url === '/api/training/puzzles/attempts/7/reveal' ? response(REVEALED) : undefined
    })
    show(PAGE)
    fireEvent.click(await start())

    // Focus moves in an effect, just after the page has drawn.
    await waitFor(() => expect(screen.getByRole('heading', { name: 'White to move' })).toHaveFocus())
    expect(screen.getByText('35 of 25,659')).toBeInTheDocument()
    expect(screen.getByText('At puzzle 35 of 25,659.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show solution' }))
    expect(await screen.findByRole('link', { name: 'Open the source game on Lichess' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Next fork' }))

    // Trying again cannot help, so nothing offers it.
    expect(await screen.findByRole('alert')).toHaveTextContent('No puzzle is left after your place in this package.')
    await waitFor(() => expect(screen.getByRole('heading', { name: 'No puzzle is open' })).toHaveFocus())
    expect(screen.queryByRole('button', { name: 'Try another puzzle' })).not.toBeInTheDocument()
    expect(requests.filter((request) => request.endsWith('/1500-1700/attempts'))).toHaveLength(2)
  })

  it('leaves the puzzle on the board only while its package is chosen', async () => {
    stub((url) => url === EVERY ? response(EVERY_LIST) : url === `${BASE}/knight` ? response(knight(null))
      : url.endsWith('/attempts') ? response({ attempt: ATTEMPT, progress: { presented: 1, lastRating: 1650 } }, 201) : undefined)
    show(PAGE)
    fireEvent.click(await start())
    expect(await screen.findByRole('heading', { name: 'White to move' })).toBeInTheDocument()

    // Looking through the list, and choosing the same tactic, changes nothing.
    fireEvent.click(await picker('Tactic'))
    fireEvent.click(screen.getByRole('button', { name: /^Knight forks 59,193|^Knight forks59,193/ }))
    expect(screen.getByRole('heading', { name: 'White to move' })).toBeInTheDocument()
    fireEvent.change(rating(), { target: { value: '1900-2100' } })
    expect(await start()).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'The starting position' })).toBeInTheDocument()
  })

  it('starts a package again after confirming', async () => {
    let place: { presented: number; lastRating: number } | null = { presented: 34, lastRating: 1612 }
    let refuse = true
    const requests = stub((url) => {
      if (url === EVERY) return response(EVERY_LIST)
      if (url === `${BASE}/knight`) return response(knight(place))
      if (url !== `${BASE}/knight/1500-1700/restart`) return undefined
      if (refuse) {
        refuse = false
        return response({ error: 'training_unavailable' }, 503)
      }
      place = null
      return response(null, 204)
    })
    show(PAGE)
    const again = () => screen.findByRole('button', { name: 'Start again from the first puzzle' })
    fireEvent.click(await again())
    expect(screen.getByRole('button', { name: 'Keep my place' })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'Keep my place' }))
    expect(screen.getByText('At puzzle 34 of 25,659.')).toHaveFocus()
    expect(requests.filter((request) => request.startsWith('POST'))).toEqual([])

    fireEvent.click(await again())
    fireEvent.click(screen.getByRole('button', { name: 'Start again' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Your place could not be reset.')
    fireEvent.click(await again())
    fireEvent.click(screen.getByRole('button', { name: 'Start again' }))
    expect(await screen.findByText('Not started.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Start again from the first puzzle' })).not.toBeInTheDocument()
  })

  it('says how tactic patterns appear when there are none yet', async () => {
    stub((url) => url === EVERY ? response({ motifs: [{ motif: 'fork', families: [] }, NO_PINS, NO_MATES] }) : undefined)
    show(PAGE)

    expect(await screen.findByText(
      'No tactic patterns yet. They appear after the Lichess Puzzle database is imported in Settings.',
    )).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Start' })).not.toBeInTheDocument()
    expect(screen.queryByText('Loading the tactic patterns…')).not.toBeInTheDocument()
  })

  it('shows a failed load with Try again, and the board stays', async () => {
    let calls = 0
    stub((url) => {
      if (url === `${BASE}/knight`) return response(knight(null))
      if (url !== EVERY) return undefined
      calls++
      return calls === 1 ? response({ error: 'training_unavailable' }, 503) : response({ motifs: [LIST, PIN_LIST] })
    })
    show(PAGE)

    expect(await screen.findByRole('alert')).toHaveTextContent('The tactic patterns could not be loaded.')
    expect(screen.getByRole('img', { name: 'The starting position' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await start()).toBeInTheDocument()
  })

  it('opens the older address of a package with that choice', async () => {
    const requests = stub((url) => url === EVERY ? response(EVERY_LIST)
      : url === `${PINS}/rook-wins` ? response({ motif: 'pin', key: 'rook-wins', packages: [band('1500-1700', 900), band('1700-1900', 800)] })
        : url === `${PINS}/rook-wins/1700-1900/attempts` ? response({ attempt: ATTEMPT, progress: { presented: 1, lastRating: 1750 } }, 201)
          : url === '/api/training/puzzles/attempts/7/reveal' ? response(REVEALED) : undefined)
    show({ kind: 'families', family: 'rook-wins', band: '1700-1900' })
    fireEvent.click(await start())
    expect(await screen.findByText('1 of 800')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show solution' }))
    expect(await screen.findByRole('button', { name: 'Next pin' })).toBeInTheDocument()
    expect(requests).toContain(`POST ${PINS}/rook-wins/1700-1900/attempts`)
  })

  it.each([
    ['rook-piece', SKEWERS, 'Rook skewers through another piece', 'Every skewer by a rook that attacks a valuable piece and wins the one behind it.'],
    ['rook-check', DISCOVERED, 'Rook checks uncovered by another piece', 'Every move that uncovers a check from the rook behind it.'],
  ] as const)('explains %s and reads it from the addresses of its motif', async (family, base, name, about) => {
    const lists = { motifs: [{ motif: base.split('/').at(-1), families: [{ key: family, puzzles: 867, packages: [band('1500-1700', 867)] }] }] }
    const requests = stub((url) => url === EVERY ? response(lists)
      : url === `${base}/${family}` ? response({ motif: '', key: family, packages: [band('1500-1700', 867)] }) : undefined)
    show(PAGE)
    expect(await start()).toBeInTheDocument()
    // Without Knight forks the page opens with what there is.
    expect(await picker('Tactic')).toHaveTextContent(name)
    expect(screen.getByText(`${about} The fewest pieces on the board come first.`)).toBeInTheDocument()
    expect(requests).toContain(`GET ${base}/${family}`)
  })

  describe('How alike', () => {
    const group = (key: string, puzzles: number) => ({ key, puzzles, packages: [band('1500-1700', puzzles)] })
    const GROUPS = {
      motif: 'fork', key: 'knight',
      targets: [group('n-kq', 2_109), group('n-kr', 1_200)],
      exact: [group('_n-kq', 900), group('p=qc.kx_n-kq', 600)],
    }
    const splitKnight = { ...knight(null), targetGroups: 2, exactGroups: 2 }
    const set = (key: string, puzzles: number) => response({
      motif: 'fork', key, targetGroups: 0, exactGroups: 0, packages: [band('1500-1700', puzzles)],
    })
    const alike = () => screen.getByRole<HTMLSelectElement>('combobox', { name: 'How alike' })

    it('splits a tactic, chooses the largest group first, and plays the one that is chosen', async () => {
      const requests = stub((url) => url === EVERY ? response(EVERY_LIST) : url === `${BASE}/knight` ? response(splitKnight)
        : url === `${BASE}/knight/groups` ? response(GROUPS)
          : url === `${BASE}/n-kq` ? set('n-kq', 2_109) : url === `${BASE}/_n-kq` ? set('_n-kq', 900)
            : url === `${BASE}/p%3Dqc.kx_n-kq` ? set('p=qc.kx_n-kq', 600)
              : url.endsWith('/attempts') ? response({ attempt: ATTEMPT, progress: { presented: 1, lastRating: 1650 } }, 201) : undefined)
      const { unmount } = renderWithRouter(<ThinkingPractice connectionState="connected" route={PAGE} onSessionFailure={vi.fn()} />)
      expect(await start()).toBeInTheDocument()
      expect([...alike().options].map((option) => option.textContent))
        .toEqual(['All together', 'By target, 2 groups', 'By exact moves, 2 groups'])
      // The groups are only read once they are asked for.
      expect(requests).not.toContain(`GET ${BASE}/knight/groups`)

      fireEvent.change(alike(), { target: { value: 'target' } })
      expect(await picker('Group')).toHaveTextContent('Knight forks king and queen')
      await waitFor(() => expect(shownRating()).toBe('1500–1699, 2,109 puzzles'))
      fireEvent.change(alike(), { target: { value: 'exact' } })
      fireEvent.click(await picker('Group'))
      fireEvent.change(screen.getByRole('searchbox', { name: 'Search groups' }), { target: { value: 'promotes' } })
      fireEvent.click(screen.getByRole('button', { name: /pawn promotes to a queen with check, king takes/ }))
      fireEvent.click(await start())
      expect(await screen.findByText('1 of 600')).toBeInTheDocument()
      expect(requests).toContain(`POST ${BASE}/p%3Dqc.kx_n-kq/1500-1700/attempts`)
      unmount()

      show(PAGE)
      expect(await start()).toBeInTheDocument()
      expect(alike()).toHaveValue('exact')
      expect(shownRating()).toBe('1500–1699, 600 puzzles')
    })

    it('shows a whole tactic that has no group at the chosen level, and splits the next one again', async () => {
      const mate = { motif: 'smotheredMate', key: 'smothered-mate', packages: [band('1500-1700', 640)], targetGroups: 1, exactGroups: 0 }
      stub((url) => url === EVERY ? response(EVERY_LIST) : url === `${BASE}/knight` ? response(splitKnight)
        : url === `${BASE}/knight/groups` ? response(GROUPS) : url === `${BASE}/_n-kq` ? set('_n-kq', 900)
          : url === `${SMOTHERED}/smothered-mate` ? response(mate) : undefined)
      show(PAGE)
      expect(await start()).toBeInTheDocument()
      fireEvent.change(alike(), { target: { value: 'exact' } })
      await picker('Group')
      const choose = async (search: string, name: RegExp) => {
        fireEvent.click(await picker('Tactic'))
        fireEvent.change(screen.getByRole('searchbox', { name: 'Search tactics' }), { target: { value: search } })
        fireEvent.click(screen.getByRole('button', { name }))
      }
      await choose('smothered', /^Smothered mate/)
      expect(await screen.findByText(/^A knight mates a king surrounded by its own pieces/)).toBeInTheDocument()
      expect(alike()).toHaveValue('family')
      expect([...alike().options].map((option) => [option.textContent, option.disabled]))
        .toEqual([['All together', false], ['By pieces, 1 group', false], ['By exact moves, 0 groups', true]])
      expect(screen.queryByRole('button', { name: /^Group / })).not.toBeInTheDocument()

      await choose('knight', /^Knight forks/)
      expect(await picker('Group')).toHaveTextContent('Knight forks king and queen')
      expect(alike()).toHaveValue('exact')
    })

    it('shows groups that could not be loaded with Try again', async () => {
      let calls = 0
      stub((url) => {
        if (url === EVERY) return response(EVERY_LIST)
        if (url === `${BASE}/knight`) return response(splitKnight)
        if (url === `${BASE}/n-kq`) return set('n-kq', 2_109)
        if (url !== `${BASE}/knight/groups`) return undefined
        calls++
        return calls === 1 ? response({ error: 'training_unavailable' }, 503) : response(GROUPS)
      })
      show(PAGE)
      expect(await start()).toBeInTheDocument()
      fireEvent.change(alike(), { target: { value: 'target' } })
      expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded.')
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
      expect(await picker('Group')).toBeInTheDocument()
    })
  })

  it('forgets a remembered choice it cannot read', async () => {
    localStorage.setItem('chess-tweek.tactic-patterns.choice', '{"family":"dragon","alike":7,"group":5,"band":"x"}')
    stub((url) => url === EVERY ? response(EVERY_LIST) : url === `${BASE}/knight` ? response(knight(null)) : undefined)
    show(PAGE)
    expect(await start()).toBeInTheDocument()
    expect(await picker('Tactic')).toHaveTextContent('Knight forks')
  })

  it('reads nothing while the account cannot be read, and reports a lost session', async () => {
    const requests = stub(() => undefined)
    show(PAGE, vi.fn(), 'unavailable')
    expect(screen.getByRole('heading', { name: 'Your data could not be opened' })).toBeInTheDocument()
    expect(requests).toEqual([])
    vi.unstubAllGlobals()

    stub((url) => url === EVERY ? response({ error: 'not_connected' }, 401) : undefined)
    const onSessionFailure = show(PAGE)
    await waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
  })
})
