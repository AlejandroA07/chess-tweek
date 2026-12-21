import { cleanup, fireEvent, screen, within, renderWithRouter } from '../../test/render'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GUIDE_CARDS } from './guideCards'
import { START_FEN } from '../openings/openingExplorer'
import { GuideCardScreen, ThinkingGuideHome } from './ThinkingGuide'
import { requestBody, requestUrl, settle } from '../../test/fetchStub'

type Step = { uci: string; san: string; fen: string }
const NF3 = { uci: 'g1f3', san: 'Nf3', fen: 'rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq - 1 1' }
const NF6 = { uci: 'g8f6', san: 'Nf6', fen: 'rnbqkb1r/pppppppp/5n2/8/8/5N2/PPPPPPPP/RNBQKB1R w KQkq - 2 2' }
const G3 = { uci: 'g2g3', san: 'g3', fen: 'rnbqkb1r/pppppppp/5n2/8/8/5NP1/PPPPPP1P/RNBQKB1R b KQkq - 0 2' }
const G6 = { uci: 'g7g6', san: 'g6', fen: 'rnbqkb1r/pppppp1p/5np1/8/8/5NP1/PPPPPP1P/RNBQKB1R w KQkq - 0 3' }
const BG2 = { uci: 'f1g2', san: 'Bg2', fen: 'rnbqkb1r/pppppp1p/5np1/8/8/5NP1/PPPPPPBP/RNBQK2R b KQkq - 1 3' }
const BG7 = { uci: 'f8g7', san: 'Bg7', fen: 'rnbqk2r/ppppppbp/5np1/8/8/5NP1/PPPPPPBP/RNBQK2R w KQkq - 2 4' }
const CASTLE = { uci: 'e1g1', san: 'O-O', fen: 'rnbqk2r/ppppppbp/5np1/8/8/5NP1/PPPPPPBP/RNBQ1RK1 b kq - 3 4' }
const D6 = { uci: 'd7d6', san: 'd6', fen: 'rnbqk2r/ppp1ppbp/3p1np1/8/8/5NP1/PPPPPPBP/RNBQ1RK1 w kq - 0 5' }
const D4 = { uci: 'd2d4', san: 'd4', fen: 'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1' }
const D5 = { uci: 'd7d5', san: 'd5', fen: 'rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 2' }
const E4 = { uci: 'e2e4', san: 'e4', fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1' }

const KEPT = {
  id: 7, card: 'opening-readiness', side: 'white', cardStartPly: 0, fen: CASTLE.fen, keptAt: '2026-12-10T10:00:00Z',
  moves: [NF3, NF6, G3, G6, BG2, BG7, CASTLE],
}
/** A kept card 3 line ending where White's bishop can take Black's last knight. */
const ENDGAME = '8/8/4k3/8/8/3n4/2B5/4K3 w - - 0 60'
const BXD3 = { uci: 'c2d3', san: 'Bxd3', fen: '8/8/4k3/8/8/3B4/8/4K3 b - - 0 60' }
const KE5 = { uci: 'e6e5', san: 'Ke5', fen: '8/8/8/4k3/8/3B4/8/4K3 w - - 1 61' }
const KEPT_CALCULATION = {
  id: 9, card: 'calculation-and-plans', side: 'white', cardStartPly: 0, fen: ENDGAME, keptAt: '2026-12-10T11:00:00Z',
  moves: [{ uci: 'e2e4', san: 'e4', fen: ENDGAME }],
}

const FEN_BEFORE: Record<string, string> = {
  g1f3: START_FEN, g2g3: NF6.fen, f1g2: G6.fen, e1g1: BG7.fen, d2d4: START_FEN, c7c6: E4.fen, c2d3: ENDGAME,
}

function review(move: Step, best: Step, extra: Record<string, unknown> = {}) {
  return {
    ply: 1, san: move.san, uci: move.uci, fenBefore: FEN_BEFORE[move.uci], phase: 'opening', pass: 'quick', label: 'none',
    mateEvent: 'none', playedBest: move.uci === best.uci, bestMove: best.uci, bestMoveSan: best.san,
    expectedBefore: 1000, expectedAfter: 1000, loss: 0, afterTerminal: 'none',
    before: [{ move: best.uci, moveSan: best.san, cp: 20, mate: null, win: 100, draw: 800, loss: 100,
      pv: [best.uci], pvSan: [best.san] }],
    after: [], tactics: [], positional: null, onlyMove: null, ...extra,
  }
}

/** Stockfish's answer to the owner's {@code move}: judged, then answered with {@code reply}. */
function played(move: Step, reply: Step, best: Step = move, extra: Record<string, unknown> = {}) {
  return {
    move,
    judgement: {
      playedBest: move.uci === best.uci, label: 'none', mateEvent: 'none', lossPercentagePoints: 0,
      whiteExpectedBefore: 1000, whiteExpectedAfter: 1000,
      scoreBefore: { centipawns: 20, mate: null }, bestLine: [best],
      scoreAfter: { centipawns: 20, mate: null }, answerLine: [reply], ending: 'none', review: review(move, best), ...extra,
    },
    reply: { ...reply, source: 'stockfish', games: null, ending: 'none', evaluation: { whiteExpected: 1000, centipawns: 20, mate: null } },
    theory: false,
    lichessFailed: false,
  }
}

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const NO_CONTENT = Symbol('no content')

function stub(answers: Record<string, unknown>) {
  const requests: Record<string, unknown>[] = []
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
    const body = JSON.parse(requestBody(init, '{}')) as Record<string, unknown>
    requests.push({ url: requestUrl(input), ...body })
    const url = requestUrl(input)
    const key = url === '/api/study/playthrough/reply' ? 'reply'
      : url === '/api/training/thinking-guide/counts' ? 'counts'
        : url.startsWith('/api/training/thinking-guide/lines?') ? 'lines'
          : url === '/api/training/thinking-guide/lines' ? 'keep'
            : url.startsWith('/api/training/thinking-guide/lines/') ? 'remove'
              : String(body.move)
    if (!(key in answers)) throw new Error(`Unexpected request: ${key}`)
    return answers[key] === NO_CONTENT ? new Response(null, { status: 204 }) : response(answers[key])
  })))
  return requests
}

function playMove(from: string, to: string) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${from}, `) }))
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${to}, `) }))
}

const OPENING_READINESS = GUIDE_CARDS[0]

function renderCard(card = OPENING_READINESS, connectionState: 'connected' | 'disconnected' = 'connected') {
  renderWithRouter(<GuideCardScreen card={card} connectionState={connectionState} onSessionFailure={vi.fn()} />)
}

afterEach(() => vi.unstubAllGlobals())

describe('Thinking Guide', () => {
  it('lists the four cards in order, each opening its own screen, with what is kept from each', async () => {
    const requests = stub({ counts: { counts: { 'opening-readiness': 2, 'active-middlegame': 1, 'calculation-and-plans': 0 } } })
    renderWithRouter(<ThinkingGuideHome connectionState="connected" onSessionFailure={vi.fn()} />)
    const cards = within(screen.getByRole('list', { name: 'Thinking Guide cards' })).getAllByRole('listitem')
    expect(cards.map((card) => within(card).getByRole('link').getAttribute('href'))).toEqual([
      '#/training/thinking-guide/opening-readiness',
      '#/training/thinking-guide/active-middlegame',
      '#/training/thinking-guide/calculation-and-plans',
      '#/training/thinking-guide/conversion-and-endgame',
    ])
    expect(await within(cards[0]).findByText('2 lines kept')).toBeInTheDocument()
    expect(within(cards[1]).getByText('2 lines to continue · 1 kept')).toBeInTheDocument()
    expect(within(cards[2]).getByText('1 line to continue · 0 kept')).toBeInTheDocument()
    expect(within(cards[3]).getByText('Keep a line from Calculation, Attack and Defense, and Plans to start')).toBeInTheDocument()
    expect(requests).toEqual([{ url: '/api/training/thinking-guide/counts' }])
  })

  it('says how to start each card while nothing is kept', async () => {
    stub({ counts: { counts: {} } })
    renderWithRouter(<ThinkingGuideHome connectionState="connected" onSessionFailure={vi.fn()} />)
    const cards = within(screen.getByRole('list', { name: 'Thinking Guide cards' })).getAllByRole('listitem')
    expect(await within(cards[0]).findByText('Play until you castle, within 10 moves')).toBeInTheDocument()
    expect(within(cards[1]).getByText('Keep a line from Opening Readiness to start')).toBeInTheDocument()
  })

  it('shows the title and guidance on the left and every question on the right, always', () => {
    vi.stubGlobal('fetch', vi.fn())
    renderCard()
    expect(screen.getByRole('heading', { level: 2, name: 'Opening Readiness' })).toBeInTheDocument()
    expect(screen.getByText(/Finish the opening's jobs first/)).toBeInTheDocument()
    const questions = screen.getByRole('region', { name: 'Questions before you move' })
    expect(within(questions).getByRole('heading', { name: 'Safety' })).toBeInTheDocument()
    // Nothing is asked of Stockfish before a side is chosen.
    expect(screen.getByRole('button', { name: 'White: London System' })).toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('plays White against Stockfish\'s best moves, never Masters theory', async () => {
    const requests = stub({ d2d4: played(D4, D5) })
    renderCard()
    fireEvent.click(screen.getByRole('button', { name: 'White: London System' }))
    playMove('d2', 'd4')

    expect(await screen.findByText(/1. d4 was Stockfish's choice/)).toBeInTheDocument()
    expect(screen.getByText('Stockfish answered 1… d5.')).toBeInTheDocument()
    expect(requests).toEqual([
      { url: '/api/study/playthrough/move', fen: START_FEN, move: 'd2d4', depth: 'quick', theory: false },
    ])
    expect(screen.getByRole('region', { name: 'Questions before you move' })).toBeInTheDocument()
  })

  it('lets Stockfish move first when the owner plays Black', async () => {
    const requests = stub({ reply: { reply: { ...E4, source: 'stockfish', games: null, ending: 'none', evaluation: null }, theory: false, lichessFailed: false } })
    renderCard()
    fireEvent.click(screen.getByRole('button', { name: 'Black: Caro-Kann Defense' }))

    expect(await screen.findByText('Stockfish played 1. e4. Your move.')).toBeInTheDocument()
    expect(requests).toEqual([{ url: '/api/study/playthrough/reply', fen: START_FEN, depth: 'quick', theory: false }])
    expect(screen.getByRole('group', { name: /Opening Readiness board: after 1. e4: You play Black/ })).toBeInTheDocument()
  })

  it('names a weak move and Stockfish\'s better move, and takes it back to play it', async () => {
    const weak = played(D4, D5, NF3, {
      label: 'inaccuracy', lossPercentagePoints: 6, whiteExpectedAfter: 900,
      review: review(D4, NF3, { label: 'inaccuracy', playedBest: false, expectedAfter: 900, loss: 100 }),
    })
    stub({ d2d4: weak, g1f3: played(NF3, NF6) })
    renderCard()
    fireEvent.click(screen.getByRole('button', { name: 'White: London System' }))
    playMove('d2', 'd4')

    expect(await screen.findByText(/It lost 6 percentage points of expected score/)).toBeInTheDocument()
    expect(screen.getByText(/Stockfish preferred/)).toHaveTextContent('Stockfish preferred 1. Nf3, shown with an arrow.')
    fireEvent.click(screen.getByRole('button', { name: 'Take back and play it' }))
    expect(await screen.findByText(/1. Nf3 was Stockfish's choice/)).toBeInTheDocument()
    // Both first moves stay: stepping back to the start shows the other one.
    fireEvent.click(screen.getByRole('button', { name: 'First position' }))
    const others = screen.getByRole('heading', { name: 'Other moves tried from here' }).nextElementSibling as HTMLElement
    expect(within(others).getAllByRole('button').map((button) => button.textContent)).toEqual(['1. d4'])
  })

  it('ends the line when the owner castles, without showing Stockfish\'s reply', async () => {
    const requests = stub({
      g1f3: played(NF3, NF6), g2g3: played(G3, G6), f1g2: played(BG2, BG7), e1g1: played(CASTLE, D6),
      keep: KEPT,
    })
    renderCard()
    fireEvent.click(screen.getByRole('button', { name: 'White: London System' }))
    playMove('g1', 'f3')
    await screen.findByText(/1. Nf3 was Stockfish's choice/)
    playMove('g2', 'g3')
    await screen.findByText(/2. g3 was Stockfish's choice/)
    playMove('f1', 'g2')
    await screen.findByText(/3. Bg2 was Stockfish's choice/)
    playMove('e1', 'g1')

    expect(await screen.findByText(/You castled on move 4: the opening's job is done/)).toBeInTheDocument()
    expect(screen.queryByText(/Stockfish answered 4… d6/)).not.toBeInTheDocument()
    expect(screen.getByRole('group', { name: /after 4. O-O/ })).toBeInTheDocument()
    // The board takes no more moves on this line, but stepping back still works.
    expect(screen.getByRole('button', { name: /^e2, / })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Previous move' }))
    expect(screen.queryByText(/You castled/)).not.toBeInTheDocument()

    // The castled line is kept for Active Middlegame Play: the whole line, with the side.
    fireEvent.click(screen.getByRole('button', { name: 'Last position' }))
    fireEvent.click(screen.getByRole('button', { name: 'Keep for Active Middlegame Play' }))
    const kept = await screen.findByText(/Kept. Continue it in/)
    expect(within(kept).getByRole('link', { name: 'Active Middlegame Play' }))
      .toHaveAttribute('href', '#/training/thinking-guide/active-middlegame')
    expect(requests.at(-1)).toEqual({
      url: '/api/training/thinking-guide/lines', card: 'opening-readiness', side: 'white',
      moves: ['g1f3', 'g8f6', 'g2g3', 'g7g6', 'f1g2', 'f8g7', 'e1g1'],
    })
  })

  it('continues a kept line in Active Middlegame Play, with Stockfish moving first', async () => {
    const requests = stub({
      lines: { lines: [KEPT] },
      reply: { reply: { ...D6, source: 'stockfish', games: null, ending: 'none', evaluation: null }, theory: false, lichessFailed: false },
    })
    renderCard(GUIDE_CARDS[1])
    const list = await screen.findByRole('list', { name: 'Lines kept from Opening Readiness' })
    expect(within(list).getByText('1. Nf3 Nf6 2. g3 g6 3. Bg2 Bg7 4. O-O')).toBeInTheDocument()
    fireEvent.click(within(list).getByRole('button', { name: 'Continue this line' }))

    expect(await screen.findByText('Stockfish played 4… d6. Your move.')).toBeInTheDocument()
    expect(requests).toEqual([
      { url: '/api/training/thinking-guide/lines?card=opening-readiness' },
      { url: '/api/study/playthrough/reply', fen: CASTLE.fen, depth: 'quick', theory: false },
    ])
    expect(screen.getByRole('heading', { name: 'The line you continue' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Moves in this card (5 of yours)' })).toBeInTheDocument()
  })

  it('removes a kept line only after a confirmation', async () => {
    const requests = stub({ lines: { lines: [KEPT] }, remove: NO_CONTENT })
    renderCard(GUIDE_CARDS[1])
    fireEvent.click(await screen.findByRole('button', { name: 'Remove…' }))
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }))
    expect(requests).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Remove…' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))

    expect(await screen.findByRole('heading', { name: 'No lines to continue yet' })).toBeInTheDocument()
    expect(requests.at(-1)).toEqual({ url: '/api/training/thinking-guide/lines/7' })
    expect(screen.getByRole('link', { name: 'Play Opening Readiness' })).toBeInTheDocument()
  })

  it('keeps the old course modules as headed parts of the combined cards', () => {
    renderCard(GUIDE_CARDS[2])
    expect(screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent).slice(0, 3))
      .toEqual(['Calculation Discipline', 'Attack and Defense', 'Plans and Pawn Structures'])
    expect(within(screen.getByRole('region', { name: 'Attack and Defense' }))
      .getByText(/look first for a counter-threat/)).toBeInTheDocument()
    cleanup()
    renderCard(GUIDE_CARDS[3])
    expect(screen.getByRole('heading', { level: 2, name: 'Conversion and Endgame' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Conversion' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Endgame' })).toBeInTheDocument()
  })

  it('shows the questions the old course added, on every card', () => {
    renderCard(GUIDE_CARDS[1])
    const questions = screen.getByRole('region', { name: 'Questions before you move' })
    expect(within(questions).getByText('Does my follow-up still work after their best reply?')).toBeInTheDocument()
    expect(within(questions).getByText('After one last look, can I play it without hesitating?')).toBeInTheDocument()
  })

  it('asks nothing of Stockfish when the kept line already ends in a draw', async () => {
    const drawn = { ...KEPT_CALCULATION, fen: BXD3.fen, moves: [{ uci: 'e2e4', san: 'e4', fen: BXD3.fen }] }
    const requests = stub({ lines: { lines: [drawn] } })
    renderCard(GUIDE_CARDS[3])
    fireEvent.click(await screen.findByRole('button', { name: 'Continue this line' }))

    expect(screen.getByText(/Draw: neither side has enough pieces left to checkmate/)).toBeInTheDocument()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(requests).toHaveLength(1)
  })

  it('plays Conversion and Endgame out until a draw by the rules, with nothing to keep', async () => {
    const requests = stub({ lines: { lines: [KEPT_CALCULATION] }, c2d3: played(BXD3, KE5) })
    renderCard(GUIDE_CARDS[3])
    expect(screen.getByRole('heading', { level: 2, name: 'Conversion and Endgame' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Questions before you move' })).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'Continue this line' }))
    playMove('c2', 'd3')

    expect(await screen.findByText(/Draw: neither side has enough pieces left to checkmate/)).toBeInTheDocument()
    expect(screen.queryByText(/Stockfish answered/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Keep for/ })).not.toBeInTheDocument()
    expect(requests[0]).toEqual({ url: '/api/training/thinking-guide/lines?card=calculation-and-plans' })
    expect(screen.getByRole('heading', { name: 'Moves' })).toBeInTheDocument()
  })

  it('asks for the Lichess connection before a game, because Stockfish judges through it', () => {
    renderCard(OPENING_READINESS, 'disconnected')
    expect(screen.getByText(/Connect Lichess from Dashboard to play/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'White: London System' })).not.toBeInTheDocument()
  })
})
