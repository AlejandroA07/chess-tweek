// What the Dashboard reads from the explorer client: its request errors and the notes index.
// Apart from the client so the Dashboard loads without the explorer's parsers.
import type { IndexEntryBody, IndexResponse } from '../../shared/api/apiTypes'
import { errorCode } from '../../shared/api/responseErrorCode'

/** One note in the notes index, as the server writes it (spec 5.4). */
export type NoteEntry = IndexEntryBody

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
  return (await read('/api/explorer/notes/index', signal) as IndexResponse).entries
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
