import type {
  CoverageBody,
  DetailBody,
  GapBody,
  RepertoireColor as RepertoireColorResponse,
  RepertoireListResponse,
  RepertoireMoveBody,
  RepertoireSummaryBody,
} from '../../shared/api/apiTypes'
import { SERVER_ERROR } from '../../shared/api/trainingErrorCodes'
import { TrainingRequestError } from '../../shared/api/trainingRequestError'
import { errorCode } from '../../shared/api/responseErrorCode'

export {
  REPERTOIRES, newRepertoireHref, parseRepertoireRoute, repertoireHref, trainHref, type RepertoireRoute, type TrainTarget,
} from './repertoireRoutes'

// The response shapes are generated from the backend's records (spec 5.4).
export type RepertoireColor = RepertoireColorResponse

/** `startMoves` are the moves from the standard start to the repertoire's start, in SAN. */
export type RepertoireSummary = RepertoireSummaryBody

/** A prepared move; `ownerMove` when the repertoire's colour plays it. */
export type RepertoireMove = RepertoireMoveBody

export type Repertoire = DetailBody

export type RepertoireList = RepertoireListResponse

/**
 * `own_move`: no prepared move where the owner is to move. `reply`: a common reply with no answer;
 * replies from different positions into one position are one gap. `unlisted`: the replies the
 * Lichess explorer leaves out, which reach the target together. `path` is the moves (UCI) from the
 * repertoire's start to the gap's position.
 */
export type Gap = GapBody

/** When the check stopped early, `coveredPercent` is at most this: gaps not reached yet are not subtracted. */
export type Coverage = CoverageBody

export type RepertoireFailure =
  | 'not_connected'
  | 'session_unavailable'
  | 'unavailable'
  | 'invalid'
  | 'not_found'
  | 'name_taken'
  | 'too_many'
  | 'too_many_moves'
  | 'move_conflict'
  | 'illegal_move'

export class RepertoireRequestError extends TrainingRequestError<RepertoireFailure> {}

/** The server's limits (`Repertoires` in the backend). */
export const MAX_REPERTOIRES = 50
export const NAME_MAX_LENGTH = 160
export const SUBNAME_MAX_LENGTH = 80
export const REPERTOIRE_NOTE_MAX_LENGTH = 4000
export const MAX_TARGET = 100_000_000
/** The Lichess games coverage counts, as the server asks for them. */
export const COVERAGE_SPEEDS = ['rapid'] as const
export const COVERAGE_RATINGS = [1600, 1800] as const

const base = '/api/repertoires'

export async function loadRepertoires(signal?: AbortSignal): Promise<RepertoireList> {
  return await read(base, signal) as RepertoireList
}

export async function loadRepertoire(id: number, signal?: AbortSignal): Promise<Repertoire> {
  return await read(`${base}/${id}`, signal) as Repertoire
}

/** What the owner calls a repertoire; the subname and note may be empty. */
export type RepertoireTitle = { name: string; subname: string; note: string }

/** Creates a repertoire that holds one line; `startMoves` lead to its start and `moves` go on from there (UCI). */
export async function createRepertoire(
  title: RepertoireTitle, color: RepertoireColor, startMoves: string[], moves: string[],
): Promise<Repertoire> {
  return await send('POST', base, { ...title, color, startMoves, moves }) as Repertoire
}

export async function updateRepertoire(id: number, title: RepertoireTitle, coverageTarget: number): Promise<Repertoire> {
  return await send('PUT', `${base}/${id}`, { ...title, coverageTarget }) as Repertoire
}

/** Saves a line's moves from the repertoire's start; `replace` lets it take the place of another move of yours. */
export async function addLine(id: number, line: string[], replace: boolean): Promise<Repertoire> {
  return await send('POST', `${base}/${id}/moves`, { line, replace }) as Repertoire
}

/** Deletes the last move of a line from the repertoire's start, with the moves only it led to. */
export async function removeMove(id: number, line: string[]): Promise<Repertoire> {
  return await send('DELETE', `${base}/${id}/moves?line=${line.join(',')}`) as Repertoire
}

export async function deleteRepertoire(id: number): Promise<void> {
  await send('DELETE', `${base}/${id}`)
}

export function exportHref(id: number) {
  return `${base}/${id}/export`
}

export async function loadCoverage(id: number, signal?: AbortSignal): Promise<Coverage> {
  return await read(`${base}/${id}/coverage`, signal) as Coverage
}

/** The move number and side of a FEN, for move labels. */
export function moveNumber(fen: string) {
  const fields = fen.split(' ')
  return { number: Number(fields[5]) || 1, white: fields[1] === 'w' }
}

/** "3. Nf3" for White, "3… Nf6" for Black. */
export function moveText(fen: string, san: string) {
  const { number, white } = moveNumber(fen)
  return white ? `${number}. ${san}` : `${number}… ${san}`
}

async function read(url: string, signal?: AbortSignal): Promise<unknown> {
  const response = await fetch(url, { credentials: 'same-origin', headers: { Accept: 'application/json' }, signal })
  await requireResponse(response)
  return response.json()
}

async function send(method: 'POST' | 'PUT' | 'DELETE', url: string, body?: unknown): Promise<unknown> {
  const response = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  await requireResponse(response)
  return response.status === 204 ? null : response.json()
}

const ERRORS: Record<string, RepertoireRequestError['code']> = {
  [SERVER_ERROR.repertoireNotFound]: 'not_found',
  [SERVER_ERROR.repertoireNameTaken]: 'name_taken',
  [SERVER_ERROR.tooManyRepertoires]: 'too_many',
  [SERVER_ERROR.tooManyRepertoireMoves]: 'too_many_moves',
  [SERVER_ERROR.repertoireMoveConflict]: 'move_conflict',
  [SERVER_ERROR.illegalMove]: 'illegal_move',
}

async function requireResponse(response: Response) {
  if (response.ok) return
  if (response.status === 401) throw new RepertoireRequestError('not_connected')
  const code = await errorCode(response)
  const known = typeof code === 'string' ? ERRORS[code] : undefined
  if (known !== undefined) throw new RepertoireRequestError(known)
  if (code === SERVER_ERROR.sessionUnavailable) throw new RepertoireRequestError('session_unavailable')
  if (response.status === 400) throw new RepertoireRequestError('invalid')
  throw new RepertoireRequestError('unavailable')
}
