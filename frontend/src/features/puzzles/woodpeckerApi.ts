import type {
  ThemeResponse,
  ThemesResponse,
  WoodpeckerAttemptResponse,
  WoodpeckerCycleResponse,
  WoodpeckerKind,
  WoodpeckerKindResponse,
  WoodpeckerResponse,
  WoodpeckerResultResponse,
  WoodpeckerSetResponse,
  WoodpeckerStepResponse,
} from '../../shared/api/apiTypes'
import { isOneOf } from '../../shared/api/jsonChecks'
import { isInteger, PuzzleRequestError, read, send } from './puzzles'

/**
 * The Woodpecker client (docs/specs/woodpecker-method.md). Requests go through the Puzzle client, so a
 * lost session, a closed attempt and a finished cycle are reported the same way.
 */

export type { WoodpeckerKind }
export type Woodpecker = WoodpeckerResponse
export type WoodpeckerEntry = WoodpeckerKindResponse
export type WoodpeckerSet = WoodpeckerSetResponse
export type WoodpeckerCycle = WoodpeckerCycleResponse
export type WoodpeckerAttempt = WoodpeckerAttemptResponse
export type WoodpeckerResult = WoodpeckerResultResponse
export type WoodpeckerTheme = ThemeResponse

/** A right move with the reply, or the puzzle's end. */
export type WoodpeckerStep =
  | { kind: 'correct'; opponentReply: string }
  | { kind: 'done'; solved: boolean; result: WoodpeckerResult }

/** Every Woodpecker read starts with this key, so a reload refreshes them all. */
export const WOODPECKER_QUERY = ['woodpecker'] as const

const BASE = '/api/training/woodpecker'
const KINDS = ['mixed', 'middlegame', 'opening'] as const

export function isWoodpeckerKind(value: unknown): value is WoodpeckerKind {
  return isOneOf(value, KINDS)
}

export function loadWoodpecker(signal?: AbortSignal): Promise<Woodpecker> {
  return read<WoodpeckerResponse>(BASE, signal)
}

/** Every theme's results in every cycle of one set. */
export async function loadWoodpeckerThemes(setId: number, signal?: AbortSignal): Promise<WoodpeckerTheme[]> {
  return (await read<ThemesResponse>(`${BASE}/sets/${checked(setId)}/themes`, signal)).themes
}

/** Makes a new set; the kind's earlier one closes and keeps its results. */
export async function createWoodpeckerSet(kind: WoodpeckerKind): Promise<Woodpecker> {
  return await (await send(`${BASE}/${kind}/sets`)).json() as WoodpeckerResponse
}

export async function startWoodpeckerCycle(setId: number): Promise<Woodpecker> {
  return await (await send(`${BASE}/sets/${checked(setId)}/cycles`)).json() as WoodpeckerResponse
}

export async function openWoodpeckerPuzzle(setId: number): Promise<WoodpeckerAttempt> {
  return await (await send(`${BASE}/sets/${checked(setId)}/attempts`)).json() as WoodpeckerAttemptResponse
}

export async function playWoodpeckerMove(attemptId: number, move: string): Promise<WoodpeckerStep> {
  return step(await send(`${BASE}/attempts/${checked(attemptId)}/moves`, { move }))
}

/** Shows the solution; the puzzle counts as missed. */
export async function showWoodpeckerSolution(attemptId: number): Promise<WoodpeckerStep> {
  return step(await send(`${BASE}/attempts/${checked(attemptId)}/solution`))
}

export async function pauseWoodpecker(attemptId: number, paused: boolean): Promise<void> {
  await send(`${BASE}/attempts/${checked(attemptId)}/clock`, { paused })
}

async function step(response: Response): Promise<WoodpeckerStep> {
  const value = await response.json() as WoodpeckerStepResponse
  if (value.outcome === 'correct' && value.opponentReply !== null) {
    return { kind: 'correct', opponentReply: value.opponentReply }
  }
  if (value.outcome !== 'correct' && value.result !== null) {
    return { kind: 'done', solved: value.outcome === 'solved', result: value.result }
  }
  throw new PuzzleRequestError('unavailable')
}

function checked(id: number) {
  if (!isInteger(id, 1, Number.MAX_SAFE_INTEGER)) throw new PuzzleRequestError('unavailable')
  return id
}
