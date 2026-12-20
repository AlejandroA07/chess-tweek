import { useCallback, useEffect, useRef, useState } from 'react'
import { StudyRequestError, type StudyFailure } from './openingExplorer'

/** How long to wait before asking a busy Stockfish again. */
export const BUSY_RETRY_MILLIS = 5_000

export type EngineRequest =
  | { kind: 'idle' }
  | { kind: 'pending'; what: 'move' | 'reply' }
  | { kind: 'failed'; failure: StudyFailure; retry: () => void }
  /** Stockfish is busy with a game analysis; the request is tried again until it is free. */
  | { kind: 'waiting'; what: 'move' | 'reply' }

/**
 * One Stockfish request at a time for a board played against Stockfish (the playthrough and the
 * Thinking Guide): a new request cancels the last, a busy engine is asked again every
 * {@link BUSY_RETRY_MILLIS}, a lost session goes to the app, and any other failure offers Try again.
 */
export function useEngineRequest(onSessionFailure: (failure: 'not_connected' | 'session_unavailable') => void) {
  const [request, setRequest] = useState<EngineRequest>({ kind: 'idle' })
  const inFlight = useRef<AbortController | null>(null)
  const busyRetry = useRef<number | null>(null)

  const stopWaiting = useCallback(() => {
    if (busyRetry.current !== null) window.clearTimeout(busyRetry.current)
    busyRetry.current = null
  }, [])
  /** Cancels the request in flight and any wait for a busy engine. */
  const cancel = useCallback(() => {
    stopWaiting()
    inFlight.current?.abort()
  }, [stopWaiting])
  useEffect(() => cancel, [cancel])

  /** Starts a request, cancelling the last one; the returned signal says when it was cancelled. */
  const begin = useCallback((what: 'move' | 'reply') => {
    cancel()
    const controller = new AbortController()
    inFlight.current = controller
    setRequest({ kind: 'pending', what })
    return controller
  }, [cancel])

  const done = useCallback(() => setRequest({ kind: 'idle' }), [])

  /** Stops waiting for a busy engine without asking again. */
  const stop = useCallback(() => {
    stopWaiting()
    setRequest({ kind: 'idle' })
  }, [stopWaiting])

  /** Settles a failed request: nothing for a cancelled one, the app for a lost session, otherwise wait or Try again. */
  const fail = useCallback((error: unknown, what: 'move' | 'reply', retry: () => void) => {
    if (error instanceof DOMException && error.name === 'AbortError') {
      setRequest({ kind: 'idle' })
      return
    }
    const failure: StudyFailure = error instanceof StudyRequestError ? error.failure : { kind: 'unavailable' }
    if (failure.kind === 'not_connected' || failure.kind === 'session_unavailable') {
      onSessionFailure(failure.kind)
      setRequest({ kind: 'idle' })
      return
    }
    if (failure.kind === 'engine_busy') {
      busyRetry.current = window.setTimeout(retry, BUSY_RETRY_MILLIS)
      setRequest({ kind: 'waiting', what })
      return
    }
    setRequest({ kind: 'failed', failure, retry })
  }, [onSessionFailure])

  return { request, begin, done, fail, stop, cancel }
}
