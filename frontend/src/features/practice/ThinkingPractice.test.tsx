import { fireEvent, screen, waitFor, within, renderWithRouter } from '../../test/render'
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QUESTION_COUNT } from '../puzzles/guidedReasoningQuestions'
import { ThinkingPractice, thinkingRoute } from './ThinkingPractice'
import { requestUrl, settle } from '../../test/fetchStub'

const ITALIAN = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3'
const OWN = '/api/training/own-puzzles'

describe('ThinkingPractice', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.sessionStorage.clear()
  })
  afterEach(() => vi.unstubAllGlobals())

  it('parses only its own routes', () => {
    expect(thinkingRoute('#/training/thinking')).toEqual({ kind: 'home' })
    expect(thinkingRoute('#/training/thinking/guided')).toEqual({ kind: 'guided' })
    // The curated positions of the earlier Guided Reasoning are gone.
    expect(thinkingRoute('#/training/thinking/guided/threat-full-routine')).toBeNull()
    // The Thinking Guide was removed (issue #231): its addresses, and the old course's that led to
    // it, are no Training screen now.
    expect(thinkingRoute('#/training/thinking-guide')).toBeNull()
    expect(thinkingRoute('#/training/thinking-guide/opening-readiness')).toBeNull()
    expect(thinkingRoute('#/training')).toBeNull()
    expect(thinkingRoute('#/training/lessons/read-the-last-move')).toBeNull()
    // Openings Puzzles: the page, a variation, and a package; Puzzle Loop's old address opens the page.
    expect(thinkingRoute('#/training/openings-puzzles')).toEqual({ kind: 'openings', line: null, phase: null })
    expect(thinkingRoute('#/training/thinking/loop')).toEqual({ kind: 'openings', line: null, phase: null })
    expect(thinkingRoute('#/training/openings-puzzles/Caro-Kann_Defense/Caro-Kann_Defense_Advance_Variation'))
      .toEqual({ kind: 'openings', line: { opening: 'Caro-Kann_Defense', variation: 'Caro-Kann_Defense_Advance_Variation' }, phase: null })
    expect(thinkingRoute('#/training/openings-puzzles/London_System/London_System/middlegame'))
      .toEqual({ kind: 'openings', line: { opening: 'London_System', variation: 'London_System' }, phase: 'middlegame' })
    expect(thinkingRoute('#/training/openings-puzzles/London_System/London_System/endgame')).toBeNull()
    expect(thinkingRoute('#/training/openings-puzzles/London_System/bad%20key')).toBeNull()
    expect(thinkingRoute('#/training/openings-puzzles/London_System/%E0%A4%A')).toBeNull()
    // Tactic patterns: the page, a family, and one of its packages.
    expect(thinkingRoute('#/training/tactic-patterns')).toEqual({ kind: 'families', family: null, band: null })
    expect(thinkingRoute('#/training/tactic-patterns/knight')).toEqual({ kind: 'families', family: 'knight', band: null })
    expect(thinkingRoute('#/training/tactic-patterns/pawn/2100-2300'))
      .toEqual({ kind: 'families', family: 'pawn', band: '2100-2300' })
    expect(thinkingRoute('#/training/tactic-patterns/rook-holds/1500-1700'))
      .toEqual({ kind: 'families', family: 'rook-holds', band: '1500-1700' })
    expect(thinkingRoute('#/training/tactic-patterns/knight-wins')).toBeNull()
    expect(thinkingRoute('#/training/tactic-patterns/dragon')).toBeNull()
    // A group inside a family, by target or by exact moves, and one of its packages.
    expect(thinkingRoute('#/training/tactic-patterns/knight/n-kq'))
      .toEqual({ kind: 'families', family: 'knight', group: 'n-kq', band: null })
    expect(thinkingRoute('#/training/tactic-patterns/knight/qxc.kx_n-kq/1500-1700'))
      .toEqual({ kind: 'families', family: 'knight', group: 'qxc.kx_n-kq', band: '1500-1700' })
    expect(thinkingRoute('#/training/tactic-patterns/double-bishop-mate/b-b/1500-1700'))
      .toEqual({ kind: 'families', family: 'double-bishop-mate', group: 'b-b', band: '1500-1700' })
    expect(thinkingRoute('#/training/tactic-patterns/capturing-defender/b-n-q'))
      .toEqual({ kind: 'families', family: 'capturing-defender', group: 'b-n-q', band: null })
    // A group of another family, text that is no group, and a wrong band have no page.
    expect(thinkingRoute('#/training/tactic-patterns/knight/q-kr')).toBeNull()
    expect(thinkingRoute('#/training/tactic-patterns/knight/groups')).toBeNull()
    expect(thinkingRoute('#/training/tactic-patterns/knight/n-kq/1525-1700')).toBeNull()
    // The last band of a library's range may be 100 points wide; no band is wider than 200 or starts in between.
    expect(thinkingRoute('#/training/tactic-patterns/knight/1500-1600'))
      .toEqual({ kind: 'families', family: 'knight', band: '1500-1600' })
    expect(thinkingRoute('#/training/tactic-patterns/knight/1500-1800')).toBeNull()
    expect(thinkingRoute('#/training/tactic-patterns/knight/1525-1700')).toBeNull()
    expect(thinkingRoute('#/training/tactic-patterns/knight/1450-1650'))
      .toEqual({ kind: 'families', family: 'knight', band: '1450-1650' })
    // The addresses from when the page was named Fork families read as the same pages.
    expect(thinkingRoute('#/training/fork-families')).toEqual({ kind: 'families', family: null, band: null })
    // The bands follow the library's rating range.
    expect(thinkingRoute('#/training/tactic-patterns/pawn/800-1000'))
      .toEqual({ kind: 'families', family: 'pawn', band: '800-1000' })
    expect(thinkingRoute('#/training/tactic-patterns/pawn/1700-1500')).toBeNull()
    expect(thinkingRoute('#/training/fork-families/pawn/2100-2300'))
      .toEqual({ kind: 'families', family: 'pawn', band: '2100-2300' })
    expect(thinkingRoute('#/training/fork-familiesx')).toBeNull()
    expect(thinkingRoute('#/training/woodpecker')).toEqual({ kind: 'woodpecker', set: null })
    expect(thinkingRoute('#/training/woodpecker/middlegame')).toEqual({ kind: 'woodpecker', set: 'middlegame' })
    expect(thinkingRoute('#/training/woodpecker/endgame')).toBeNull()
    expect(thinkingRoute('#/training/woodpecker/')).toBeNull()
  })

  it('shows saved progress on each dashboard card', async () => {
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)
      if (url === `${OWN}/repetition`) return response({ lists: lists(3) })
      if (url === '/api/training/guided-game/games') {
        return response({ ratings: { lowest: 400, highest: 3200, standard: 1500 }, games: [] })
      }
      if (url === '/api/training/bot-games') return response(botHome())
      if (url === '/api/training/openings-puzzles') {
        return response({
          preparing: false, low: 1600, high: 2000, openings: [
            { key: 'london', name: 'London System', side: 'white', percentDone: 12, variations: [] },
            {
              key: 'caro-kann', name: 'Caro-Kann Defense', side: 'black', percentDone: 3, variations: [{
                key: 'Caro-Kann_Defense_Advance_Variation', name: 'Caro-Kann Defense: Advance Variation',
                puzzles: 10, percentDone: 3, packages: [
                  { phase: 'opening', puzzles: 4, done: 0, solvedClean: 0, percentDone: 0, percentSolvedClean: 0 },
                  { phase: 'middlegame', puzzles: 6, done: 0, solvedClean: 0, percentDone: 0, percentSolvedClean: 0 },
                ],
              }],
            },
          ],
        })
      }
      if (url === '/api/training/puzzles/families') {
        const motif = (name: string, keys: string[]) => ({ motif: name, families: keys.map((key) => ({
          key, puzzles: 10, packages: [{ key: '1500-1700', low: 1500, high: 1700, puzzles: 10, progress: null }],
        })) })
        return response({ motifs: [
          motif('fork', ['knight', 'queen', 'rook', 'bishop', 'pawn', 'king']), motif('pin', ['rook-wins']),
          motif('skewer', ['rook-king']), motif('discoveredAttack', ['queen-attack']), motif('sacrifice', ['sacrifice']), motif('zugzwang', ['zugzwang']),
          motif('backRankMate', ['back-rank-mate']), motif('smotheredMate', ['smothered-mate']),
        ] })
      }
      if (url === '/api/training/woodpecker') {
        return response({
          low: 1400, high: 1450, library: 'ready', kinds: ['mixed', 'middlegame', 'opening']
            .map((kind) => ({ kind, current: null, earlier: [] })),
        })
      }
      throw new Error(`Unexpected request: ${url}`)
    })))
    renderWithRouter(<ThinkingPractice connectionState="connected" route={{ kind: 'home' }} onSessionFailure={vi.fn()} />)

    const card = (title: string) => screen.getByRole('heading', { name: title }).closest('li')!
    expect(await within(card('Practice positions')).findByText('No saved games yet')).toBeInTheDocument()
    expect(await within(card('Play Stockfish')).findByText('Highest rating beaten: 1200 (estimated)')).toBeInTheDocument()
    expect(await within(card('Guided Reasoning')).findByText('3 Own Puzzles in Hard to Solve')).toBeInTheDocument()
    expect(await within(card('Openings Puzzles')).findByText('London System 12% · Caro-Kann Defense 3% done'))
      .toBeInTheDocument()
    expect(await within(card('Tactic patterns')).findByText('13 families of forks, pins, skewers, discovered attacks, other motifs, advanced themes and named mates')).toBeInTheDocument()
    expect(await within(card('Woodpecker')).findByText('No set started yet')).toBeInTheDocument()
  })

  it('loads no progress while the account cannot be read, without asking for Lichess', async () => {
    const requests: string[] = []
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => {
      requests.push(requestUrl(input))
      return response({})
    })))
    renderWithRouter(<ThinkingPractice connectionState="unavailable" route={{ kind: 'home' }} onSessionFailure={vi.fn()} />)

    expect(screen.getAllByText('Could not be loaded')).toHaveLength(6)
    expect(screen.queryByText(/Connect Lichess/)).not.toBeInTheDocument()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(requests).toEqual([])
  })

  it('waits while the account opens', () => {
    vi.stubGlobal('fetch', vi.fn(() => settle(() => response({}))))
    renderWithRouter(<ThinkingPractice connectionState="checking" route={{ kind: 'home' }} onSessionFailure={vi.fn()} />)

    expect(screen.queryByText('Could not be loaded')).not.toBeInTheDocument()
    expect(screen.getAllByText('Loading…')).toHaveLength(6)
  })

  it('reports a lost session from a dashboard card and says the progress could not be loaded', async () => {
    const onSessionFailure = vi.fn()
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)
      if (url === '/api/training/openings-puzzles') {
        return response({ code: 'not_connected' }, 401)
      }
      return response({}, 500)
    })))
    renderWithRouter(<ThinkingPractice connectionState="connected" route={{ kind: 'home' }} onSessionFailure={onSessionFailure} />)

    const openings = screen.getByRole('heading', { name: 'Openings Puzzles' }).closest('li')!
    expect(await within(openings).findByText('Could not be loaded')).toBeInTheDocument()
    expect(onSessionFailure).toHaveBeenCalledWith('not_connected')
  })

  it('is the Training dashboard: one card per destination, with no heading or introduction', () => {
    vi.stubGlobal('fetch', vi.fn(() => settle(() => response({}))))
    renderWithRouter(<ThinkingPractice connectionState="connected" route={{ kind: 'home' }} onSessionFailure={vi.fn()} />)

    // The page title, "Training Dashboard", is the only visible heading above the cards; the one
    // second-level heading is hidden, for screen readers, so the outline does not skip a level.
    expect(screen.getByRole('heading', { level: 2 })).toHaveClass(/visuallyHidden/)
    expect(screen.queryByRole('heading', { name: 'Thinking Practice' })).not.toBeInTheDocument()
    expect(screen.queryByText(/Nothing here is timed/)).not.toBeInTheDocument()
    // Six cards sit two by two.
    expect(screen.getByRole('list', { name: 'Training destinations' })).toHaveAttribute('data-columns', '2')
    const cards = within(screen.getByRole('list', { name: 'Training destinations' })).getAllByRole('listitem')
    expect(cards.map((card) => within(card).getByRole('heading').textContent))
      .toEqual(['Practice positions', 'Play Stockfish', 'Guided Reasoning', 'Openings Puzzles', 'Tactic patterns', 'Woodpecker'])
    // Every card ends in the same action.
    for (const card of cards) expect(within(card).getByRole('link')).toHaveTextContent(/^Open$/)
    expect(screen.getByRole('link', { name: 'Open Guided Reasoning' }))
      .toHaveAttribute('href', '#/training/thinking/guided')
    expect(screen.getByRole('link', { name: 'Open Openings Puzzles' }))
      .toHaveAttribute('href', '#/training/openings-puzzles')
    expect(screen.getByRole('link', { name: 'Open Tactic patterns' }))
      .toHaveAttribute('href', '#/training/tactic-patterns')
    expect(screen.getByRole('link', { name: 'Open Woodpecker' }))
      .toHaveAttribute('href', '#/training/woodpecker')
    expect(screen.getByRole('link', { name: 'Open Practice positions' }))
      .toHaveAttribute('href', '#/training/thinking/game')
    expect(screen.getByRole('link', { name: 'Open Play Stockfish' }))
      .toHaveAttribute('href', '#/training/thinking/play')
    expect(screen.queryByText('Planned')).not.toBeInTheDocument()
  })

  it('says when no Own Puzzle is in Hard to Solve on the dashboard card', async () => {
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) =>
      settle(() => requestUrl(input) === `${OWN}/repetition` ? response({ lists: lists(0) }) : response({}, 500))))
    renderWithRouter(<ThinkingPractice connectionState="connected" route={{ kind: 'home' }} onSessionFailure={vi.fn()} />)

    const card = screen.getByRole('heading', { name: 'Guided Reasoning' }).closest('li')!
    expect(await within(card).findByText('No Own Puzzles in Hard to Solve yet')).toBeInTheDocument()
  })

  it('asks for the Lichess connection before Guided Reasoning starts anything', async () => {
    const requests: string[] = []
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => {
      requests.push(requestUrl(input))
      return response({})
    })))
    renderWithRouter(<ThinkingPractice connectionState="unavailable" route={{ kind: 'guided' }} onSessionFailure={vi.fn()} />)

    expect(screen.getByRole('heading', { name: 'Your data could not be opened' })).toBeInTheDocument()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(requests).toEqual([])
  })

  it('practises the Own Puzzles in Hard to Solve with every question beside the board', async () => {
    const calls = stubOwnSession((call, moves) => {
      if (call.url === `${OWN}/attempts/9/moves`) {
        if (moves === 1) return { body: { outcome: 'wrong', opponentReply: null, wrongMoves: 1, completion: null } }
        if (moves === 2) return { body: { outcome: 'correct', opponentReply: 'a7a6', wrongMoves: 1, completion: null } }
        return { body: { outcome: 'solved', opponentReply: null, wrongMoves: 1, completion: completion() } }
      }
      return null
    })
    renderWithRouter(
      <StrictMode>
        <ThinkingPractice connectionState="connected" route={{ kind: 'guided' }} onSessionFailure={vi.fn()} />
      </StrictMode>,
    )

    expect(await screen.findByRole('heading', { name: 'White to move' })).toBeInTheDocument()
    // The same Practice Session as Own Repetition's Hard to Solve, started once.
    expect(calls.filter((call) => call.url.endsWith('/sessions'))).toEqual([
      { method: 'POST', url: `${OWN}/repetition/hard_to_solve/sessions` },
    ])
    // The page title names it; there is no eyebrow, visible second title, or introduction. The
    // hidden second-level heading keeps the headings in order.
    expect(screen.getByRole('heading', { level: 2, name: 'Guided Reasoning' })).toHaveClass(/visuallyHidden/)
    expect(screen.queryByText('Own Repetition · Practice Session')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: '← Back to Training dashboard' })).toHaveAttribute('href', '#/training/thinking')
    expect(screen.getByText('Hard to Solve', { selector: 'dt' }).nextSibling).toHaveTextContent('1 of 2')

    const questions = screen.getByRole('region', { name: 'Questions before you move' })
    // A plain list to read: nothing to tick.
    expect(within(questions).getAllByRole('listitem')).toHaveLength(QUESTION_COUNT)
    expect(within(questions).queryByRole('checkbox')).not.toBeInTheDocument()
    for (const group of ['What changed?', 'Safety', 'Checks, captures, threats', 'Candidates', 'Calculate', 'Before I move']) {
      expect(within(questions).getByRole('region', { name: group })).toBeInTheDocument()
    }
    expect(within(questions).getByText('Which checks do I have, even the ones that look silly?')).toBeInTheDocument()

    play('white', 'f1', 'c4')
    expect(await screen.findByText(/go back through the questions before your next try/)).toBeInTheDocument()
    expect(within(questions).getAllByRole('listitem')).toHaveLength(QUESTION_COUNT)

    play('white', 'f1', 'b5')
    expect(await screen.findByText(/Your opponent replied/)).toBeInTheDocument()
    play('white', 'b5', 'a4')
    expect(await screen.findByText(/Solved\. Keep playing if you like: move either side/)).toBeInTheDocument()
    // A wrong move keeps the puzzle in Hard to Solve, by the Training List rules.
    expect(screen.getByText('Stays in Hard to Solve.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open the source game at move 12 (Black)' }))
      .toHaveAttribute('href', '#/games/chesscom/145200000001/ply/24')

    // The position plays on for either side; nothing more is sent.
    const sent = calls.length
    play('black', 'g8', 'f6')
    play('white', 'e1', 'g1')
    await waitFor(() => expect(screen.getByRole('button', { name: /^f6, black knight/ })).toBeInTheDocument())
    expect(calls).toHaveLength(sent)

    fireEvent.click(screen.getByRole('button', { name: 'Next puzzle' }))
    await waitFor(() => expect(calls.filter((call) => call.url === `${OWN}/sessions/3/attempts`)).toHaveLength(2))
    expect(await screen.findByRole('region', { name: 'Questions before you move' })).toBeInTheDocument()
  })

  it('explains an empty Hard to Solve list', async () => {
    stubOwnSession((call) => call.url === `${OWN}/repetition/hard_to_solve/sessions`
      ? { status: 404, body: { error: 'no_puzzle_available' } }
      : null)
    renderWithRouter(<ThinkingPractice connectionState="connected" route={{ kind: 'guided' }} onSessionFailure={vi.fn()} />)

    expect(await screen.findByText(/No Own Puzzles are in Hard to Solve right now/)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Questions before you move' })).not.toBeInTheDocument()
  })
})

type Call = { method: string; url: string }

/** Answers the Hard to Solve Practice Session requests unless {@code answer} overrides one. */
function stubOwnSession(answer: (call: Call, moves: number) => { status?: number; body: unknown } | null) {
  const calls: Call[] = []
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
    const call = { method: init?.method ?? 'GET', url: requestUrl(input) }
    calls.push(call)
    const custom = answer(call, calls.filter((entry) => entry.url.endsWith('/moves')).length)
    if (custom !== null) return response(custom.body, custom.status ?? 200)
    if (call.url === `${OWN}/repetition/hard_to_solve/sessions`) {
      return response({ sessionId: 3, list: 'hard_to_solve', total: 2 }, 201)
    }
    if (call.url === `${OWN}/sessions/3/attempts`) {
      const position = calls.filter((entry) => entry.url === call.url).length
      return response({ attempt: { ...attempt(), attemptId: 8 + position }, position, total: 2 }, 201)
    }
    throw new Error(`Unexpected request: ${call.method} ${call.url}`)
  })))
  return calls
}

function play(color: 'white' | 'black', from: string, to: string) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${from}, ${color}`) }))
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${to},`) }))
}

function lists(hardToSolve: number) {
  return [
    { list: 'hard_to_solve', puzzles: hardToSolve },
    { list: 'wrong_moves', puzzles: 0 },
    { list: 'worth_repeating', puzzles: 2 },
    { list: 'retiring', puzzles: 0 },
    { list: 'mastered', puzzles: 1 },
  ]
}

function attempt() {
  return {
    attemptId: 9,
    puzzle: {
      id: 41,
      label: 'blunder',
      phase: 'middlegame',
      openingFamily: 'Italian Game',
      openingName: 'Italian Game',
      tactics: [{ theme: 'fork', kind: 'missed' }],
      sourceGame: { source: 'chesscom', gameId: '145200000001', ply: 24 },
      gamePlayedAt: '2026-11-20T18:00:00Z',
    },
    positionFen: ITALIAN,
    previousMove: 'b8c6',
    ownerMoves: 2,
    fastSolveLimitMillis: 30_000,
    currentList: 'hard_to_solve',
  }
}

function completion() {
  return {
    previousList: 'hard_to_solve',
    list: 'hard_to_solve',
    successes: 0,
    strikes: 0,
    wrongMoves: 1,
    hintUsed: false,
    elapsedMillis: 5_000,
    fastSolveLimitMillis: 30_000,
    sourceGame: { source: 'chesscom', gameId: '145200000001', ply: 24 },
  }
}

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function botHome() {
  return {
    game: null,
    ratings: [
      { rating: 1200, wins: 6, draws: 0, losses: 1, streak: 0, beaten: true },
      { rating: 1500, wins: 1, draws: 0, losses: 0, streak: 1, beaten: false },
    ],
    repertoires: [],
    choices: {
      lowestRating: 400, fullStrength: 3200, ratingStep: 50, lowestMeasuredRating: 1350, standardRating: 1500,
      minutes: [3, 5, 10, 15, 30, 60], standardMinutes: 10, winsToBeat: 5, maxOpenings: 50,
    },
  }
}
