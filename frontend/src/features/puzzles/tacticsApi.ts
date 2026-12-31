import type {
  PresentTacticSetResponse,
  TacticNextResponse,
  TacticSetResponse,
  TacticSizeResponse,
  TacticSizesResponse,
} from '../../shared/api/apiTypes'
import { isOneOf } from '../../shared/api/jsonChecks'
import { PuzzleRequestError, read, send, type PuzzleAttempt } from './puzzles'

/**
 * The Tactical recognition client (docs/specs/tactical-recognition.md): how many puzzles each choice
 * has, and the sets drawn for one choice. Requests go through the Puzzle client, so a lost session and
 * a finished set (`ladder_complete`) are reported the same way.
 */

/** The tactics in the page's order, each a Lichess theme. */
export const TACTIC_KEYS = [
  'fork', 'pin', 'skewer', 'discoveredAttack', 'doubleCheck', 'sacrifice', 'attraction', 'deflection',
  'capturingDefender', 'interference', 'clearance', 'hangingPiece', 'trappedPiece', 'intermezzo', 'quietMove',
  'defensiveMove', 'xRayAttack', 'collinearMove', 'attackingF2F7',
] as const
export type TacticKey = (typeof TACTIC_KEYS)[number]

/** The fewest puzzles a choice needs; the server refuses fewer. */
export const MIN_PUZZLES = 10

/** The orders of a set, each with its own present set. */
export const TACTIC_ORDERS = ['rating', 'pieces', 'random'] as const
export type TacticOrder = (typeof TACTIC_ORDERS)[number]

/** The band of a set with every rating. */
export const ALL_RATINGS = 'all'

/** What to practise; a null `first` or `second` is mixed. */
export type TacticSetChoice = {
  tactic: TacticKey
  first: string | null
  second: string | null
  band: string
  order: TacticOrder
}

export type TacticSize = TacticSizeResponse
export type TacticSetState = TacticSetResponse

const BASE = '/api/training/puzzles/tactics'

export function isTacticKey(value: unknown): value is TacticKey {
  return isOneOf(value, TACTIC_KEYS)
}

export function isTacticOrder(value: unknown): value is TacticOrder {
  return isOneOf(value, TACTIC_ORDERS)
}

export async function loadTacticSizes(signal?: AbortSignal): Promise<TacticSize[]> {
  return (await read<TacticSizesResponse>(BASE, signal)).sizes
}

/** The choice's present set, or null before the first one. */
export async function loadTacticSet(choice: TacticSetChoice, signal?: AbortSignal): Promise<TacticSetState | null> {
  return (await read<PresentTacticSetResponse>(`${path(choice)}/set`, signal)).set
}

/** Starts the set's next puzzle; the first one draws the first set. */
export async function nextTacticPuzzle(choice: TacticSetChoice): Promise<{ attempt: PuzzleAttempt; set: TacticSetState }> {
  return await (await send(`${path(choice)}/attempts`)).json() as TacticNextResponse
}

/** Draws the next set in place of the present one. */
export async function drawTacticSet(choice: TacticSetChoice): Promise<void> {
  await send(`${path(choice)}/sets`)
}

function path({ tactic, first, second, band, order }: TacticSetChoice) {
  const words = [first ?? 'mixed', second ?? 'mixed']
  if (!words.every((word) => /^[a-z]{3,20}$/.test(word)) || (band !== ALL_RATINGS && !/^[0-9]{3,4}-[0-9]{3,4}$/.test(band))) {
    throw new PuzzleRequestError('unavailable')
  }
  return `${BASE}/${tactic}/${words.join('/')}/${band}/${order}`
}
