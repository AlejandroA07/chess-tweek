// Which Games list a game was opened from, so its view can lead back there with the same filters
// (docs/specs/game-test-mode.md, decision 9). It travels as the router's location state, which the
// browser keeps with the history entry, so it can be older than the running app and is checked.
import { EMPTY_CATALOG_FILTERS, type CatalogFilters } from './gameCatalog'
import { GAME_LISTS, type GameList, type GameListKey } from './gameLists'

export type GameListOrigin = { list: GameListKey; filters: CatalogFilters }

/** The location state that carries an origin, to a game's view and back to its list. */
export function originState(origin: GameListOrigin) {
  return { gameList: origin }
}

/** The origin in a location state, or null when there is none or it cannot be read. */
export function readOrigin(state: unknown): GameListOrigin | null {
  if (!isRecord(state) || !isRecord(state.gameList)) return null
  const { list: key, filters } = state.gameList
  const list = GAME_LISTS.find((candidate) => candidate.key === key)
  if (list === undefined || !isFilters(filters)) return null
  return { list: list.key, filters: withinList(filters, list) }
}

/** The filters with the list's own condition put back, so they can never leave the list. */
function withinList(filters: CatalogFilters, { baseline }: GameList): CatalogFilters {
  return {
    ...filters,
    source: baseline.source || filters.source,
    analysis: baseline.analysis || filters.analysis,
    favorite: baseline.favorite,
  }
}

function isFilters(value: unknown): value is CatalogFilters {
  return isRecord(value) && Object.entries(EMPTY_CATALOG_FILTERS)
    .every(([field, empty]) => typeof value[field] === typeof empty)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
