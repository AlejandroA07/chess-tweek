import { StrictMode } from 'react'
import { fireEvent, screen, waitFor, within, renderWithRouter } from '../../test/render'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PuzzleTraining, puzzleRoute } from './PuzzleTraining'
import { requestBody, requestUrl, settle } from '../../test/fetchStub'

const FEN = '5rk1/5pb1/B1p4p/2p5/8/5q1P/PQ4P1/R5K1 w - - 0 27'
const LONG_OPENING = 'Sicilian Defense Accelerated Dragon, Maróczy Bind, Gurgenidze Variation'

describe('PuzzleTraining', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('parses only allowlisted Puzzles routes', () => {
    expect(puzzleRoute('#/puzzles')).toEqual({ kind: 'dashboard' })
    expect(puzzleRoute('#/puzzles/random')).toEqual({ kind: 'random' })
    expect(puzzleRoute('#/puzzles/themes')).toEqual({ kind: 'themes' })
    expect(puzzleRoute('#/puzzles/openings')).toEqual({ kind: 'openings' })
    expect(puzzleRoute('#/puzzles/openings/mine')).toBeNull()
    expect(puzzleRoute('#/puzzles/category/opening-family/Caro-Kann_Defense')).toEqual({
      kind: 'category', category: 'opening-family', key: 'Caro-Kann_Defense',
    })
    expect(puzzleRoute('#/puzzles/category/rating/fork')).toBeNull()
    expect(puzzleRoute('#/puzzles/category/theme/fork%20x')).toBeNull()
    expect(puzzleRoute('#/puzzles/other')).toBeNull()
    expect(puzzleRoute('#/puzzles/repetition')).toEqual({ kind: 'repetition' })
    expect(puzzleRoute('#/puzzles/repetition/wrong-moves')).toEqual({ kind: 'session', list: 'wrong_moves' })
    expect(puzzleRoute('#/puzzles/repetition/mastered')).toEqual({ kind: 'mastered' })
    expect(puzzleRoute('#/puzzles/repetition/mastered/opening-variation/Sicilian_Defense_Najdorf_Variation'))
      .toEqual({ kind: 'mastered-practice', category: 'opening-variation', key: 'Sicilian_Defense_Najdorf_Variation' })
    // Mastered is practiced by category only, and list segments use the hyphenated form.
    expect(puzzleRoute('#/puzzles/repetition/wrong_moves')).toBeNull()
    expect(puzzleRoute('#/puzzles/repetition/unclassified')).toBeNull()
    expect(puzzleRoute('#/puzzles/repetition/mastered/rating/fork')).toBeNull()
  })

  it('requests nothing while the account cannot be read, without asking for Lichess', () => {
    vi.stubGlobal('fetch', vi.fn())
    renderWithRouter(<PuzzleTraining connectionState="unavailable" route={{ kind: 'random' }} onSessionFailure={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'Your data could not be opened' })).toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('lists themes in Lichess order with counts, descriptions, and a By openings section', async () => {
    vi.stubGlobal('fetch', vi.fn(() => settle(() => response({ categories: categories() }))))
    renderWithRouter(<PuzzleTraining connectionState="connected" route={{ kind: 'themes' }} onSessionFailure={vi.fn()} />)

    const fork = await screen.findByRole('link', { name: /^Fork 1,234,567/ })
    expect(fork).toHaveAttribute('href', '#/puzzles/category/theme/fork')
    expect(fork).toHaveTextContent('One piece attacks two targets at the same time.')
    const headings = screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)
    expect(headings).toEqual(['Phases', 'By openings More »', 'Motifs', 'Mates', 'Goals'])
    // Within a section the catalog order wins over the backend's alphabetical order.
    const phases = within(screen.getByRole('region', { name: 'Phases' })).getAllByRole('link')
    expect(phases.map((link) => link.getAttribute('href'))).toEqual([
      '#/puzzles/category/theme/opening',
      '#/puzzles/category/theme/endgame',
    ])
    expect(screen.queryByRole('link', { name: /Healthy mix/ })).not.toBeInTheDocument()
    // "mate" appears under Mates and again under Goals, as on Lichess.
    expect(screen.getAllByRole('link', { name: /^Checkmate/ })).toHaveLength(2)
    const byOpenings = within(screen.getByRole('region', { name: /By openings/ })).getAllByRole('link')
    expect(byOpenings.map((link) => link.textContent)).toEqual(['More »', 'Sicilian Defense 9,000', 'Caro-Kann Defense 4,321'])
  })

  it('expands opening families and keeps sorting and filtering', async () => {
    vi.stubGlobal('fetch', vi.fn(() => settle(() => response({ categories: categories() }))))
    renderWithRouter(<PuzzleTraining connectionState="connected" route={{ kind: 'openings' }} onSessionFailure={vi.fn()} />)

    const families = async () => (await screen.findAllByRole('heading', { level: 3 })).map((heading) => heading.textContent)
    expect(await families()).toEqual(['Sicilian Defense 9,000', 'Caro-Kann Defense 4,321'])
    expect(screen.getByRole('link', { name: 'My Openings' })).toHaveAttribute('href', '#/openings/mine')
    expect(screen.queryByText('By Category')).not.toBeInTheDocument()
    expect(screen.queryByText(/Choose one to open a puzzle/)).not.toBeInTheDocument()
    const sicilian = screen.getByRole('region', { name: /Sicilian Defense/ })
    expect(within(sicilian).queryByRole('link', { name: 'Najdorf Variation' })).not.toBeInTheDocument()
    fireEvent.click(within(sicilian).getByRole('button', { name: /Sicilian Defense/ }))
    expect(within(sicilian).getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Practice Sicilian Defense',
      'Najdorf Variation',
      'Accelerated Dragon, Maróczy Bind, Gurgenidze Variation',
    ])
    expect(within(sicilian).getByRole('link', { name: 'Najdorf Variation' })).toHaveAttribute(
      'href', '#/puzzles/category/opening-variation/Sicilian_Defense_Najdorf_Variation',
    )

    fireEvent.change(screen.getByLabelText('Order'), { target: { value: 'alphabetical' } })
    expect(await families()).toEqual(['Caro-Kann Defense 4,321', 'Sicilian Defense 9,000'])

    fireEvent.change(screen.getByLabelText('Filter openings'), { target: { value: 'gurgenidze' } })
    expect(screen.getByText('1 family matches.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Najdorf Variation' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Gurgenidze/ })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Filter openings'), { target: { value: 'zz' } })
    expect(screen.getByText('No openings match.')).toBeInTheDocument()
  })

  it('adds an opening and a variation to My Openings from the list', async () => {
    let cards: { variations: object[] }[] = []
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
      if (requestUrl(input) !== '/api/openings/cards') return response({ categories: categories() })
      if (init?.method !== 'PUT') return response({ cards })
      cards = (JSON.parse(init.body as string) as { cards: typeof cards }).cards
      return response({ cards: cards.map((card) => ({ ...card, line: [], variations: card.variations.map((entry) => ({ ...entry, line: [] })) })) })
    })))
    renderWithRouter(<PuzzleTraining connectionState="connected" route={{ kind: 'openings' }} onSessionFailure={vi.fn()} />)

    const sicilian = await screen.findByRole('region', { name: /Sicilian Defense/ })
    fireEvent.click(within(sicilian).getByRole('button', { name: /Sicilian Defense/ }))
    fireEvent.click(await within(sicilian).findByRole('button', { name: 'Add Sicilian Defense to My Openings' }))
    fireEvent.click(within(sicilian).getByRole('button', { name: 'Add Najdorf Variation to My Openings' }))
    expect(within(sicilian).getAllByText('In My Openings')).toHaveLength(2)
    await waitFor(() => expect(cards).toEqual([{
      key: 'Sicilian_Defense', name: 'Sicilian Defense', side: null,
      variations: [{
        key: 'Sicilian_Defense_Najdorf_Variation',
        name: categories().find((entry) => entry.key === 'Sicilian_Defense_Najdorf_Variation')?.name,
      }], studies: [], repertoires: [],
    }]))
  })

  it('offers a retry when categories cannot load and reports a revoked session', async () => {
    const onSessionFailure = vi.fn()
    vi.stubGlobal('fetch', vi.fn(() => settle(() => new Response('{}', { status: 401 }))))
    renderWithRouter(<PuzzleTraining connectionState="connected" route={{ kind: 'themes' }} onSessionFailure={onSessionFailure} />)
    expect(await screen.findByText(/categories could not be loaded/)).toBeInTheDocument()
    expect(onSessionFailure).toHaveBeenCalledWith('not_connected')
  })

  it('plays a Random puzzle with a Wrong Move, an opponent reply, and a classified completion', async () => {
    const requests: string[] = []
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
      const url = requestUrl(input)
      requests.push(`${init?.method ?? 'GET'} ${url} ${requestBody(init)}`.trim())
      if (url.endsWith('/categories')) return response({ categories: categories() })
      if (url.endsWith('/random/attempts')) return response(attempt(), 201)
      if (url.endsWith('/attempts/7/moves')) {
        const move = (JSON.parse(requestBody(init)) as { move: string }).move
        if (move === 'a6b7') return response({ outcome: 'wrong', opponentReply: null, wrongMoves: 1, completion: null })
        if (move === 'b2g7') return response({ outcome: 'correct', opponentReply: 'g8g7', wrongMoves: 1, completion: null })
        if (move === 'g2f3') {
          return response({ outcome: 'solved', opponentReply: null, wrongMoves: 1, completion: completion() })
        }
      }
      throw new Error(`Unexpected request: ${url}`)
    })))
    renderWithRouter(<PuzzleTraining connectionState="connected" route={{ kind: 'random' }} onSessionFailure={vi.fn()} />)

    expect(screen.getByRole('heading', { name: 'Random puzzle' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Loading a puzzle…' })).toBeInTheDocument()
    // They stay in place while a puzzle loads.
    expect(screen.getByRole('region', { name: 'Questions before you move' })).toBeInTheDocument()

    expect(await screen.findByRole('heading', { name: 'White to move' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('heading', { name: 'White to move' })).toHaveFocus())
    expect(screen.getByText('New puzzle')).toBeInTheDocument()
    expect(screen.getByText('30 s')).toBeInTheDocument()

    play('a6', 'b7')
    expect(await screen.findByText(/Not the solution: a6 to b7/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'a6, white bishop' })).toBeInTheDocument()

    play('b2', 'g7')
    expect(await screen.findByRole('button', { name: 'g7, black king' })).toBeInTheDocument()
    expect(screen.getByText(/Your opponent replied/)).toBeInTheDocument()

    play('g2', 'f3')
    expect(await screen.findByText('Placed in Wrong Moves.')).toBeInTheDocument()
    expect(screen.getByText('4.2 s of 30 s')).toBeInTheDocument()
    // The player moves focus to the result in an effect after it renders.
    await waitFor(() => expect(screen.getByText('Placed in Wrong Moves.').closest('[tabindex="-1"]')).toHaveFocus())
    expect(screen.getByText('Themes: Fork, short')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open the source game on Lichess' })).toHaveAttribute(
      'rel', 'noreferrer',
    )
    expect(screen.getByRole('button', { name: 'Next puzzle' })).toBeEnabled()
    expect(requests).toContain('POST /api/training/puzzles/attempts/7/moves {"move":"b2g7"}')
    expect(requests.filter((request) => request.includes('/random/attempts'))).toHaveLength(1)

    // The solved board stays open for local exploration; nothing more is sent.
    const sent = requests.length
    fireEvent.click(screen.getByRole('button', { name: 'g7, black king' }))
    fireEvent.click(screen.getByRole('button', { name: 'g6, empty' }))
    expect(await screen.findByRole('button', { name: 'g6, black king' })).toBeInTheDocument()
    expect(requests).toHaveLength(sent)
  })

  it('highlights the hint square and plays out Show solution as Hard to Solve', async () => {
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)
      if (url.endsWith('/categories')) return response({ categories: categories() })
      if (url.endsWith('/categories/theme/fork/attempts')) return response(attempt('retiring'), 201)
      if (url.endsWith('/attempts/7/hint')) return response({ fromSquare: 'b2' })
      if (url.endsWith('/attempts/7/reveal')) {
        return response({
          remainingMoves: ['b2g7', 'g8g7', 'g2f3'],
          completion: completion({ previousList: 'retiring', list: 'hard_to_solve', wrongMoves: 0, hintUsed: true }),
        })
      }
      throw new Error(`Unexpected request: ${url}`)
    })))
    renderWithRouter(
      <PuzzleTraining
        connectionState="connected"
        route={{ kind: 'category', category: 'theme', key: 'fork' }}
        onSessionFailure={vi.fn()}
      />,
    )
    expect(await screen.findByRole('heading', { name: 'Fork' })).toBeInTheDocument()
    expect(await screen.findByText('Retiring')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Hint' }))
    expect(await screen.findByRole('button', { name: 'b2, white queen, hint: move this piece' }))
      .toHaveAttribute('data-hint', 'true')
    expect(screen.getByRole('button', { name: 'Hint shown on the board' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Show solution' }))
    expect(await screen.findByText('Moved from Retiring to Hard to Solve.')).toBeInTheDocument()
    expect(screen.getByText('4.2 s, solution shown')).toBeInTheDocument()
    // The board shows the revealed line in the same render as the result, without a lagging effect.
    expect(screen.getByRole('button', { name: 'f3, white pawn' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'g7, black king' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next in Fork' })).toBeEnabled()
  })

  it('explains an exhausted pool and an attempt that ended elsewhere', async () => {
    let started = false
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)
      if (url.endsWith('/categories')) return response({ categories: categories() })
      if (url.endsWith('/random/attempts')) {
        if (!started) {
          started = true
          return response({ error: 'no_puzzle_available' }, 404)
        }
        return response(attempt(), 201)
      }
      if (url.endsWith('/attempts/7/hint')) return response({ error: 'attempt_finished' }, 409)
      throw new Error(`Unexpected request: ${url}`)
    })))
    renderWithRouter(<PuzzleTraining connectionState="connected" route={{ kind: 'random' }} onSessionFailure={vi.fn()} />)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'every stored puzzle is already in one of your Training Lists, or the library is empty',
    )

    fireEvent.click(screen.getByRole('button', { name: 'Try another puzzle' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Hint' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('This attempt has ended')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Try another puzzle' })).toHaveFocus())
  })

  it('starts exactly one attempt when a puzzle route opens, even under StrictMode', async () => {
    const starts: string[] = []
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)
      if (url.endsWith('/categories')) return response({ categories: categories() })
      if (url.endsWith('/random/attempts')) {
        starts.push(url)
        return response(attempt(), 201)
      }
      throw new Error(`Unexpected request: ${url}`)
    })))
    renderWithRouter(
      <StrictMode>
        <PuzzleTraining connectionState="connected" route={{ kind: 'random' }} onSessionFailure={vi.fn()} />
      </StrictMode>,
    )
    expect(await screen.findByRole('heading', { name: 'White to move' })).toBeInTheDocument()
    expect(starts).toHaveLength(1)
  })

  it('never rounds a time under the limit up to the limit', async () => {
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)
      if (url.endsWith('/categories')) return response({ categories: categories() })
      if (url.endsWith('/random/attempts')) return response(attempt(), 201)
      if (url.endsWith('/attempts/7/reveal')) {
        return response({ remainingMoves: ['b2g7', 'g8g7', 'g2f3'], completion: completion({ elapsedMillis: 10_960 }) })
      }
      throw new Error(`Unexpected request: ${url}`)
    })))
    renderWithRouter(<PuzzleTraining connectionState="connected" route={{ kind: 'random' }} onSessionFailure={vi.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Show solution' }))
    expect(await screen.findByText('10.9 s, solution shown')).toBeInTheDocument()
  })

  it('rejects a move result whose outcome and fields disagree', async () => {
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)
      if (url.endsWith('/categories')) return response({ categories: categories() })
      if (url.endsWith('/random/attempts')) return response(attempt(), 201)
      if (url.endsWith('/attempts/7/moves')) {
        return response({ outcome: 'correct', opponentReply: null, wrongMoves: 0, completion: null })
      }
      throw new Error(`Unexpected request: ${url}`)
    })))
    renderWithRouter(<PuzzleTraining connectionState="connected" route={{ kind: 'random' }} onSessionFailure={vi.fn()} />)
    await screen.findByRole('heading', { name: 'White to move' })
    play('b2', 'g7')
    expect(await screen.findByRole('alert')).toHaveTextContent('That action could not be completed')
    expect(await screen.findByRole('button', { name: 'b2, white queen' })).toBeInTheDocument()
  })

  it('shows each Training List with its size, rule, and a Practice Session link', async () => {
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)
      if (url.endsWith('/categories')) return response({ categories: categories() })
      if (url.endsWith('/repetition')) return response({ lists: listCounts() })
      throw new Error(`Unexpected request: ${url}`)
    })))
    renderWithRouter(<PuzzleTraining connectionState="connected" route={{ kind: 'repetition' }} onSessionFailure={vi.fn()} />)

    expect(await screen.findByRole('link', { name: 'Practice Hard to Solve' }))
      .toHaveAttribute('href', '#/puzzles/repetition/hard-to-solve')
    expect(screen.getByRole('heading', { name: 'Worth Repeating 1,250' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Practice Worth Repeating' }))
      .toHaveAttribute('href', '#/puzzles/repetition/worth-repeating')
    const wrongMoves = screen.getByRole('region', { name: 'Wrong Moves 0' })
    expect(within(wrongMoves).queryByRole('link')).not.toBeInTheDocument()
    expect(within(wrongMoves).getByText('No puzzles in this list yet.')).toBeInTheDocument()
    expect(screen.getByText(/Five clean solutions within the fast-solve limit move a puzzle to Mastered/))
      .toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Browse Mastered' })).toHaveAttribute('href', '#/puzzles/repetition/mastered')
  })

  it('runs a Practice Session through every puzzle once and then starts a new round by itself', async () => {
    const requests: string[] = []
    let sessions = 0
    let presented = 0
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
      const url = requestUrl(input)
      requests.push(`${init?.method ?? 'GET'} ${url}`)
      if (url.endsWith('/categories')) return response({ categories: categories() })
      if (url.endsWith('/repetition/worth_repeating/sessions')) {
        sessions += 1
        presented = 0
        return response({ sessionId: sessions, list: 'worth_repeating', total: 2 }, 201)
      }
      if (url.endsWith(`/sessions/${sessions}/attempts`)) {
        presented += 1
        if (presented > 2) return response({ error: 'session_complete' }, 409)
        return response({ attempt: attempt('worth_repeating'), position: presented, total: 2 }, 201)
      }
      if (url.endsWith('/attempts/7/reveal')) {
        return response({
          remainingMoves: ['b2g7', 'g8g7', 'g2f3'],
          completion: completion({ previousList: 'worth_repeating', list: 'hard_to_solve', wrongMoves: 0, hintUsed: true }),
        })
      }
      throw new Error(`Unexpected request: ${url}`)
    })))
    renderWithRouter(
      <PuzzleTraining
        connectionState="connected"
        route={{ kind: 'session', list: 'worth_repeating' }}
        onSessionFailure={vi.fn()}
      />,
    )

    expect(screen.getByRole('heading', { name: 'Worth Repeating' })).toBeInTheDocument()
    expect(await screen.findByText('1 of 2')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '← Repetition' })).toHaveAttribute('href', '#/puzzles/repetition')
    fireEvent.click(screen.getByRole('button', { name: 'Show solution' }))
    expect(await screen.findByText('Moved from Worth Repeating to Hard to Solve.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Next puzzle' }))
    expect(await screen.findByText('2 of 2')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show solution' }))
    expect(requests.filter((request) => request.endsWith('/sessions'))).toHaveLength(1)
    fireEvent.click(await screen.findByRole('button', { name: 'Next puzzle' }))

    // The finished round is followed straight away by a reshuffled one, without leaving the board.
    expect(await screen.findByText('Round 2 · 1 of 2')).toBeInTheDocument()
    expect(screen.getByText(/Round 2 has started/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'White to move' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(requests.filter((request) => request.endsWith('/sessions'))).toEqual([
      'POST /api/training/puzzles/repetition/worth_repeating/sessions',
      'POST /api/training/puzzles/repetition/worth_repeating/sessions',
    ])
    expect(requests).toContain('POST /api/training/puzzles/sessions/2/attempts')
  })

  it('explains an empty list and a session replaced by a newer one', async () => {
    let replaced = false
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)
      if (url.endsWith('/categories')) return response({ categories: categories() })
      if (url.endsWith('/repetition/retiring/sessions')) {
        return replaced
          ? response({ sessionId: 9, list: 'retiring', total: 1 }, 201)
          : response({ error: 'no_puzzle_available' }, 404)
      }
      if (url.endsWith('/sessions/9/attempts')) return response({ error: 'session_not_found' }, 404)
      throw new Error(`Unexpected request: ${url}`)
    })))
    renderWithRouter(
      <PuzzleTraining connectionState="connected" route={{ kind: 'session', list: 'retiring' }} onSessionFailure={vi.fn()} />,
    )
    expect(await screen.findByRole('alert')).toHaveTextContent('Retiring has no puzzles right now.')

    replaced = true
    fireEvent.click(screen.getByRole('button', { name: 'Start a new session' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('another Practice Session was started')
    expect(screen.getByRole('button', { name: 'Start a new session' })).toBeInTheDocument()
  })

  it('groups Mastered puzzles by theme and opening, linking to practice', async () => {
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)
      if (url.endsWith('/categories')) return response({ categories: categories() })
      if (url.endsWith('/repetition/mastered')) {
        return response({
          total: 4,
          categories: [
            { kind: 'theme', key: 'fork', name: 'Fork', group: 'Motifs', parentKey: null, puzzles: 3 },
            { kind: 'theme', key: 'endgame', name: 'Endgame', group: 'Phases', parentKey: null, puzzles: 4 },
            { kind: 'theme', key: 'mix', name: 'Healthy mix', group: 'Recommended', parentKey: null, puzzles: 4 },
            { kind: 'opening-family', key: 'Sicilian_Defense', name: 'Sicilian Defense', group: 'Openings', parentKey: null, puzzles: 2 },
            {
              kind: 'opening-variation',
              key: 'Sicilian_Defense_Accelerated_Dragon_Gurgenidze_Variation',
              name: LONG_OPENING,
              group: 'Openings',
              parentKey: 'Sicilian_Defense',
              puzzles: 1,
            },
          ],
        })
      }
      throw new Error(`Unexpected request: ${url}`)
    })))
    renderWithRouter(<PuzzleTraining connectionState="connected" route={{ kind: 'mastered' }} onSessionFailure={vi.fn()} />)

    expect(await screen.findByText('4 Mastered puzzles.')).toBeInTheDocument()
    const themes = within(screen.getByRole('region', { name: 'By theme' })).getAllByRole('link')
    expect(themes.map((link) => link.textContent)).toEqual(['Endgame 4', 'Fork 3'])
    expect(themes[1]).toHaveAttribute('href', '#/puzzles/repetition/mastered/theme/fork')
    const openings = within(screen.getByRole('region', { name: 'By opening' }))
    expect(openings.getByRole('link', { name: 'Sicilian Defense' }))
      .toHaveAttribute('href', '#/puzzles/repetition/mastered/opening-family/Sicilian_Defense')
    expect(openings.getByRole('link', { name: 'Accelerated Dragon, Maróczy Bind, Gurgenidze Variation' }))
      .toHaveAttribute('href', '#/puzzles/repetition/mastered/opening-variation/Sicilian_Defense_Accelerated_Dragon_Gurgenidze_Variation')
    expect(screen.getByText(/never\s+changes Mastered status/)).toBeInTheDocument()
  })

  it('says when no puzzle is Mastered yet', async () => {
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)
      if (url.endsWith('/categories')) return response({ categories: categories() })
      if (url.endsWith('/repetition/mastered')) return response({ total: 0, categories: [] })
      throw new Error(`Unexpected request: ${url}`)
    })))
    renderWithRouter(<PuzzleTraining connectionState="connected" route={{ kind: 'mastered' }} onSessionFailure={vi.fn()} />)
    expect(await screen.findByText(/No Mastered puzzles yet/)).toBeInTheDocument()
  })

  it('practices a Mastered category without changing its status', async () => {
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => settle(() => {
      const url = requestUrl(input)
      if (url.endsWith('/categories')) return response({ categories: categories() })
      if (url.endsWith('/repetition/mastered/theme/fork/sessions')) {
        return response({ sessionId: 3, list: 'mastered', total: 1 }, 201)
      }
      if (url.endsWith('/sessions/3/attempts')) {
        return response({ attempt: attempt('mastered'), position: 1, total: 1 }, 201)
      }
      if (url.endsWith('/attempts/7/hint')) return response({ fromSquare: 'b2' })
      if (url.endsWith('/attempts/7/reveal')) {
        return response({
          remainingMoves: ['b2g7', 'g8g7', 'g2f3'],
          completion: completion({ previousList: 'mastered', list: 'mastered', wrongMoves: 0, hintUsed: true }),
        })
      }
      throw new Error(`Unexpected request: ${url}`)
    })))
    renderWithRouter(
      <PuzzleTraining
        connectionState="connected"
        route={{ kind: 'mastered-practice', category: 'theme', key: 'fork' }}
        onSessionFailure={vi.fn()}
      />,
    )
    expect(await screen.findByRole('heading', { name: 'Fork' })).toBeInTheDocument()
    expect(await screen.findByText('1 of 1')).toBeInTheDocument()
    expect(screen.getByText(/Practice only: a hint or Show solution does not change Mastered status/)).toBeInTheDocument()
    expect(screen.queryByText(/places this puzzle in Hard to Solve/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Hint' }))
    expect(await screen.findByText(/the puzzle stays Mastered/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show solution' }))
    expect(await screen.findByText('Practice only: stays Mastered.')).toBeInTheDocument()
    expect(screen.queryByText(/Progress in/)).not.toBeInTheDocument()
  })
})

function play(from: string, to: string) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${from}, white`) }))
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${to},`) }))
}

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function categories() {
  return [
    { kind: 'theme', key: 'endgame', name: 'Endgame', group: 'Phases', parentKey: null, puzzles: 3_000 },
    { kind: 'theme', key: 'opening', name: 'Opening', group: 'Phases', parentKey: null, puzzles: 300 },
    { kind: 'theme', key: 'fork', name: 'Fork', group: 'Motifs', parentKey: null, puzzles: 1_234_567 },
    { kind: 'theme', key: 'mate', name: 'Checkmate', group: 'Mates', parentKey: null, puzzles: 900 },
    { kind: 'theme', key: 'mateIn1', name: 'Mate in 1', group: 'Mates', parentKey: null, puzzles: 500 },
    { kind: 'theme', key: 'mix', name: 'Healthy mix', group: 'Recommended', parentKey: null, puzzles: 9 },
    { kind: 'opening-family', key: 'Caro-Kann_Defense', name: 'Caro-Kann Defense', group: 'Openings', parentKey: null, puzzles: 4_321 },
    { kind: 'opening-family', key: 'Sicilian_Defense', name: 'Sicilian Defense', group: 'Openings', parentKey: null, puzzles: 9_000 },
    {
      kind: 'opening-variation',
      key: 'Sicilian_Defense_Accelerated_Dragon_Gurgenidze_Variation',
      name: LONG_OPENING,
      group: 'Openings',
      parentKey: 'Sicilian_Defense',
      puzzles: 12,
    },
    {
      kind: 'opening-variation',
      key: 'Sicilian_Defense_Najdorf_Variation',
      name: 'Sicilian Defense Najdorf Variation',
      group: 'Openings',
      parentKey: 'Sicilian_Defense',
      puzzles: 700,
    },
  ]
}

function listCounts() {
  return [
    { list: 'hard_to_solve', puzzles: 3 },
    { list: 'wrong_moves', puzzles: 0 },
    { list: 'worth_repeating', puzzles: 1_250 },
    { list: 'retiring', puzzles: 7 },
    { list: 'mastered', puzzles: 4 },
  ]
}

function attempt(currentList: string | null = null) {
  return {
    attemptId: 7,
    puzzleId: 42,
    externalId: 'lDWH9',
    positionFen: FEN,
    setupMove: 'g3f3',
    rating: 1536,
    ownerMoves: 2,
    fastSolveLimitMillis: 30_000,
    currentList,
  }
}

function completion(overrides: Record<string, unknown> = {}) {
  return {
    previousList: null,
    list: 'wrong_moves',
    successes: 0,
    strikes: 0,
    wrongMoves: 1,
    hintUsed: false,
    elapsedMillis: 4_200,
    fastSolveLimitMillis: 30_000,
    gameUrl: 'https://lichess.org/game/OHeXKNku/black#52',
    themes: ['fork', 'short'],
    ...overrides,
  }
}
