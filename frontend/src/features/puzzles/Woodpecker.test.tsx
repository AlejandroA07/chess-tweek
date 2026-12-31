import { StrictMode } from 'react'
import { fireEvent, renderWithRouter, screen, waitFor, within } from '../../test/render'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { requestBody, requestUrl, settle } from '../../test/fetchStub'
import { ThinkingPractice, type ThinkingRoute } from '../practice/ThinkingPractice'
import type { Woodpecker, WoodpeckerCycle, WoodpeckerKind, WoodpeckerSet } from './woodpeckerApi'
import { accuracy, daysLeftText, pickedForText, solvingTime, woodpeckerText } from './woodpeckerText'

const BASE = '/api/training/woodpecker'
const FEN = 'r5k1/5ppp/8/8/8/8/3R1PPP/3R2K1 w - - 0 1'

type Handler = (request: string, body: string) => Response | undefined

function stub(handler: Handler) {
  const requests: string[] = []
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
    const request = `${init?.method ?? 'GET'} ${requestUrl(input)}`
    requests.push(request)
    // The rating line reads the library's status; without it the page works the same.
    return handler(request, requestBody(init)) ?? response({}, 500)
  })))
  return requests
}

function response(body: unknown, status = 200) {
  return status === 204
    ? new Response(null, { status })
    : new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function cycle(values: Partial<WoodpeckerCycle> = {}): WoodpeckerCycle {
  return {
    number: 1, targetDays: 28, targetMillis: null, startedAt: '2026-12-26T10:00:00Z', finishedAt: null, days: 3,
    done: 34, solved: 30, points: 60, maxPoints: 70, elapsedMillis: 200_000, ...values,
  }
}

function set(values: Partial<WoodpeckerSet> = {}): WoodpeckerSet {
  return {
    id: 3, low: 1400, high: 1450, size: 500, createdAt: '2026-12-26T10:00:00Z', status: 'solving',
    ratingChanged: false, cycles: [cycle()], ...values,
  }
}

const CORPUS = {
  fileKept: true, stored: { importerVersion: 'v1' }, latestImport: null,
  level: { automatic: true, rating: 1650, features: [{ feature: 'woodpecker', rating: null, low: 1400, high: 1450, waiting: false }] },
}

function overview(sets: Partial<Record<WoodpeckerKind, WoodpeckerSet>> = {}, values: Partial<Woodpecker> = {}): Woodpecker {
  return {
    low: 1400, high: 1450, library: 'ready',
    kinds: (['mixed', 'middlegame', 'opening'] as const).map((kind) => ({ kind, current: sets[kind] ?? null, earlier: [] })),
    ...values,
  }
}

function open(route: ThinkingRoute, onSessionFailure = vi.fn()) {
  renderWithRouter(<StrictMode>
    <ThinkingPractice connectionState="connected" route={route} onSessionFailure={onSessionFailure} />
  </StrictMode>)
  return onSessionFailure
}

const HOME: ThinkingRoute = { kind: 'woodpecker', set: null }
const choose = (kind: WoodpeckerKind) =>
  fireEvent.click(screen.getByRole('radio', { name: { mixed: 'Mixed', middlegame: 'Middlegame', opening: 'Opening' }[kind] }))
const ATTEMPT = { attemptId: 7, positionFen: FEN, setupMove: 'g7g8', cycle: 2, position: 35, size: 500 }

describe('the Woodpecker page', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('shows where each set stands and what comes next, and starts nothing by itself', async () => {
    const requests = stub((request) => request === `GET ${BASE}` ? response(overview({
      mixed: set(),
      middlegame: set({ id: 4, status: 'resting', cycles: [cycle({ days: 9, finishedAt: '2027-01-04T10:00:00Z' })] }),
      opening: set({ id: 5, status: 'finished', cycles: [cycle({ days: 1 })] }),
    })) : undefined)
    open(HOME)

    expect(await screen.findByRole('button', { name: 'Continue' })).toBeEnabled()
    // The boxes name the sets and nothing else.
    expect(within(screen.getByRole('group', { name: 'Set' })).getAllByRole('radio').map((radio) => radio.parentElement?.textContent))
      .toEqual(['Mixed', 'Middlegame', 'Opening'])
    expect(screen.getByRole('radio', { name: 'Mixed' })).toBeChecked()
    expect(screen.getByText('34 of 500')).toBeInTheDocument()
    expect(screen.getByText('Day 3 of 28, 25 days left.')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Questions before you move' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Results' }))
    expect(screen.getByRole('region', { name: 'Results: Mixed' })).toHaveFocus()
    const row = within(screen.getByRole('table', { name: 'Cycles: Mixed' })).getAllByRole('row')[1]
    expect(within(row).getAllByRole('cell').map((cell) => cell.textContent))
      .toEqual(['3 (target 28)', '3 min 20 s', '60 of 70', '88%', '4 of 34'])
    fireEvent.click(screen.getByRole('button', { name: 'Back to the board' }))
    expect(screen.queryByRole('table')).not.toBeInTheDocument()

    choose('middlegame')
    expect(screen.getByText(/took 9 days\. Rest at least one full day.*again in 5 days/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start cycle 2' })).toBeEnabled()
    choose('opening')
    expect(screen.getByText(/whole set in one day/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start a new set' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'New set' })).toBeDisabled()
    expect(requests.filter((request) => request.startsWith('POST'))).toEqual([])
  })

  it('shows the average time so far, the target, and the puzzles a day that finish in time', async () => {
    const first = cycle({ done: 100, elapsedMillis: 7_200_000, days: 9 })
    stub((request) => request === `GET ${BASE}` ? response(overview({
      mixed: set({ cycles: [first] }),
      middlegame: set({ id: 4, cycles: [
        cycle({ done: 500, finishedAt: '2027-01-04T10:00:00Z', elapsedMillis: 36_000_000 }),
        cycle({ number: 2, targetDays: 14, targetMillis: 18_000_000, done: 100, elapsedMillis: 4_500_000, days: 15 }),
      ] }),
      opening: set({ id: 5, cycles: [cycle({ days: 9, done: 0, elapsedMillis: 0 })] }),
    })) : undefined)
    open(HOME)

    const fact = (name: string) => screen.getByText(name).nextElementSibling
    expect(await screen.findByText('Average time')).toBeInTheDocument()
    expect(fact('Average time')).toHaveTextContent('1 min 12 s each')
    expect(screen.queryByText('Target time')).not.toBeInTheDocument()
    // 400 puzzles in the 20 days that are left with today.
    expect(screen.getByText('20 puzzles a day will finish it in time. Cycle 1 has no time target. ' +
      'At this average, cycle 2 will ask for 36 s a puzzle.')).toBeInTheDocument()

    choose('middlegame')
    expect(fact('Average time')).toHaveTextContent('45 s each')
    expect(fact('Target time')).toHaveTextContent('36 s each')
    // Its days are over, so no number of puzzles a day can finish it in time.
    expect(screen.queryByText(/a day will finish/)).not.toBeInTheDocument()
    expect([...document.querySelectorAll('p')].filter((text) => text.textContent === '')).toEqual([])

    choose('opening')
    // Opened nine days ago but nothing done: the days count from the first puzzle that is done.
    expect(screen.queryByText('Average time')).not.toBeInTheDocument()
    expect(screen.getByText('28 days, counted from the first puzzle.')).toBeInTheDocument()
    expect(screen.getByText('18 puzzles a day will finish it in time.')).toBeInTheDocument()
  })

  it('makes the first set and opens its first puzzle', async () => {
    let made = false
    const requests = stub((request) => {
      const value = overview(made ? { mixed: set({ cycles: [cycle({ done: 0 })] }) } : {})
      if (request === `GET ${BASE}`) return response(value)
      if (request === `POST ${BASE}/mixed/sets`) {
        made = true
        return response(overview({ mixed: set({ cycles: [cycle({ done: 0 })] }) }))
      }
      return request === `POST ${BASE}/sets/3/attempts` ? response(ATTEMPT, 201) : undefined
    })
    open(HOME)
    const start = await screen.findByRole('button', { name: 'Start' })
    expect(screen.queryByRole('button', { name: 'Results' })).not.toBeInTheDocument()
    fireEvent.click(start)
    expect(await screen.findByRole('heading', { name: 'White to move' })).toBeInTheDocument()
    expect(requests.filter((request) => request.startsWith('POST')))
      .toEqual([`POST ${BASE}/mixed/sets`, `POST ${BASE}/sets/3/attempts`])
  })

  it('says why a set could not be made', async () => {
    stub((request) => {
      if (request === `GET ${BASE}`) return response(overview())
      return request === `POST ${BASE}/opening/sets` ? response({ error: 'no_puzzle_available' }, 404) : undefined
    })
    open({ kind: 'woodpecker', set: 'opening' })
    fireEvent.click(await screen.findByRole('button', { name: 'Start' }))
    expect(await screen.findByText(/It uses the openings on My Openings/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start' })).toBeEnabled()
  })

  it('opens the set of the address, else the last one, else one that is being solved', async () => {
    stub((request) => request === `GET ${BASE}` ? response(overview({ middlegame: set() })) : undefined)
    const first = renderWithRouter(<ThinkingPractice connectionState="connected" route={HOME} onSessionFailure={vi.fn()} />)
    expect(await screen.findByRole('radio', { name: 'Middlegame' })).toBeChecked()
    choose('opening')
    first.unmount()

    const second = renderWithRouter(<ThinkingPractice connectionState="connected" route={HOME} onSessionFailure={vi.fn()} />)
    expect(await screen.findByRole('radio', { name: 'Opening' })).toBeChecked()
    second.unmount()

    open({ kind: 'woodpecker', set: 'mixed' })
    expect(await screen.findByRole('radio', { name: 'Mixed' })).toBeChecked()
  })

  it('offers a new set after a rating change, and asks before it ends the old one', async () => {
    const requests = stub((request) => {
      if (request === `GET ${BASE}`) return response(overview({ mixed: set({ ratingChanged: true }) }, { low: 1300, high: 1350 }))
      if (request === `POST ${BASE}/mixed/sets`) return response(overview({ mixed: set({ id: 9 }) }))
      return undefined
    })
    open(HOME)
    expect(await screen.findByText(/Your Woodpecker rating changed\..*rated 1300–1349/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'New set' }))
    expect(screen.getByRole('dialog', { name: 'New set' })).toHaveFocus()
    expect(screen.getByText(/Its results stay under Results/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Keep this set' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(requests.filter((request) => request.startsWith('POST'))).toEqual([])

    fireEvent.click(screen.getByRole('button', { name: 'New set' }))
    fireEvent.click(screen.getByRole('button', { name: 'End it and start a new set' }))
    await waitFor(() => expect(requests).toContain(`POST ${BASE}/mixed/sets`))
    // The new set waits for Start, so its clock does not run yet.
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Continue' })).toHaveFocus()
    expect(requests).not.toContain(`POST ${BASE}/sets/9/attempts`)
  })

  it('ends a first cycle after four weeks and starts the next one', async () => {
    const requests = stub((request) => {
      if (request === `GET ${BASE}`) return response(overview({ mixed: set({ status: 'time_up' }) }))
      if (request === `POST ${BASE}/sets/3/cycles`) return response(overview({ mixed: set({ size: 34 }) }))
      return request === `POST ${BASE}/sets/3/attempts` ? response(ATTEMPT, 201) : undefined
    })
    open(HOME)
    expect(await screen.findByText(/four weeks are over\. The puzzles you did, 34, become the set/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Start cycle 2' }))
    expect(await screen.findByRole('heading', { name: 'White to move' })).toBeInTheDocument()
    expect(requests.filter((request) => request.startsWith('POST')))
      .toEqual([`POST ${BASE}/sets/3/cycles`, `POST ${BASE}/sets/3/attempts`])
  })

  it.each([
    ['downloading', /needs the whole Puzzle Library/],
    ['preparing', /being prepared for the new rating/],
    ['other_ratings', /does not keep these ratings/],
  ] as const)('makes no set while the library is %s, but a set goes on', async (library, text) => {
    stub((request) => request === `GET ${BASE}` ? response(overview({ mixed: set() }, { library })) : undefined)
    open(HOME)
    expect(await screen.findByText(text)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'New set' })).toBeDisabled()
    choose('opening')
    expect(screen.getByRole('button', { name: 'Start' })).toBeDisabled()
  })

  it('shows the accuracy of each theme, the weakest first, and the earlier sets', async () => {
    const value = overview({ mixed: set({ cycles: [cycle(), cycle({ number: 2 })] }) })
    value.kinds[0].earlier = [set({ id: 2, status: 'closed', createdAt: '2026-11-02T10:00:00Z' })]
    stub((request) => {
      if (request === `GET ${BASE}`) return response(value)
      if (request === `GET ${BASE}/sets/3/themes`) {
        return response({ themes: [
          { cycle: 1, theme: 'fork', done: 14, solved: 13 }, { cycle: 1, theme: 'xRayAttack', done: 14, solved: 7 },
          { cycle: 2, theme: 'xRayAttack', done: 2, solved: 2 },
        ] })
      }
      return undefined
    })
    open(HOME)
    fireEvent.click(await screen.findByRole('button', { name: 'Results' }))
    expect(screen.getByRole('heading', { name: 'Mixed, earlier set from 2 November 2026' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show accuracy by theme: Mixed' }))
    const table = await screen.findByRole('table', { name: 'Accuracy by theme: Mixed' })
    expect(within(table).getAllByRole('row').slice(1).map((row) => row.textContent))
      .toEqual(['X-ray attack50% (7 of 14)100% (2 of 2)', 'Fork92% (13 of 14)–'])
  })

  it('says when it cannot be loaded and reports a lost session', async () => {
    stub((request) => request === `GET ${BASE}` ? response({ error: 'not_connected' }, 401) : undefined)
    const onSessionFailure = open(HOME)
    expect(await screen.findByText('Woodpecker could not be loaded.')).toBeInTheDocument()
    expect(onSessionFailure).toHaveBeenCalledWith('not_connected')
  })
})

describe('solving a Woodpecker set', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  const SOLVE: ThinkingRoute = { kind: 'woodpecker', set: 'mixed' }
  const begin = async () => {
    open(SOLVE)
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
  }
  const RESULT = {
    remainingMoves: ['d2d8', 'a8d8', 'd1d8'], points: 0, maxPoints: 2, elapsedMillis: 4_000,
    gameUrl: 'https://lichess.org/abcdefgh', cycleOver: false,
  }

  function solving(handler: Handler = () => undefined) {
    return stub((request, body) => {
      if (request === `GET ${BASE}`) return response(overview({ mixed: set() }))
      return handler(request, body) ?? (request === `POST ${BASE}/sets/3/attempts` ? response(ATTEMPT, 201) : undefined)
    })
  }

  it('opens one puzzle and says nothing that could help', async () => {
    const requests = solving()
    await begin()
    const title = await screen.findByRole('heading', { name: 'White to move' })
    // The focus follows in an effect, just after the title is shown.
    await waitFor(() => expect(title).toHaveFocus())
    expect(screen.getByText('35 of 500')).toBeInTheDocument()
    // The results would hide the position while its clock runs.
    expect(screen.queryByRole('button', { name: 'Results' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /hint/i })).not.toBeInTheDocument()
    expect(screen.queryByText(/moves to find|rated/)).not.toBeInTheDocument()
    // The method's own words on the left name the Training Lists; the puzzle's column must not.
    const puzzle = within(screen.getByRole('region', { name: 'White to move' }))
    expect(puzzle.queryByText(/Training List|Rating/)).not.toBeInTheDocument()
    expect(requests.filter((request) => request === `POST ${BASE}/sets/3/attempts`)).toHaveLength(1)
  })

  it('has the board\'s buttons, with its rating behind the gear', async () => {
    solving((request) => request === 'GET /api/admin/puzzle-corpus' ? response(CORPUS) : undefined)
    open(SOLVE)
    const start = await screen.findByRole('button', { name: 'Continue' })
    const menu = () => screen.getAllByRole('button').map((button) => button.getAttribute('aria-label'))
      .filter((label) => ['First position', 'Previous move', 'Next move', 'Last position', 'New set', 'Flip board', 'Settings'].includes(label ?? ''))
    const all = ['First position', 'Previous move', 'Next move', 'Last position', 'New set', 'Flip board', 'Settings']
    expect(menu()).toEqual(all)
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
    const settings = within(screen.getByRole('dialog', { name: 'Settings' }))
    expect(await settings.findByRole('button', { name: 'Change the rating here' })).toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Settings' })).toHaveFocus()

    fireEvent.click(start)
    await screen.findByRole('heading', { name: 'White to move' })
    expect(menu()).toEqual(all)
    expect(screen.queryByRole('button', { name: 'Draw arrow' })).not.toBeInTheDocument()
    const squares = () => [...document.querySelectorAll('[data-square]')].map((square) => square.getAttribute('data-square'))
    expect(squares()[0]).toBe('a8')
    fireEvent.click(screen.getByRole('button', { name: 'Flip board' }))
    expect(squares()[0]).toBe('h1')
  })

  it('hides the board while paused', async () => {
    const bodies: string[] = []
    solving((request, body) => {
      if (request !== `POST ${BASE}/attempts/7/clock`) return undefined
      bodies.push(body)
      return response(null, 204)
    })
    await begin()
    fireEvent.click(await screen.findByRole('button', { name: 'Pause' }))
    expect(await screen.findByText('The board is hidden while you pause.')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Questions before you move' })).toBeInTheDocument()
    expect(document.querySelector('[data-square]')).toBeNull()
    const resume = screen.getByRole('button', { name: 'Continue' })
    expect(resume).toHaveFocus()
    fireEvent.click(resume)
    await waitFor(() => expect(document.querySelector('[data-square]')).not.toBeNull())
    expect(bodies).toEqual(['{"paused":true}', '{"paused":false}'])
  })

  it('counts Show solution as missed and goes on to the next puzzle', async () => {
    const requests = solving((request) => request === `POST ${BASE}/attempts/7/solution`
      ? response({ outcome: 'missed', opponentReply: null, result: RESULT }) : undefined)
    await begin()
    fireEvent.click(await screen.findByRole('button', { name: 'Show solution' }))
    expect(await screen.findByText('Missed')).toBeInTheDocument()
    expect(screen.getByText(/0 of 2 points/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See the game on Lichess' })).toHaveAttribute('href', RESULT.gameUrl)
    fireEvent.click(screen.getByRole('button', { name: 'Next puzzle' }))
    await waitFor(() => expect(requests.filter((request) => request === `POST ${BASE}/sets/3/attempts`)).toHaveLength(2))
  })

  it('ends the cycle with a way to the results', async () => {
    solving((request) => request === `POST ${BASE}/attempts/7/solution`
      ? response({ outcome: 'missed', opponentReply: null, result: { ...RESULT, cycleOver: true } }) : undefined)
    await begin()
    fireEvent.click(await screen.findByRole('button', { name: 'Show solution' }))
    expect(await screen.findByText('That was the last puzzle. This cycle is done.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Next puzzle' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'See your results' }))
    expect(screen.getByRole('region', { name: 'Results: Mixed' })).toHaveFocus()
  })

  it('says when the puzzle was opened elsewhere and opens it again', async () => {
    solving((request) => request === `POST ${BASE}/attempts/7/solution`
      ? response({ error: 'attempt_not_found' }, 404) : undefined)
    await begin()
    fireEvent.click(await screen.findByRole('button', { name: 'Show solution' }))
    expect(await screen.findByText(/opened in another window/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Open the puzzle again' }))
    expect(await screen.findByRole('heading', { name: 'White to move' })).toBeInTheDocument()
  })

  it('says when no puzzle is left, reads where the set stands and opens nothing by itself', async () => {
    let over = false
    const requests = stub((request) => {
      if (request === `GET ${BASE}`) return response(overview({ mixed: set(over ? { status: 'time_up' } : {}) }))
      if (request !== `POST ${BASE}/sets/3/attempts`) return undefined
      over = true
      return response({ error: 'session_complete' }, 409)
    })
    await begin()
    expect(await screen.findByText(/no puzzle left to solve in this cycle/)).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Start cycle 2' })).toBeInTheDocument()
    expect(requests.filter((request) => request.startsWith('POST'))).toEqual([`POST ${BASE}/sets/3/attempts`])
  })

  it('keeps the puzzle when the overview cannot be read again, and leaves it for another set', async () => {
    let reads = 0
    stub((request) => {
      if (request === `GET ${BASE}`) return ++reads === 1 ? response(overview({ mixed: set() })) : response({}, 500)
      if (request === `POST ${BASE}/attempts/7/solution`) return response({ outcome: 'missed', opponentReply: null, result: RESULT })
      return request === `POST ${BASE}/sets/3/attempts` ? response(ATTEMPT, 201) : undefined
    })
    await begin()
    fireEvent.click(await screen.findByRole('button', { name: 'Show solution' }))
    expect(await screen.findByText('Woodpecker could not be loaded.')).toBeInTheDocument()
    expect(screen.getByText('Missed')).toBeInTheDocument()
    choose('opening')
    expect(screen.queryByText('Missed')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start' })).toBeEnabled()
  })
})

describe('the Woodpecker texts', () => {
  it('names days, times, shares and themes', () => {
    expect(daysLeftText(cycle({ startedAt: null }))).toBe('28 days, counted from the first puzzle')
    expect(daysLeftText(cycle({ days: 28 }))).toBe('Day 28 of 28, the last day')
    expect(daysLeftText(cycle({ days: 15, targetDays: 14 }))).toBe('Day 15, 1 day over the target of 14')
    expect([999, 45_000, 200_000, 7_500_000].map(solvingTime)).toEqual(['0 s', '45 s', '3 min 20 s', '2 h 5 min'])
    // Rounded down, so 100% means every puzzle.
    expect(accuracy({ done: 500, solved: 499 })).toBe('99%')
    expect(accuracy({ done: 0, solved: 0 })).toBe('–')
    expect(['discoveredAttack', 'attackingF2F7', 'backRankMate', "Queen's Gambit", 'constructor'].map(pickedForText))
      .toEqual(['Discovered attack', 'Attacking f2 or f7', 'Back rank mate', "Queen's Gambit", 'Constructor'])
  })

  it('sums the sets up for the Practice card', () => {
    expect(woodpeckerText(overview())).toBe('No set started yet')
    expect(woodpeckerText(overview({ mixed: set(), opening: set({ status: 'finished' }) }))).toBe('Mixed: cycle 1, 34 of 500')
    expect(woodpeckerText(overview({ opening: set({ status: 'finished' }) }))).toBe('Every set is finished')
  })
})
