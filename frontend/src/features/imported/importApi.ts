import type {
  ImportCreatedResponse,
  ImportDetailResponse,
  ImportedGameDetailResponse,
  ImportedGameResponse,
  ImportedPositionResponse,
  ImportListResponse,
  ImportMoveResponse,
  ImportPreviewResponse,
  ImportProgress,
  ImportSkipReason,
  ImportSolutionResponse,
  ImportSummaryResponse,
} from '../../shared/api/apiTypes'
import { errorCode } from '../../shared/api/responseErrorCode'
import { SERVER_ERROR } from '../../shared/api/trainingErrorCodes'
import { TrainingRequestError } from '../../shared/api/trainingRequestError'

// The Imported page (docs/specs/imported-page.md). The shapes are generated from the backend.
export type ImportDetail = ImportDetailResponse
export type ImportPreview = ImportPreviewResponse
export type ImportSummary = ImportSummaryResponse
export type ImportedGame = ImportedGameResponse
/** One imported game with the import it belongs to. */
export type ImportedGameDetail = ImportedGameDetailResponse
export type ImportedPosition = ImportedPositionResponse
export type { ImportProgress, ImportSkipReason }

/** The bounds the server checks. */
export const MAX_TITLE = 100
export const MAX_TEXT = 2_000_000

export class ImportRequestError extends TrainingRequestError<
  | 'not_connected'
  | 'session_unavailable'
  | 'unavailable'
  | 'not_found'
  | 'empty'
  | 'too_large'
  | 'too_many'
  | 'analysis_busy'
  | 'illegal_move'
> {}

const base = '/api/imports'

export const IMPORT_LIST = ['imports', 'list'] as const
export const importKey = (importId: number) => ['imports', 'detail', importId] as const

export async function loadImports(signal?: AbortSignal): Promise<ImportSummary[]> {
  return (await (await read(base, signal)).json() as ImportListResponse).imports
}

export async function loadImport(importId: number, signal?: AbortSignal): Promise<ImportDetail> {
  return await (await read(`${base}/${importId}`, signal)).json() as ImportDetail
}

export async function loadImportedGame(gameId: string, signal?: AbortSignal): Promise<ImportedGameDetail> {
  return await (await read(`${base}/games/${encodeURIComponent(gameId)}`, signal)).json() as ImportedGameDetail
}

/** Reads the text on the server and stores nothing. */
export async function previewImport(text: string): Promise<ImportPreview> {
  return await (await send('POST', `${base}/preview`, { text })).json() as ImportPreview
}

/** Stores the import and returns its ID. */
export async function createImport(title: string, text: string): Promise<number> {
  return (await (await send('POST', base, { title, text })).json() as ImportCreatedResponse).id
}

export async function deleteImport(importId: number): Promise<void> {
  await send('DELETE', `${base}/${importId}`)
}

/** Plays the solver's move at `ply` of a position's solution. */
export async function playImportMove(importId: number, number: number, ply: number, move: string): Promise<ImportMoveResponse> {
  return await (await send('POST', `${base}/${importId}/positions/${number}/moves/${ply}`, { move })).json() as ImportMoveResponse
}

/** The whole solution, which leaves the position as shown. */
export async function showImportSolution(importId: number, number: number): Promise<string[]> {
  return (await (await send('POST', `${base}/${importId}/positions/${number}/solution`)).json() as ImportSolutionResponse).moves
}

export async function markPositionSeen(importId: number, number: number): Promise<void> {
  await send('POST', `${base}/${importId}/positions/${number}/seen`)
}

/** Puts every position back to still to do. */
export async function restartImport(importId: number): Promise<void> {
  await send('POST', `${base}/${importId}/restart`)
}

async function read(url: string, signal?: AbortSignal) {
  return checked(await fetch(url, { credentials: 'same-origin', headers: { Accept: 'application/json' }, signal }))
}

async function send(method: 'POST' | 'DELETE', url: string, body?: unknown) {
  return checked(await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }))
}

const ERRORS: Record<string, ImportRequestError['code']> = {
  [SERVER_ERROR.importNotFound]: 'not_found',
  [SERVER_ERROR.importEmpty]: 'empty',
  [SERVER_ERROR.importTooLarge]: 'too_large',
  [SERVER_ERROR.tooManyImports]: 'too_many',
  [SERVER_ERROR.analysisBusy]: 'analysis_busy',
  [SERVER_ERROR.illegalMove]: 'illegal_move',
}

async function checked(response: Response) {
  if (response.ok) return response
  if (response.status === 401) throw new ImportRequestError('not_connected')
  const code = await errorCode(response)
  const known = code === null ? undefined : ERRORS[code]
  if (known !== undefined) throw new ImportRequestError(known)
  throw new ImportRequestError(response.status === 503 && code === SERVER_ERROR.sessionUnavailable
    ? 'session_unavailable' : 'unavailable')
}
