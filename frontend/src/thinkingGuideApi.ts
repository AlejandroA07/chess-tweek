import type { BoardOrientation } from './ChessBoard'
import type { GuideCardKey } from './guideCards'
import { isCount, isFen, isOneOf, isRecord, isText, isUci } from './jsonChecks'
import { SERVER_ERROR } from './trainingErrorCodes'
import { TrainingRequestError } from './trainingRequestError'

/**
 * The Thinking Guide's kept lines (docs/planning/15-thinking-guide.md, Part 2): a line finished in
 * one card and kept is where the next card starts. Every line is the whole game from the starting
 * position; the card's own moves start at {@code cardStartPly}.
 */

/** The cards a line can be kept from: every card but the last. */
export type KeepingCard = Exclude<GuideCardKey, 'conversion-and-endgame'>
export const KEEPING_CARDS: readonly KeepingCard[] = ['opening-readiness', 'active-middlegame', 'calculation-and-plans']

export type GuideFailure = 'not_connected' | 'session_unavailable' | 'line_not_found' | 'not_ended' | 'too_many' | 'unavailable'
export type GuideRequestError = TrainingRequestError<GuideFailure>

/** A kept move and the position after it, so a later card can tell a repetition. */
export type KeptMove = { uci: string; san: string; fen: string }
export type KeptLine = {
  id: number
  card: KeepingCard
  side: BoardOrientation
  moves: KeptMove[]
  cardStartPly: number
  /** The position at the end of the line, where the next card starts. */
  fen: string
  keptAt: string
}
export type GuideCounts = Record<KeepingCard, number>

const BASE = '/api/training/thinking-guide'
/** The longest line the server keeps, in plies (`ExplorerLine.MAX_MOVES`). */
const MAX_PLIES = 200
/** The most lines kept from one card (`ThinkingGuideLines.MAX_LINES_PER_CARD`). */
export const MAX_KEPT_LINES = 200

export async function loadGuideCounts(signal?: AbortSignal): Promise<GuideCounts> {
  const value = await request('GET', `${BASE}/counts`, undefined, signal)
  if (!isRecord(value) || !isRecord(value.counts)) throw unavailable()
  const counts = value.counts
  return Object.fromEntries(KEEPING_CARDS.map((card) => {
    const count = counts[card] ?? 0
    if (!isCount(count)) throw unavailable()
    return [card, count]
  })) as GuideCounts
}

export async function loadGuideLines(card: KeepingCard, signal?: AbortSignal): Promise<KeptLine[]> {
  const value = await request('GET', `${BASE}/lines?card=${encodeURIComponent(card)}`, undefined, signal)
  if (!isRecord(value) || !Array.isArray(value.lines) || value.lines.length > MAX_KEPT_LINES) throw unavailable()
  return value.lines.map(parseLine)
}

/**
 * Keeps a line finished in {@code card}: Opening Readiness with the owner's side, any other card
 * continuing the kept line {@code from}. {@code moves} are the card's own moves.
 */
export async function keepGuideLine(
  card: KeepingCard, start: { side: BoardOrientation } | { from: number }, moves: readonly string[],
): Promise<KeptLine> {
  return parseLine(await request('POST', `${BASE}/lines`, { card, ...start, moves }))
}

export async function removeGuideLine(id: number): Promise<void> {
  await request('DELETE', `${BASE}/lines/${id}`)
}

async function request(method: 'GET' | 'POST' | 'DELETE', url: string, body?: unknown, signal?: AbortSignal) {
  const response = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal,
  })
  if (response.status === 401) throw new TrainingRequestError<GuideFailure>('not_connected')
  if (!response.ok) {
    let code: unknown = null
    try {
      const value: unknown = await response.json()
      code = isRecord(value) ? value.error : null
    } catch {
      code = null
    }
    throw new TrainingRequestError<GuideFailure>(
      code === SERVER_ERROR.sessionUnavailable ? 'session_unavailable'
        : code === SERVER_ERROR.guideLineNotFound ? 'line_not_found'
          : code === SERVER_ERROR.guideLineNotEnded ? 'not_ended'
            : code === SERVER_ERROR.tooManyGuideLines ? 'too_many'
              : 'unavailable')
  }
  return response.status === 204 ? null : response.json() as Promise<unknown>
}

function parseLine(value: unknown): KeptLine {
  if (!isRecord(value) || !isCount(value.id) || value.id < 1 || !isOneOf(value.card, KEEPING_CARDS) ||
      !isOneOf(value.side, ['white', 'black'] as const) || !Array.isArray(value.moves) ||
      value.moves.length === 0 || value.moves.length > MAX_PLIES || !isCount(value.cardStartPly) ||
      value.cardStartPly >= value.moves.length || !isFen(value.fen) || !isText(value.keptAt, 40)) {
    throw unavailable()
  }
  return {
    id: value.id,
    card: value.card,
    side: value.side,
    moves: value.moves.map((move) => {
      if (!isRecord(move) || !isUci(move.uci) || !isText(move.san, 10) || !isFen(move.fen)) throw unavailable()
      return { uci: move.uci, san: move.san, fen: move.fen }
    }),
    cardStartPly: value.cardStartPly,
    fen: value.fen,
    keptAt: value.keptAt,
  }
}

function unavailable() {
  return new TrainingRequestError<GuideFailure>('unavailable')
}
