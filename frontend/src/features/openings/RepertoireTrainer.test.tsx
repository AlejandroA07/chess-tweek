import { fireEvent, screen, waitFor, within, renderWithRouter } from '../../test/render'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Repertoires } from './Repertoires'
import { problemText, scoreText } from './RepertoireTrainer'
import { parseRepertoireRoute } from './repertoireApi'
import { START_FEN } from './openingExplorer'
import { requestBody, requestUrl, settle } from '../../test/fetchStub'

const AFTER_D4_D5 = 'rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 2'
const AFTER_BF4_NF6 = 'rnbqkb1r/ppp1pppp/5n2/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR w KQkq - 2 3'

type Handler = (url: string, init?: RequestInit) => Response | undefined

function stub(handler: Handler) {
  const requests: string[] = []
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => settle(() => {
    const url = requestUrl(input)
    requests.push(`${init?.method ?? 'GET'} ${url}${init?.body === undefined ? '' : ` ${requestBody(init)}`}`)
    const answer = handler(url, init)
    if (answer === undefined) throw new Error(`Unexpected request ${url}`)
    return answer
  })))
  return requests
}

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function drill(overrides: Record<string, unknown> = {}) {
  return {
    sessionId: 5, repertoireId: 3, repertoireName: 'London System', color: 'white', stage: 'your_move',
    startFen: START_FEN, line: ['d2d4', 'd7d5'], fen: AFTER_D4_D5, newLine: false, answered: 1, limit: 20,
    feedback: null, problem: null, retryAfterSeconds: null, note: null, ...overrides,
  }
}

function play(from: string, to: string) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${from}, `) }))
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${to}, `) }))
}

const route = { kind: 'trainer', sessionId: 5 } as const

describe('Repertoire trainer', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    window.location.hash = ''
  })

  it('parses the training route', () => {
    expect(parseRepertoireRoute('#/openings/repertoires/training/5')).toEqual({ kind: 'trainer', sessionId: 5 })
    expect(parseRepertoireRoute('#/openings/repertoires/training/0')).toBeNull()
    expect(parseRepertoireRoute('#/openings/repertoires/training/x')).toBeNull()
  })

  it('checks a right move and shows the opponent reply', async () => {
    const requests = stub((url) => {
      if (url === '/api/repertoire-training/5') return response(drill())
      if (url === '/api/repertoire-training/5/answer') {
        return response(drill({
          line: ['d2d4', 'd7d5', 'c1f4', 'g8f6'], fen: AFTER_BF4_NF6, answered: 2,
          feedback: {
            right: true, played: { uci: 'c1f4', san: 'Bf4' }, expected: { uci: 'c1f4', san: 'Bf4' },
            playedScore: null, expectedScore: null, note: null, betterMove: null, betterScore: null,
            reply: { uci: 'g8f6', san: 'Nf6' },
          },
        }))
      }
      return undefined
    })
    renderWithRouter(<Repertoires route={route} onSessionFailure={vi.fn()} />)
    expect(await screen.findByText('Your move: play the move your repertoire plays here.')).toBeInTheDocument()
    expect(screen.getByText(/1 of 20 moves answered/)).toBeInTheDocument()

    play('c1', 'f4')

    expect(await screen.findByText(/Right: Bf4\./)).toHaveTextContent('Right: Bf4. Your opponent answered Nf6.')
    expect(requests).toContain('POST /api/repertoire-training/5/answer {"uci":"c1f4"}')
    expect(screen.getByText(/2 of 20 moves answered/)).toBeInTheDocument()
  })

  it('shows a mistake with both scores and the note, then asks for the right move and offers a better one', async () => {
    const wrong = drill({
      stage: 'replay', answered: 2,
      feedback: {
        right: false, played: { uci: 'g1f3', san: 'Nf3' }, expected: { uci: 'c1f4', san: 'Bf4' },
        playedScore: { centipawns: -120, mate: null }, expectedScore: { centipawns: 25, mate: null },
        note: 'Bishop out before e3.', betterMove: { uci: 'c2c4', san: 'c4' }, betterScore: { centipawns: 60, mate: null },
        reply: null,
      },
    })
    const requests = stub((url) => {
      if (url === '/api/repertoire-training/5') return response(drill())
      if (url === '/api/repertoire-training/5/answer') return response(wrong)
      if (url === '/api/repertoire-training/5/better-move') return response({ ...wrong, feedback: null, stage: 'replay' })
      return undefined
    })
    renderWithRouter(<Repertoires route={route} onSessionFailure={vi.fn()} />)
    await screen.findByText('Your move: play the move your repertoire plays here.')

    play('g1', 'f3')

    const mistake = await screen.findByText(/Not this time\./)
    expect(mistake).toHaveTextContent('Not this time. You played Nf3 (−1.2); your repertoire plays Bf4 (+0.3).')
    expect(screen.getByText('Bishop out before e3.')).toBeInTheDocument()
    expect(screen.getByText('Play Bf4 to go on.')).toBeInTheDocument()
    // The wrong move goes back, so the knight is on g1 again.
    expect(screen.getByRole('button', { name: /^g1, white knight/ })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Play c4 from now on' }))
    await waitFor(() => expect(requests).toContain('POST /api/repertoire-training/5/better-move {"uci":"c2c4"}'))
  })

  it('says why a session waits and tries again on request', async () => {
    let tries = 0
    stub((url) => {
      if (url === '/api/repertoire-training/5') return response(drill({ stage: 'pending', problem: 'engine_busy' }))
      if (url === '/api/repertoire-training/5/proceed') {
        tries += 1
        return response(tries === 1 ? drill({ stage: 'pending', problem: 'lichess_rate_limited', retryAfterSeconds: 30 }) : drill())
      }
      return undefined
    })
    renderWithRouter(<Repertoires route={route} onSessionFailure={vi.fn()} />)

    // A waiting session is taken on at once.
    expect(await screen.findByText('Lichess asked Chess Tweek to slow down. Try again in 30 seconds.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Your move: play the move your repertoire plays here.')).toBeInTheDocument()
  })

  it('ends with a summary of accuracy, learned positions, and the weakest ones', async () => {
    stub((url) => {
      if (url === '/api/repertoire-training/5') return response(drill())
      if (url === '/api/repertoire-training/5/stop') return response(drill({ stage: 'finished' }))
      if (url === '/api/repertoire-training/5/summary') {
        return response({
          sessionId: 5, repertoireId: 3, finished: true, answered: 8, rightFirst: 6, newPositions: 3, learned: 2, known: 9,
          weakest: [{ fen: AFTER_D4_D5, line: ['d2d4', 'd7d5'], wrong: 2, right: 1 }],
        })
      }
      return undefined
    })
    renderWithRouter(<Repertoires route={route} onSessionFailure={vi.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'End the session' }))

    const summary = await screen.findByRole('region', { name: 'Session summary' })
    expect(await within(summary).findByText(/right first time/)).toHaveTextContent('75% right first time · 6 of 8')
    expect(within(summary).getByText(/2 of 9 positions learned/)).toBeInTheDocument()
    expect(within(summary).getByText('3 new positions met this session')).toBeInTheDocument()
    expect(within(summary).getByRole('link', { name: 'Position 1' })).toHaveAttribute('href', '#/openings/repertoires/3/line/d2d4,d7d5')
    expect(within(summary).getByRole('button', { name: 'Train this repertoire' })).toBeInTheDocument()
  })

  it('reads the summary again on Try again after a failed read', async () => {
    let summaryReads = 0
    stub((url) => {
      if (url === '/api/repertoire-training/5') return response(drill())
      if (url === '/api/repertoire-training/5/stop') return response(drill({ stage: 'finished' }))
      if (url === '/api/repertoire-training/5/summary') {
        summaryReads += 1
        return summaryReads === 1 ? response({ error: 'catalog_unavailable' }, 503) : response({
          sessionId: 5, repertoireId: 3, finished: true, answered: 4, rightFirst: 4, newPositions: 0, learned: 1, known: 9,
          weakest: [],
        })
      }
      return undefined
    })
    renderWithRouter(<Repertoires route={route} onSessionFailure={vi.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'End the session' }))

    const summary = await screen.findByRole('region', { name: 'Session summary' })
    expect(await within(summary).findByRole('alert')).toHaveTextContent('The summary could not be loaded.')
    fireEvent.click(within(summary).getByRole('button', { name: 'Try again' }))

    expect(await within(summary).findByText(/right first time/)).toHaveTextContent('100% right first time · 4 of 4')
    expect(within(summary).queryByRole('alert')).not.toBeInTheDocument()
  })

  it('passes a lost session to the app', async () => {
    const onSessionFailure = vi.fn()
    stub(() => response({ error: 'not_connected' }, 401))
    renderWithRouter(<Repertoires route={route} onSessionFailure={onSessionFailure} />)
    await waitFor(() => expect(onSessionFailure).toHaveBeenCalledWith('not_connected'))
  })

  it('words scores and problems plainly', () => {
    expect(scoreText({ centipawns: 25, mate: null })).toBe('+0.3')
    expect(scoreText({ centipawns: -120, mate: null })).toBe('−1.2')
    expect(scoreText({ centipawns: 0, mate: null })).toBe('0.0')
    expect(scoreText({ centipawns: null, mate: 2 })).toBe('mate in 2')
    expect(scoreText({ centipawns: null, mate: -3 })).toBe('mated in 3')
    expect(problemText('engine_no_profile', null)).toBe('Run the Stockfish benchmark in Settings first, so Stockfish knows how long to think.')
  })
})
