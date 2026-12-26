import { act, fireEvent, screen, waitFor, within, renderWithRouter } from '../../test/render'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BUSY_RETRY_MILLIS, Playthrough } from './Playthrough'
import { requestBody, requestUrl, settle } from '../../test/fetchStub'

const BF4 = 'rnbqkbnr/ppp1pppp/8/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR b KQkq - 1 2'
const NF6 = { uci: 'g8f6', san: 'Nf6', fen: 'rnbqkb1r/ppp1pppp/5n2/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR w KQkq - 2 3' }
const E3 = { uci: 'e2e3', san: 'e3', fen: 'rnbqkb1r/ppp1pppp/5n2/3p4/3P1B2/4P3/PPP2PPP/RN1QKBNR b KQkq - 0 3' }
const C5 = { uci: 'c7c5', san: 'c5', fen: 'rnbqkbnr/pp2pppp/8/2pp4/3P1B2/8/PPP1PPPP/RN1QKBNR w KQkq - 0 3' }
const DXC5 = { uci: 'd4c5', san: 'dxc5', fen: 'rnbqkbnr/pp2pppp/8/2Pp4/5B2/8/PPP1PPPP/RN1QKBNR b KQkq - 0 3' }

type Handler = (url: string, body: Record<string, unknown>) => Response | undefined

function stub(handler: Handler) {
  const requests: Record<string, unknown>[] = []
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
    const url = requestUrl(input)
    const body = JSON.parse(requestBody(init, '{}')) as Record<string, unknown>
    requests.push({ url, ...body })
    const result = handler(url, body)
    if (result === undefined) throw new Error(`Unexpected request: ${url}`)
    return result
  })))
  return requests
}

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

/** The Game Review's finding for a move from BF4, as the server sends it. */
function review(uci: string, san: string, extra: Record<string, unknown> = {}) {
  return {
    ply: 4, san, uci, fenBefore: BF4, phase: 'opening', pass: 'quick', label: 'none', mateEvent: 'none',
    playedBest: uci === 'g8f6', bestMove: 'g8f6', bestMoveSan: 'Nf6', expectedBefore: 1000, expectedAfter: 1000, loss: 0,
    afterTerminal: 'none',
    before: [{ move: 'g8f6', moveSan: 'Nf6', cp: 20, mate: null, win: 100, draw: 800, loss: 100,
      pv: ['g8f6', 'e2e3'], pvSan: ['Nf6', 'e3'] }],
    after: [], tactics: [], positional: null, onlyMove: null, ...extra,
  }
}

function judgement(extra: Record<string, unknown> = {}) {
  return {
    playedBest: true, label: 'none', mateEvent: 'none', lossPercentagePoints: 0,
    whiteExpectedBefore: 1000, whiteExpectedAfter: 1000,
    scoreBefore: { centipawns: -20, mate: null }, bestLine: [NF6, E3],
    scoreAfter: { centipawns: 20, mate: null }, answerLine: [E3], ending: 'none', review: review('g8f6', 'Nf6'), ...extra,
  }
}

const NONE = { ending: 'none', evaluation: null }
const NF6_PLAYED = {
  move: NF6, judgement: judgement(),
  reply: { ...E3, source: 'masters', games: 40, ending: 'none', evaluation: { whiteExpected: 1200, centipawns: 45, mate: null } },
  theory: true, lichessFailed: false,
}
const C5_PLAYED = {
  move: C5,
  judgement: judgement({
    playedBest: false, label: 'mistake', lossPercentagePoints: 20, whiteExpectedAfter: 1400,
    scoreAfter: { centipawns: 80, mate: null }, answerLine: [DXC5],
    review: review('c7c5', 'c5', {
      label: 'mistake', expectedAfter: 600, loss: 400,
      after: [{ move: 'd4c5', moveSan: 'dxc5', cp: 80, mate: null, win: 400, draw: 600, loss: 0,
        pv: ['d4c5', 'e7e6'], pvSan: ['dxc5', 'e6'] }],
      tactics: [{ theme: 'hanging_piece', kind: 'allowed', piece: 'pawn', square: 'c5', targets: [], lineIndex: null }],
    }),
  }),
  reply: { ...DXC5, source: 'stockfish', games: null, ...NONE }, theory: false, lichessFailed: false,
}

function playMove(from: string, to: string) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${from}, `) }))
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${to}, `) }))
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Playthrough', () => {
  it('judges the owner\'s move and plays the Masters reply', async () => {
    const requests = stub((url) => url === '/api/study/playthrough/move' ? response(NF6_PLAYED) : undefined)
    renderWithRouter(<Playthrough startFen={BF4} title="London System" ownerSide="black" onExit={vi.fn()} onSessionFailure={vi.fn()} />)

    expect(screen.getByRole('group', { name: /Playthrough board: start position: Black to move: You play Black/ })).toBeInTheDocument()
    playMove('g8', 'f6')

    expect(await screen.findByText(/2… Nf6 was Stockfish's choice/)).toBeInTheDocument()
    expect(screen.getByText(/The other side played 3. e3, the most played Masters move here \(40 games\)/)).toBeInTheDocument()
    expect(requests).toEqual([{ url: '/api/study/playthrough/move', fen: BF4, move: 'g8f6', depth: 'quick', theory: true }])
    expect(screen.getByRole('group', { name: /after 3. e3: Black to move/ })).toBeInTheDocument()
    // The bar follows the other side's move: its own evaluation, not the one before it.
    expect(screen.getByRole('img', { name: 'Evaluation bar: +0.5 for White, White\'s expected score 60 percent.' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '2… Nf6' }))
    expect(screen.getByRole('img', { name: 'Evaluation bar: +0.2 for White, White\'s expected score 50 percent.' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Last position' }))
    const moves = screen.getByRole('heading', { name: 'Moves' }).nextElementSibling as HTMLElement
    expect(within(moves).getAllByRole('button').map((button) => button.textContent)).toEqual(['2… Nf6', '3. e3'])
    expect(screen.getByText('This line is still in Masters theory.')).toBeInTheDocument()
  })

  it('looks up the studies at the position only once their fold is opened', async () => {
    const urls: string[] = []
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => {
      urls.push(decodeURIComponent(requestUrl(input).replace(/\+/g, ' ')))
      return Promise.resolve(response({ matches: [], chapterCount: 0 }))
    }))
    renderWithRouter(<Playthrough startFen={BF4} title="London System" ownerSide="black" onExit={vi.fn()} onSessionFailure={vi.fn()} />)

    const panel = screen.getByRole('region', { name: 'Studies at this position' })
    const fold = panel.querySelector('details')!
    expect(fold.open).toBe(false)
    expect(urls).toEqual([])

    fold.open = true
    fireEvent(fold, new Event('toggle'))
    expect(await within(panel).findByText(/None of your studies reaches this position/)).toBeInTheDocument()
    expect(urls).toEqual([`/api/study/sources/at?fen=${BF4}`])
  })

  it('shows the better move for a mistake, and takes it back or keeps it', async () => {
    const requests = stub((_url, body) => body.move === 'c7c5' ? response(C5_PLAYED) : body.move === 'g8f6' ? response(NF6_PLAYED) : undefined)
    renderWithRouter(<Playthrough startFen={BF4} title="London System" ownerSide="black" onExit={vi.fn()} onSessionFailure={vi.fn()} />)

    playMove('c7', 'c5')
    expect(await screen.findByText(/2… c5: It lost 20 percentage points of expected score/)).toBeInTheDocument()
    expect(screen.getByText(/Stockfish preferred/)).toHaveTextContent('Stockfish preferred 2… Nf6, shown with an arrow.')
    expect(screen.getByTestId('best-move-arrow')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: /after 2… c5: White to move/ })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /White's expected score 70 percent/ })).toBeInTheDocument()
    // The Game Review's coach card explains the move from the same searches.
    const coach = screen.getByRole('region', { name: 'Coach' })
    expect(within(coach).getByText(/2… c5 lowered your expected score from 50% to 30%/)).toBeInTheDocument()
    expect(within(coach).getByText(/left your pawn on c5 undefended, and dxc5 takes it/)).toBeInTheDocument()
    fireEvent.click(within(coach).getByRole('button', { name: 'What should I train?' }))
    expect(within(coach).getByText(/Hanging piece puzzles/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Keep my move' }))
    expect(screen.getByText(/The other side played 3. dxc5, Stockfish's best move. Theory ended here./)).toBeInTheDocument()
    expect(screen.queryByTestId('best-move-arrow')).not.toBeInTheDocument()
    expect(screen.getByText('Mistake')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '2… c5' }))
    fireEvent.click(screen.getByRole('button', { name: 'Take back and play it' }))
    expect(await screen.findByText(/2… Nf6 was Stockfish's choice/)).toBeInTheDocument()
    expect(requests.map((request) => request.move)).toEqual(['c7c5', 'g8f6'])

    // Both branches are kept.
    fireEvent.click(screen.getByRole('button', { name: 'First position' }))
    const others = screen.getByRole('heading', { name: 'Other moves from here' }).nextElementSibling as HTMLElement
    expect(within(others).getByRole('button', { name: '2… c5' })).toBeInTheDocument()
  })

  it('lets the other side move first and uses the deep depth when chosen', async () => {
    const requests = stub((url) => url === '/api/study/playthrough/reply'
      ? response({ reply: { ...NF6, source: 'masters', games: 300, ...NONE }, theory: true, lichessFailed: false })
      : url === '/api/study/playthrough/move' ? response({ ...NF6_PLAYED, move: E3, reply: { ...C5, source: 'masters', games: 5, ...NONE } }) : undefined)
    renderWithRouter(<Playthrough startFen={BF4} title="London System" ownerSide="white" onExit={vi.fn()} onSessionFailure={vi.fn()} />)

    expect(screen.getByRole('status')).toHaveTextContent('Waiting for the other side to move…')
    expect(await screen.findByText(/The other side played 2… Nf6, the most played Masters move here \(300 games\)/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('radio', { name: /Deep/ }))
    playMove('e2', 'e3')
    await waitFor(() => expect(requests).toHaveLength(2))
    // The other side's move into the position goes along for the tactic rules.
    expect(requests[1]).toEqual({ url: '/api/study/playthrough/move', fen: NF6.fen, move: 'e2e3', depth: 'deep', theory: true,
      previous: { fen: BF4, move: 'g8f6' } })
  })

  it('names an engine problem and tries the move again', async () => {
    let calls = 0
    stub(() => {
      calls++
      return calls === 1 ? response({ error: 'engine_unavailable' }, 503) : response(NF6_PLAYED)
    })
    renderWithRouter(<Playthrough startFen={BF4} title="London System" ownerSide="black" onExit={vi.fn()} onSessionFailure={vi.fn()} />)

    playMove('g8', 'f6')
    expect(await screen.findByRole('alert')).toHaveTextContent('Stockfish could not be started.')
    expect(screen.getByRole('group', { name: /start position/ })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText(/2… Nf6 was Stockfish's choice/)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('says when Lichess could not answer and when the game ended', async () => {
    stub((_url, body) => body.move === 'g8f6'
      ? response({ ...NF6_PLAYED, reply: { ...E3, source: 'stockfish', games: null, ...NONE }, lichessFailed: true })
      : undefined)
    const onExit = vi.fn()
    renderWithRouter(<Playthrough startFen={BF4} title="London System" ownerSide="black" onExit={onExit} onSessionFailure={vi.fn()} />)

    playMove('g8', 'f6')
    expect(await screen.findByText(/Lichess could not be reached, so Stockfish moved instead/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'End playthrough' }))
    expect(onExit).toHaveBeenCalled()
  })

  it('waits while Stockfish is busy with a game analysis and plays the move when it is free', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      let calls = 0
      stub(() => {
        calls++
        return calls === 1 ? response({ error: 'engine_busy' }, 503) : response(NF6_PLAYED)
      })
      renderWithRouter(<Playthrough startFen={BF4} title="London System" ownerSide="black" onExit={vi.fn()} onSessionFailure={vi.fn()} />)

      playMove('g8', 'f6')
      expect(await screen.findByText(/Stockfish is busy with a game analysis, so it is waiting/)).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.getByRole('radio', { name: /Quick/ })).toBeDisabled()

      await act(() => vi.advanceTimersByTimeAsync(BUSY_RETRY_MILLIS))
      expect(await screen.findByText(/2… Nf6 was Stockfish's choice/)).toBeInTheDocument()
      expect(calls).toBe(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('stops waiting for a busy Stockfish on request', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      let calls = 0
      stub(() => {
        calls++
        return response({ error: 'engine_busy' }, 503)
      })
      renderWithRouter(<Playthrough startFen={BF4} title="London System" ownerSide="black" onExit={vi.fn()} onSessionFailure={vi.fn()} />)

      playMove('g8', 'f6')
      fireEvent.click(await screen.findByRole('button', { name: 'Stop waiting' }))
      await act(() => vi.advanceTimersByTimeAsync(BUSY_RETRY_MILLIS * 2))
      expect(calls).toBe(1)
      expect(screen.queryByText(/so it is waiting/)).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('says when the other side\'s reply ends the game', async () => {
    const mate = { uci: 'e2e3', san: 'e3', fen: E3.fen }
    stub(() => response({ ...NF6_PLAYED, reply: { ...mate, source: 'stockfish', games: null, ending: 'checkmate',
      evaluation: { whiteExpected: 2000, centipawns: null, mate: null } } }))
    renderWithRouter(<Playthrough startFen={BF4} title="London System" ownerSide="black" onExit={vi.fn()} onSessionFailure={vi.fn()} />)

    playMove('g8', 'f6')
    expect(await screen.findByText('Checkmate. The game is over.')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: /after 3. e3: checkmate/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^g8, / })).toBeDisabled()
    expect(screen.getByRole('img', { name: /Evaluation bar: 1-0 for White/ })).toBeInTheDocument()
  })

  it('offers taking back a weaker move that ended the game', async () => {
    stub(() => response({
      move: C5,
      judgement: judgement({ playedBest: false, label: 'blunder', mateEvent: 'missed_mate', lossPercentagePoints: 50,
        whiteExpectedAfter: 1000, scoreAfter: null, answerLine: [], ending: 'stalemate',
        review: review('c7c5', 'c5', { label: 'blunder', afterTerminal: 'stalemate' }) }),
      reply: null, theory: true, lichessFailed: false,
    }))
    renderWithRouter(<Playthrough startFen={BF4} title="London System" ownerSide="black" onExit={vi.fn()} onSessionFailure={vi.fn()} />)

    playMove('c7', 'c5')
    expect(await screen.findByText('Stalemate. The game is drawn.')).toBeInTheDocument()
    expect(screen.getByTestId('best-move-arrow')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Take back and play it' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Keep my move' })).not.toBeInTheDocument()
  })

  it('saves the line on the board to Games and saves changes to it', async () => {
    const requests = stub((url, body) => {
      if (url === '/api/study/playthrough/move') return response(body.move === 'g8f6' ? NF6_PLAYED : C5_PLAYED)
      if (url === '/api/playthroughs') return response({ id: 7 }, 201)
      if (url === '/api/playthroughs/7') return response({ id: 7 })
      return undefined
    })
    renderWithRouter(<Playthrough startFen={BF4} title="London System" ownerSide="black" onExit={vi.fn()} onSessionFailure={vi.fn()} />)

    expect(screen.getByRole('button', { name: 'Save to Games' })).toBeDisabled()
    playMove('g8', 'f6')
    await screen.findByText(/2… Nf6 was Stockfish's choice/)
    fireEvent.click(screen.getByRole('button', { name: 'Save to Games' }))
    expect(await screen.findByText(/This line is saved in/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Saved Playthroughs' })).toHaveAttribute('href', '#/games/playthroughs')
    const saved = requests.find((request) => request.url === '/api/playthroughs') as Record<string, unknown>
    expect(saved).toMatchObject({ title: 'London System', startFen: BF4, ownerSide: 'black' })
    const moves = saved.moves as Record<string, unknown>[]
    expect(moves.map((move) => `${String(move.by)} ${String(move.uci)}`)).toEqual(['owner g8f6', 'other e2e3'])
    // Engine lines are saved as moves only; the server rebuilds their notation.
    expect((moves[0].judgement as Record<string, unknown>).bestLine).toEqual(['g8f6', 'e2e3'])
    expect(moves[1].reply).toEqual({ source: 'masters', games: 40, evaluation: { whiteExpected: 1200, centipawns: 45, mate: null } })

    playMove('c7', 'c5')
    expect(await screen.findByText(/differs from the saved one/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText(/This line is saved in/)).toBeInTheDocument()
    expect(requests.at(-1)).toMatchObject({ url: '/api/playthroughs/7' })
  })

  it('says when Games already keeps the most playthroughs', async () => {
    stub((url) => url === '/api/study/playthrough/move' ? response(NF6_PLAYED)
      : url === '/api/playthroughs' ? response({ error: 'too_many_playthroughs' }, 409) : undefined)
    renderWithRouter(<Playthrough startFen={BF4} title={null} ownerSide="black" onExit={vi.fn()} onSessionFailure={vi.fn()} />)

    playMove('g8', 'f6')
    await screen.findByText(/2… Nf6 was Stockfish's choice/)
    fireEvent.click(screen.getByRole('button', { name: 'Save to Games' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Games already keeps 500 playthroughs.')
  })

  it('hands a lost session to the app', async () => {
    stub(() => response({ error: 'not_connected' }, 401))
    const onSessionFailure = vi.fn()
    renderWithRouter(<Playthrough startFen={BF4} title="London System" ownerSide="black" onExit={vi.fn()} onSessionFailure={onSessionFailure} />)

    playMove('g8', 'f6')
    await waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
