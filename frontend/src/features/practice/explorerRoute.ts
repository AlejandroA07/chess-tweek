// The Explorer's addresses (docs/specs/explorer.md, "Addresses"), apart from its screens so other
// pages can link to it and the shell can read them without loading it.
import { explorerHref as openingsExplorerHref, parseExplorerRoute, type ExplorerRoute } from '../openings/explorerRoutes'

export const EXPLORER = '#/training/explorer'
/** The page's address while it was Practice positions, and Guided Game before that. */
const OLD_ADDRESS = /^#\/training\/thinking\/game(\/.*)?$/

/** A line to open on the board: its start, null for the normal one, and its moves in UCI. */
export type BoardLine = ExplorerRoute

/** The link that reopens a saved game. */
export function savedGameHref(id: number) {
  return `${EXPLORER}/game/${id}`
}

/** The link that opens the board after a line of moves. */
export function boardLineHref(line: BoardLine) {
  return openingsExplorerHref(line).replace('#/openings/explore', EXPLORER)
}

/** What an Explorer address opens: a new game, a saved one, or a line; null for any other hash. */
export function parseBoardRoute(hash: string): { gameId: number | null; line?: BoardLine } | null {
  if (hash === EXPLORER) return { gameId: null }
  if (!hash.startsWith(`${EXPLORER}/`)) return null
  const saved = /^\/game\/([1-9][0-9]{0,14})$/.exec(hash.slice(EXPLORER.length))
  if (saved !== null) return { gameId: Number(saved[1]) }
  const line = parseExplorerRoute(hash.replace(EXPLORER, '#/openings/explore'))
  return line === null ? null : { gameId: null, line }
}

/** The present address of an old one, or null when the hash is not one. */
export function movedBoardAddress(hash: string): string | null {
  const old = OLD_ADDRESS.exec(hash)
  if (old === null) return null
  // The part after the address is undefined when there is none.
  const rest = old[1] as string | undefined
  return rest === undefined ? EXPLORER : `${EXPLORER}/game${rest}`
}
