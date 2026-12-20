// What the Dashboard reads from the explorer client: its request errors and the notes index.
// Apart from the client so the Dashboard loads without the explorer's parsers.
import { errorCode } from '../../shared/api/responseErrorCode'
import { FEN, UCI } from './explorerRoutes'

/** A move in SAN, as the server writes it. */
export const SAN = /^(O-O(-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](=[QRBN])?)[+#]?$/

export type NoteEntry = {
  source: 'starter' | 'owner'
  opening: string | null
  title: string | null
  moves: string[]
  uciMoves: string[]
  fen: string
  excerpt: string
}

export type ExplorerFailure =
  | { kind: 'not_connected' }
  | { kind: 'session_unavailable' }
  | { kind: 'rate_limited'; retryAfterSeconds: number }
  | { kind: 'lichess_unavailable' }
  | { kind: 'invalid' }
  | { kind: 'unavailable' }

export class ExplorerRequestError extends Error {
  constructor(readonly failure: ExplorerFailure) {
    super(failure.kind)
  }
}

export async function fetchNoteIndex(signal?: AbortSignal): Promise<NoteEntry[]> {
  const body = await read('/api/explorer/notes/index', signal)
  if (!isRecord(body) || !Array.isArray(body.entries) || body.entries.length > 2000) throw invalid()
  return body.entries.map(parseEntry)
}

export async function read(url: string, signal?: AbortSignal): Promise<unknown> {
  const response = await fetch(url, { credentials: 'same-origin', headers: { Accept: 'application/json' }, signal })
  await requireResponse(response)
  return response.json()
}

export async function requireResponse(response: Response) {
  if (response.ok) return
  if (response.status === 401) throw new ExplorerRequestError({ kind: 'not_connected' })
  const code = await errorCode(response)
  if (code === 'session_unavailable') throw new ExplorerRequestError({ kind: 'session_unavailable' })
  if (response.status === 429) {
    const seconds = Number(response.headers.get('Retry-After'))
    throw new ExplorerRequestError({
      kind: 'rate_limited',
      retryAfterSeconds: Number.isInteger(seconds) && seconds > 0 && seconds <= 86_400 ? seconds : 60,
    })
  }
  if (code === 'lichess_unavailable' || code === 'invalid_lichess_response' || code === 'lichess_explorer_refused') {
    throw new ExplorerRequestError({ kind: 'lichess_unavailable' })
  }
  if (response.status === 400) throw new ExplorerRequestError({ kind: 'invalid' })
  throw new ExplorerRequestError({ kind: 'unavailable' })
}

export function invalid() {
  return new ExplorerRequestError({ kind: 'unavailable' })
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isText(value: unknown, maximum: number): value is string {
  return typeof value === 'string' && value.length <= maximum
}

export function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function parseEntry(value: unknown): NoteEntry {
  if (!isRecord(value) || (value.source !== 'starter' && value.source !== 'owner') ||
      (value.opening !== null && !isText(value.opening, 80)) || (value.title !== null && !isText(value.title, 80)) ||
      !Array.isArray(value.moves) || value.moves.length > 40 ||
      !value.moves.every((move) => typeof move === 'string' && SAN.test(move)) ||
      !Array.isArray(value.uciMoves) || value.uciMoves.length !== value.moves.length ||
      !value.uciMoves.every((move) => typeof move === 'string' && UCI.test(move)) ||
      typeof value.fen !== 'string' || !FEN.test(value.fen) || !isText(value.excerpt, 200)) throw invalid()
  return {
    source: value.source, opening: value.opening, title: value.title,
    moves: value.moves as string[], uciMoves: value.uciMoves as string[], fen: value.fen, excerpt: value.excerpt,
  }
}
