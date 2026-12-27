import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, renderWithRouter, screen, waitFor, within } from '../../test/render'
import { requestBody, requestUrl, settle } from '../../test/fetchStub'
import { playUci } from '../../shared/chess/boardPosition'
import { RepertoireTrainer } from './RepertoireTrainer'
import { START_FEN } from './explorerRoutes'
import type { TrainTarget } from './repertoireApi'

const SANS: Record<string, string> = {
  d2d4: 'd4', d7d5: 'd5', g8f6: 'Nf6', c1f4: 'Bf4', g1f3: 'Nf3', e2e4: 'e4', c7c6: 'c6', a2a3: 'a3',
}

type Rep = { id: number; name: string; color: 'white' | 'black'; lines: string[] }
const BLITZ: Rep = { id: 3, name: 'London blitz', color: 'white', lines: ['d2d4 d7d5 c1f4', 'd2d4 g8f6 c1f4'] }
const QUIET: Rep = { id: 4, name: 'London quiet', color: 'white', lines: ['d2d4 d7d5 g1f3'] }
const CARO: Rep = { id: 5, name: 'Caro', color: 'black', lines: ['e2e4 c7c6'] }

const summary = ({ id, name, color }: Rep) => ({
  id, name, subname: '', note: '', color, startMoves: [], moveCount: 3, coverageTarget: 1000, updatedAt: '2026-12-27T10:00:00Z',
})

function steps(line: string) {
  let from = START_FEN
  return line.split(' ').map((uci, index) => {
    // playUci leaves the move number at 1.
    const to = playUci(from, uci)!.replace(/1$/, String(1 + Math.floor((index + 1) / 2)))
    const step = { from, uci, san: SANS[uci], to }
    from = step.to
    return step
  })
}

function detail(rep: Rep) {
  const moves = new Map(rep.lines.flatMap(steps).map((step) =>
    [`${step.from} ${step.uci}`, { ...step, ownerMove: (step.from.split(' ')[1] === 'w') === (rep.color === 'white') }]))
  return { repertoire: summary(rep), startFen: START_FEN, startUci: [], moves: [...moves.values()] }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

/** The London System holds the given repertoires; Lichess counts d5 or Nf6 games, or is not connected. */
function server(reps: Rep[], lichess: { d7d5: number; g8f6: number } | null = { d7d5: 100, g8f6: 200 }) {
  const requests: string[] = []
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
    const url = requestUrl(input)
    requests.push(`${init?.method ?? 'GET'} ${url}`)
    if (url === '/api/openings/cards') {
      return json({ cards: [{ key: 'London_System', name: 'London System', line: [], variations: [], studies: [], repertoires: reps.map((rep) => rep.id) }] })
    }
    if (url === '/api/repertoires') return json({ repertoires: reps.map(summary), limit: 50 })
    const rep = reps.find((entry) => url === `/api/repertoires/${entry.id}`)
    if (rep !== undefined) return json(detail(rep))
    if (url.startsWith('/api/repertoires/')) return json({ error: 'repertoire_not_found' }, 404)
    if (url.startsWith('/api/explorer/line')) {
      const moves = new URL(url, 'http://localhost').searchParams.get('moves')
      const played = moves === null ? [] : steps(moves.replaceAll(',', ' ')).map(({ uci, san, to }) => ({ uci, san, fen: to }))
      return json({ start: START_FEN, moves: played, fen: played.at(-1)?.fen ?? START_FEN, opening: played.length === 0 ? null : 'London System: Test Variation' })
    }
    if (url.startsWith('/api/explorer/lichess')) {
      if (lichess === null) return json({ error: 'not_connected' }, 401)
      const results = (white: number) => ({ white, draws: 0, black: 0 })
      return json({
        opening: null, results: results(300), topGames: [], fetchedAt: '2026-12-27T10:00:00Z', stale: false,
        moves: (['d7d5', 'g8f6'] as const).map((uci) => ({ uci, san: SANS[uci], averageRating: 1700, results: results(lichess[uci]), opening: null })),
      })
    }
    if (url === '/api/study/engine-line') return json({ centipawns: requestBody(init).includes(' b ') ? 20 : 35, mate: null, moves: [] })
    throw new Error(`Unexpected request: ${url}`)
  })))
  return requests
}

const ALL: TrainTarget = { kind: 'opening', key: 'London_System' }
const open = (target: TrainTarget, onSessionFailure = vi.fn()) =>
  renderWithRouter(<RepertoireTrainer target={target} onSessionFailure={onSessionFailure} />)

const board = () => document.querySelector<HTMLElement>('[data-active-board]')!
const play = (uci: string) => {
  fireEvent.click(board().querySelector(`[data-square="${uci.slice(0, 2)}"]`)!)
  fireEvent.click(board().querySelector(`[data-square="${uci.slice(2)}"]`)!)
}
const status = (text: string | RegExp) => waitFor(() => expect(within(board()).getByText(text)).toBeInTheDocument())
/** The moves shown beside the board. */
const moves = (text: string) => waitFor(() => expect(screen.getByRole('region', { name: 'Opening on the board' })).toHaveTextContent(text))

describe('RepertoireTrainer', () => {
  beforeEach(() => sessionStorage.clear())
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    window.location.hash = ''
  })

  it('names the right move after a wrong one, and goes on only with the right one', async () => {
    server([QUIET])
    open({ kind: 'repertoire', id: 4 })
    await status('Your move.')
    play('e2e4')
    await status('That move is not in your repertoire. The right move is 1. d4.')
    expect(screen.getByText('You play White. 0 of 1 line finished.')).toBeInTheDocument()

    play('d2d4')
    await moves('1. d4 d5')
    await status('Your move.')
    play('a2a3')
    await status('That move is not in your repertoire. The right move is 2. Nf3.')
    play('g1f3')
    await status('Every line is finished: 1 of 1.')
    expect(screen.getByText('You play White. 1 of 1 line finished.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'London System' })).toBeInTheDocument()
    expect(screen.getByText('Test Variation')).toBeInTheDocument()
  })

  it('plays the most common reply first and takes a finished line out of the round', async () => {
    const requests = server([BLITZ])
    open({ kind: 'repertoire', id: 3 })
    await status('Your move.')
    play('d2d4')
    await moves('1. d4 Nf6')
    play('c1f4')
    await status('Line finished. You followed it to the end.')

    fireEvent.click(screen.getByRole('button', { name: 'Next line' }))
    await status('Your move.')
    play('d2d4')
    await moves('1. d4 d5')
    play('c1f4')
    await status('Every line is finished: 2 of 2.')
    fireEvent.click(screen.getByRole('button', { name: 'Start again' }))
    expect(await screen.findByText('You play White. 0 of 2 lines finished.')).toBeInTheDocument()
    // Training writes nothing to the server.
    expect(requests.every((request) => request.startsWith('GET '))).toBe(true)
  })

  it('trains all repertoires of an opening, and says when a move leads only to finished lines', async () => {
    server([BLITZ, QUIET], { d7d5: 200, g8f6: 100 })
    open(ALL)
    await status('Your move.')
    play('e2e4')
    await status('That is not your London System. The right move is 1. d4.')
    play('d2d4')
    await moves('1. d4 d5')
    // Either repertoire's move is right here.
    play('a2a3')
    await status('That move is not in your repertoire. The right move is 2. Bf4 or 2. Nf3.')
    play('c1f4')
    await status('Line finished. You followed it to the end.')
    fireEvent.click(screen.getByRole('button', { name: 'Next line' }))
    play('d2d4')
    await moves('1. d4 d5')
    await status('Your move.')
    play('c1f4')
    await status('You have already finished every line with that move. Play 2. Nf3 next.')
  })

  it('plays a random saved reply when the owner chooses so, without asking Lichess', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99)
    const requests = server([BLITZ], { d7d5: 200, g8f6: 100 })
    open({ kind: 'repertoire', id: 3 })
    fireEvent.click(await screen.findByRole('radio', { name: 'Random replies' }))
    play('d2d4')
    await moves('1. d4 Nf6')
    expect(requests.some((request) => request.includes('/api/explorer/lichess'))).toBe(false)
  })

  it('goes on at random without Lichess, and says what the common order needs', async () => {
    server([BLITZ], null)
    const onSessionFailure = vi.fn()
    open({ kind: 'repertoire', id: 3 }, onSessionFailure)
    await status('Your move.')
    play('d2d4')
    expect(await screen.findByText(/The most common order needs Lichess\. Connect it in/)).toBeInTheDocument()
    await moves('1. d4 ')
    await status('Your move.')
    expect(screen.getByRole('radio', { name: 'Random replies' })).toBeChecked()
    expect(onSessionFailure).toHaveBeenCalledWith('not_connected')
  })

  it('keeps the round when the page is left, and resets it on request', async () => {
    server([BLITZ])
    const { unmount } = open({ kind: 'repertoire', id: 3 })
    await status('Your move.')
    play('d2d4')
    await moves('1. d4 Nf6')
    play('c1f4')
    await status('Line finished. You followed it to the end.')
    unmount()

    open({ kind: 'repertoire', id: 3 })
    expect(await screen.findByText('You play White. 1 of 2 lines finished.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reset progress' }))
    expect(await screen.findByText('You play White. 0 of 2 lines finished.')).toBeInTheDocument()
    await status('Your move.')
  })

  it('lets the other side start when the repertoire is Black\'s, with a round for each side', async () => {
    server([QUIET, CARO])
    open(ALL)
    fireEvent.click(await screen.findByRole('radio', { name: 'Black' }))
    await moves('1. e4')
    await status('Your move.')
    play('c7c6')
    await status('Every line is finished: 1 of 1.')
    fireEvent.click(screen.getByRole('radio', { name: 'White' }))
    expect(await screen.findByText('You play White. 0 of 1 line finished.')).toBeInTheDocument()
  })

  it('shows the evaluation only on request, and plays on for both sides after the end', async () => {
    const requests = server([CARO])
    open({ kind: 'repertoire', id: 5 })
    await moves('1. e4')
    await status('Your move.')
    play('c7c6')
    await status('Every line is finished: 1 of 1.')
    expect(requests.some((request) => request.includes('engine-line'))).toBe(false)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show the Stockfish evaluation' }))
    expect(await screen.findByText('+0.35')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Keep playing both sides' }))
    await status('The repertoire line has ended. You play both sides now.')
    play('d2d4')
    await moves('1. e4 c6 2. d4')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Play against Stockfish' })).toBeEnabled())
    play('d7d5')
    await moves('1. e4 c6 2. d4 d5')
    fireEvent.click(screen.getByRole('button', { name: 'Take back the last move' }))
    await waitFor(() => expect(screen.getByRole('region', { name: 'Opening on the board' })).not.toHaveTextContent('d5'))
  })

  it('goes on against Stockfish from the end of the line, and comes back', async () => {
    server([QUIET])
    sessionStorage.setItem('repertoire-training-round #/openings/repertoires/4/train white', JSON.stringify({ done: ['d2d4,d7d5,g1f3'], moves: ['d2d4', 'd7d5', 'g1f3'] }))
    open({ kind: 'repertoire', id: 4 })
    const button = await screen.findByRole('button', { name: 'Play against Stockfish' })
    await waitFor(() => expect(button).toBeEnabled())
    fireEvent.click(button)
    expect(await screen.findByRole('heading', { name: 'Your playthrough' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'End playthrough' }))
    await status('Every line is finished: 1 of 1.')
  })

  it('says when the repertoire or opening is gone, or holds no moves', async () => {
    server([{ ...QUIET, lines: [] }])
    const first = open({ kind: 'repertoire', id: 9 })
    expect(await screen.findByText('This repertoire no longer exists.')).toBeInTheDocument()
    first.unmount()
    const second = open({ kind: 'opening', key: 'Bird_Opening' })
    expect(await screen.findByText('This opening is not on My Openings.')).toBeInTheDocument()
    second.unmount()
    open(ALL)
    expect(await screen.findByText('No repertoire of this opening holds moves yet.')).toBeInTheDocument()
  })
})
