/**
 * Checks for JSON read from the local API. Every client validates what the server sends before
 * the interface uses it; these are the shared shapes.
 */

/** A JSON object (not an array or null). */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Non-empty text of at most `maximum` characters. */
export function isText(value: unknown, maximum: number): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= maximum
}

/** A whole number from 0 up. */
export function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

/** One of the given strings. */
export function isOneOf<T extends string>(value: unknown, options: readonly T[]): value is T {
  return typeof value === 'string' && (options as readonly string[]).includes(value)
}

const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/
const FEN = /^[1-8pnbrqkPNBRQK/]{15,71} [wb] (-|K?Q?k?q?) (-|[a-h][36]) \d{1,3} \d{1,4}$/

/** A move in UCI, such as `e2e4` or `e7e8q`. */
export function isUci(value: unknown): value is string {
  return typeof value === 'string' && UCI.test(value)
}

/** A full FEN of the shape the server writes. */
export function isFen(value: unknown): value is string {
  return typeof value === 'string' && FEN.test(value)
}
