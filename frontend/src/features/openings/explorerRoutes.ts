// A line of moves in an address, apart from the explorer client so the app shell can read one
// without loading it.

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

/** A move in UCI notation, and a position in FEN, as the server writes them. */
export const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/
export const FEN = /^[1-8pnbrqkPNBRQK/]{15,71} [wb] (-|K?Q?k?q?) (-|[a-h][36]) \d{1,3} \d{1,4}$/

/** A line to open on a board: its start, null for the normal one, and its moves in UCI. */
export type ExplorerRoute = { from: string | null; moves: string[] }

/** The end of an address that names a line: `[/from/{fen}][/line/{uci,...}]`. */
export function linePath(route: ExplorerRoute): string {
  const from = route.from === null || route.from === START_FEN ? '' : `/from/${encodeURIComponent(route.from)}`
  return route.moves.length === 0 ? from : `${from}/line/${route.moves.join(',')}`
}

/** Reads the end of an address written by {@link linePath}; null when it is not one. */
export function parseLinePath(path: string): ExplorerRoute | null {
  const match = /^(?:\/from\/([^/]+))?(?:\/line\/([a-h1-8qrbn,]+))?$/.exec(path)
  if (match === null) return null
  let from: string | null = null
  if (match[1] !== undefined) {
    try {
      from = decodeURIComponent(match[1])
    } catch {
      return null
    }
    if (!FEN.test(from)) return null
  }
  const moves = match[2] === undefined ? [] : match[2].split(',')
  if (moves.length > 200 || moves.some((move) => !UCI.test(move))) return null
  return { from, moves }
}
