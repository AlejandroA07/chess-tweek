// Helpers for tests that replace fetch with a stand-in.

/** The URL a fetch call asked for, whichever form it was given in. */
export function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input
  if (input instanceof URL) return input.href
  return input.url
}

/**
 * Runs a stand-in's work and returns it as a promise, the way an async function would:
 * a thrown error becomes a rejected promise. Used where the stand-in has nothing to await.
 */
export function settle<T>(run: () => T | PromiseLike<T>): Promise<T> {
  return new Promise<T>((resolve) => {
    resolve(run())
  })
}

/**
 * The body a fetch call sent, as text. The app sends only JSON strings, so any other
 * kind of body is a mistake in the test or the app and fails loudly.
 */
export function requestBody(init: RequestInit | undefined, empty = ''): string {
  const body = init?.body
  if (body === undefined || body === null) return empty
  if (typeof body === 'string') return body
  throw new Error('Expected a JSON string request body')
}
