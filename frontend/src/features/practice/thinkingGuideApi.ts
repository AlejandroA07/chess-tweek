import type { CountsResponse, LineBody, LinesResponse, ThinkingGuideMoveBody } from '../../shared/api/apiTypes'
import type { BoardOrientation } from '../../shared/chess/ChessBoard'
import type { GuideCardKey } from './guideCards'
import { SERVER_ERROR } from '../../shared/api/trainingErrorCodes'
import { TrainingRequestError } from '../../shared/api/trainingRequestError'
import { errorCode } from '../../shared/api/responseErrorCode'

/**
 * The Thinking Guide's kept lines (docs/specs/thinking-guide.md, Part 2): a line finished in
 * one card and kept is where the next card starts. Every line is the whole game from the starting
 * position; the card's own moves start at {@code cardStartPly}.
 */

/** The cards a line can be kept from: every card but the last. */
export type KeepingCard = Exclude<GuideCardKey, 'conversion-and-endgame'>
export const KEEPING_CARDS: readonly KeepingCard[] = ['opening-readiness', 'active-middlegame', 'calculation-and-plans']

export type GuideFailure = 'not_connected' | 'session_unavailable' | 'line_not_found' | 'not_ended' | 'too_many' | 'unavailable'
export type GuideRequestError = TrainingRequestError<GuideFailure>

/** A kept move and the position after it, so a later card can tell a repetition. */
export type KeptMove = ThinkingGuideMoveBody
/** `fen` is the position at the end of the line, where the next card starts. Generated (spec 5.4). */
export type KeptLine = LineBody
export type GuideCounts = Record<KeepingCard, number>

const BASE = '/api/training/thinking-guide'
/** The most lines kept from one card (`ThinkingGuideLines.MAX_LINES_PER_CARD`). */
export const MAX_KEPT_LINES = 200

export async function loadGuideCounts(signal?: AbortSignal): Promise<GuideCounts> {
  const { counts } = await request('GET', `${BASE}/counts`, undefined, signal) as CountsResponse
  return Object.fromEntries(KEEPING_CARDS.map((card) => [card, counts[card] ?? 0])) as GuideCounts
}

export async function loadGuideLines(card: KeepingCard, signal?: AbortSignal): Promise<KeptLine[]> {
  const { lines } = await request('GET', `${BASE}/lines?card=${encodeURIComponent(card)}`, undefined, signal) as LinesResponse
  return lines
}

/**
 * Keeps a line finished in {@code card}: Opening Readiness with the owner's side, any other card
 * continuing the kept line {@code from}. {@code moves} are the card's own moves.
 */
export async function keepGuideLine(
  card: KeepingCard, start: { side: BoardOrientation } | { from: number }, moves: readonly string[],
): Promise<KeptLine> {
  return await request('POST', `${BASE}/lines`, { card, ...start, moves }) as LineBody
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
    const code = await errorCode(response)
    throw new TrainingRequestError<GuideFailure>(
      code === SERVER_ERROR.sessionUnavailable ? 'session_unavailable'
        : code === SERVER_ERROR.guideLineNotFound ? 'line_not_found'
          : code === SERVER_ERROR.guideLineNotEnded ? 'not_ended'
            : code === SERVER_ERROR.tooManyGuideLines ? 'too_many'
              : 'unavailable')
  }
  return response.status === 204 ? null : response.json() as Promise<unknown>
}
