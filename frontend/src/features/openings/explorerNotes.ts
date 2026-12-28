// How the explorer client sends a request and the errors it reports.
import { errorCode } from '../../shared/api/responseErrorCode'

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

export function failureOf(error: unknown): ExplorerFailure | null {
  if (error instanceof DOMException && error.name === 'AbortError') return null
  return error instanceof ExplorerRequestError ? error.failure : { kind: 'unavailable' }
}

/**
 * Hands a lost session to the app and returns null; returns any other failure, or null for a
 * cancelled request.
 */
export function otherFailure(
  error: unknown,
  onSessionFailure: (failure: 'not_connected' | 'session_unavailable') => void,
): ExplorerFailure | null {
  const failure = failureOf(error)
  if (failure !== null && (failure.kind === 'not_connected' || failure.kind === 'session_unavailable')) {
    onSessionFailure(failure.kind)
    return null
  }
  return failure
}
