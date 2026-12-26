let last: Promise<unknown> = Promise.resolve()

/**
 * Runs {@code task} after the ones asked for before it, because the server has one Stockfish and
 * answers a second request with "busy". One no longer wanted when its turn comes is not run; one
 * already running is waited for, as the server finishes it either way.
 */
export function inTurn<T>(signal: AbortSignal, task: () => Promise<T>): Promise<T> {
  const next = last.catch(() => undefined).then(() => {
    signal.throwIfAborted()
    return task()
  })
  last = next
  return next
}
