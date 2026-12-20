/**
 * The `error` code a failed API response carries in its JSON body, or null when the body
 * is not JSON or has no code. Callers compare it with the codes they know.
 */
export async function errorCode(response: Response): Promise<unknown> {
  try {
    const body: unknown = await response.json()
    return typeof body === 'object' && body !== null && 'error' in body ? body.error : null
  } catch {
    return null
  }
}
