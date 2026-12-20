// The explorer and study addresses, apart from the explorer client so the app shell can read
// them without loading it.

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

/** A move in UCI notation, and a position in FEN, as the server writes them. */
export const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/
export const FEN = /^[1-8pnbrqkPNBRQK/]{15,71} [wb] (-|K?Q?k?q?) (-|[a-h][36]) \d{1,3} \d{1,4}$/

/** The explorer route: an optional start FEN and a line of UCI moves from it. */
export type ExplorerRoute = { from: string | null; moves: string[] }

export function explorerHref(route: ExplorerRoute): string {
  let href = '#/openings/explore'
  if (route.from !== null && route.from !== START_FEN) href += `/from/${encodeURIComponent(route.from)}`
  if (route.moves.length > 0) href += `/line/${route.moves.join(',')}`
  return href
}

/** Parses `#/openings/explore[/from/{fen}][/line/{uci,...}]`; null for any other hash. */
export function parseExplorerRoute(hash: string): ExplorerRoute | null {
  const match = /^#\/openings\/explore(?:\/from\/([^/]+))?(?:\/line\/([a-h1-8qrbn,]+))?$/.exec(hash)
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

/** The study route, optionally playing one of the variation's puzzle packages. */
export type StudyRoute = ExplorerRoute & { puzzles: 'opening' | 'middlegame' | null }

/**
 * The "Study this variation" route: the same grammar as the explorer, under `#/openings/study`,
 * with `/puzzles/{opening|middlegame}` at the end while a puzzle package is played.
 */
export function studyHref(route: ExplorerRoute & { puzzles?: StudyRoute['puzzles'] }): string {
  const base = explorerHref(route).replace('#/openings/explore', '#/openings/study')
  return route.puzzles ? `${base}/puzzles/${route.puzzles}` : base
}

/** Parses `#/openings/study[/from/{fen}][/line/{uci,...}][/puzzles/{phase}]`; null for any other hash. */
export function parseStudyRoute(hash: string): StudyRoute | null {
  if (hash !== '#/openings/study' && !hash.startsWith('#/openings/study/')) return null
  const puzzles = /\/puzzles\/(opening|middlegame)$/.exec(hash)
  const base = puzzles === null ? hash : hash.slice(0, puzzles.index)
  const route = parseExplorerRoute(base.replace('#/openings/study', '#/openings/explore'))
  return route === null ? null : { ...route, puzzles: puzzles === null ? null : puzzles[1] as 'opening' | 'middlegame' }
}
