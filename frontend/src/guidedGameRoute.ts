import type { Side, StartPosition } from './guidedGameApi'
import { parseExplorerRoute, START_FEN } from './openingExplorer'

export const GUIDED_GAME = '#/training/thinking/game'
const GUIDED_GAME_START = `${GUIDED_GAME}/start`

/** The link that reopens a saved game. */
export function savedGameHref(id: number) {
  return `${GUIDED_GAME}/${id}`
}

/** A start screen preset to a position, such as where theory ended, and the owner's side. */
export type GameStart = { position: StartPosition; side: Side }

/**
 * The start screen preset to a position:
 * `#/training/thinking/game/start[/from/{fen}][/line/{uci,...}]/as/{white|black}`.
 */
export function guidedGameStartHref(start: GameStart) {
  let href = GUIDED_GAME_START
  if (start.position.from !== null && start.position.from !== START_FEN) {
    href += `/from/${encodeURIComponent(start.position.from)}`
  }
  if (start.position.moves.length > 0) href += `/line/${start.position.moves.join(',')}`
  return `${href}/as/${start.side}`
}

/** Parses a {@link guidedGameStartHref} link; null for any other hash. */
export function parseGuidedGameStart(hash: string): GameStart | null {
  const side = /\/as\/(white|black)$/.exec(hash)
  if (side === null || !hash.startsWith(`${GUIDED_GAME_START}/`)) return null
  const rest = hash.slice(GUIDED_GAME_START.length, side.index)
  const route = parseExplorerRoute(`#/openings/explore${rest}`)
  return route === null ? null : { position: route, side: side[1] as Side }
}

