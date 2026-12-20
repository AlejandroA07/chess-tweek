/** The longest error code the interface accepts from the server; codes are short words. */
const MAX_CODE_LENGTH = 64

/**
 * The `error` code a failed API response carries. Every API error has the one shape
 * `{"error": "<code>"}` (platform upgrade Part 5.5), so this is the only place that reads it.
 * Returns null when the body is not JSON, has no code, or carries something that is not a short
 * piece of text. Callers compare it with the codes they know.
 */
export async function errorCode(response: Response): Promise<string | null> {
  try {
    const body: unknown = await response.json()
    return typeof body === 'object' && body !== null && 'error' in body &&
      typeof body.error === 'string' && body.error.length <= MAX_CODE_LENGTH
      ? body.error
      : null
  } catch {
    return null
  }
}
